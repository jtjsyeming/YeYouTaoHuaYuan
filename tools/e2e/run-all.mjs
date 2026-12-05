// 跑批入口 + 开跑自检 + 健康轮询（P-176 / 《67》§3.6、§5.4）。
//
// 为什么需要它：`--output` 目录删不动、站点提前死掉、配置层抛错……任何原因导致
// **一条用例都没执行**时，Playwright 的屏幕上仍然"看起来跑过了"，而退出码可能是 0
// （《1205 报告》§4.3 的 0 条执行就是这样被当成"跑完了"的）。
//
// 分工（v2.2 §F3 定的）：
//   reporters/count-reporter.mjs —— 只把 `{total, seen, failures}` 落盘，**不碰退出码**
//                                  （碰了也无效，Playwright 会显式 processExit 覆盖）；
//   本文件 —— 子进程退出后自己判、自己退：`total > 0 && seen === 0` ⇒ **exit 3**。
//
// 退出码语义（与 FT 套件对齐）：
//   0 = 全绿    1 = 有真失败    2 = 用法/环境错    3 = **计划了但一条都没执行**
// 1 与 3 必须分开：前者是"跑红了"，后者是"根本没跑"，改的东西完全不同。
//
// 元规则（v2.0 §5.4）：**没有健康轮询时不许输出"全绿"结论**。所以即使子进程 0，
// 只要 K >= 3（站点曾中断）或压根没采到样，汇总行也只说"用例通过"，不说"全绿"。
//
// 用法：
//   node run-all.mjs                      # 等价 npx playwright test
//   node run-all.mjs tests/lt.spec.mjs    # 其余参数原样透传
//   npm run test:all                      # 单测 + 本入口
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const POLL_MS = 15_000;
const PROBE_TIMEOUT_MS = 1_500;

/**
 * 退出码换算：子进程退出码 + 记账文件 → 最终退出码。
 *
 * 单独抽出来是为了**可红检**（《67》验收 D3）：`计划 N 条但执行 0 条` 这个状态在真实跑批里
 * 很难稳定造出来（要么 reporter 连 onEnd 都没到、要么用例真的跑了几条），
 * 所以判据必须能被直接调用验证，而不是等哪天真出事故才知道它坏没坏。
 */
export function decide(code, counted) {
  if (code === 0 && counted && counted.total > 0 && counted.seen === 0) return 3;
  return code;
}

/** 单次探活：连不上 / 超时一律 0（与 site-runner 的 httpStatus 同口径）。 */
function probe(url) {
  return new Promise(resolve => {
    const t = Date.now();
    const u = new URL(url);
    const req = http.get({ host: u.hostname, port: u.port, path: '/', timeout: PROBE_TIMEOUT_MS }, res => {
      res.resume();
      resolve({ at: t, status: res.statusCode ?? 0 });
    });
    req.on('timeout', () => { req.destroy(); resolve({ at: t, status: 0 }); });
    req.on('error', () => resolve({ at: t, status: 0 }));
  });
}

/**
 * 轮询采样 → `{samples, non200, maxStreak, downWindows}`。
 * `downWindows` 是连续失败的采样段，前后各放宽半个轮询周期，覆盖两次采样之间的真实中断。
 * 单独导出是为了可以在没有 15 秒真实等待的情况下红检归因逻辑。
 */
export function health(samples, intervalMs = POLL_MS) {
  const non200 = samples.filter(s => s.status !== 200).length;
  let maxStreak = 0;
  let run = 0;
  const downWindows = [];
  let start = null;
  let last = null;
  for (const s of samples) {
    if (s.status !== 200) {
      run++;
      maxStreak = Math.max(maxStreak, run);
      if (start === null) start = s.at;
      last = s.at;
    } else {
      if (start !== null) downWindows.push([start - intervalMs / 2, last + intervalMs / 2]);
      start = null;
      last = null;
      run = 0;
    }
  }
  if (start !== null) downWindows.push([start - intervalMs / 2, last + intervalMs / 2]);
  return { samples: samples.length, non200, maxStreak, downWindows };
}

/** 失败列表与中断区间求交：落在窗口内的先归"环境"，其余才谈用例。 */
export function attribute(failures = [], downWindows = []) {
  const environmental = [];
  const product = [];
  for (const f of failures) {
    (Number.isFinite(f.at) && downWindows.some(([a, b]) => f.at >= a && f.at <= b)
      ? environmental
      : product
    ).push(f);
  }
  return { environmental, product };
}

/** `cli` 可注入仅为红检（《67》D3）：用桩子进程写 `{total:101,seen:0}` 验证退出码 3。 */
export async function main(args, cli = path.join(HERE, 'node_modules', 'playwright', 'cli.js')) {
  const BASE = process.env.BASE_URL ?? 'http://localhost:14074';
  // --list 只是收集用例，不该因为站点没起就被算成"站点中断"。
  const needSite = !args.includes('--list');

  // 记账文件**每轮按父进程 PID 隔离**：固定一个文件会被另一轮（或被 --reporter 覆盖掉
  // reporter 的本轮）读到旧账 —— 实测长跑末尾把短跑的 1/1 当成自己的计划数。
  const countFile = path.join(os.tmpdir(), `jtjsym-pw-count-${process.pid}.json`);
  try {
    fs.rmSync(countFile, { force: true });
  } catch {
    /* ignore */
  }

  const samples = [];
  let timer = null;
  if (needSite) {
    samples.push(await probe(BASE)); // 开跑前先采一次，别等满 15s
    timer = setInterval(() => {
      probe(BASE).then(s => samples.push(s)).catch(() => { /* probe 自身不抛 */ });
    }, POLL_MS);
  }

  // 用 `node cli.js` 而不是 `npx`：跨平台、不经 shell，参数里的正则与引号不会被再解释一遍。
  const child = spawn(process.execPath, [cli, 'test', ...args], {
    cwd: HERE,
    stdio: 'inherit',
    env: { ...process.env, PW_COUNT_FILE: countFile },
  });
  const code = await new Promise(resolve => {
    child.on('close', c => resolve(c ?? 1));
    child.on('error', () => resolve(1));
  });
  if (timer) clearInterval(timer);
  // 收尾再采一次：子进程刚退出时如果站点已经死了，这次能抓到。
  if (needSite) samples.push(await probe(BASE));

  let counted = null;
  try {
    counted = JSON.parse(fs.readFileSync(countFile, 'utf8'));
  } catch {
    counted = null; // 报告器没落盘（配置抛错 / 进程被硬杀）⇒ 不做判断，按子进程退出码走
  }

  const h = health(samples);
  console.log(
    `\n[run-all] 健康轮询：采样 ${h.samples} / 非200 ${h.non200} / 最长连续失败 ${h.maxStreak}（间隔 ${POLL_MS / 1000}s，${BASE}）。`,
  );

  const attr = attribute(counted?.failures ?? [], h.downWindows);
  if (h.maxStreak >= 3) {
    console.error(
      `[run-all] ⚠ 站点曾在 ${h.downWindows.length} 个区间中断（${h.downWindows.map(([a, b]) => new Date(a).toLocaleTimeString() + '~' + new Date(b).toLocaleTimeString()).join('、')}）。\n` +
        `  失败归因：区间内 ${attr.environmental.length} 条先归环境、区间外 ${attr.product.length} 条才是产品问题。`,
    );
  } else if (attr.environmental.length) {
    console.error(`[run-all] 失败归因：${attr.environmental.length} 条落在采样间隙，按环境可疑处理。`);
  }

  const final = decide(code, counted);
  if (final === 3) {
    console.error(
      `\n[run-all] ✗ 计划 ${counted.total} 条，实际执行 0 条 —— 退出码 3。\n` +
        '  常见原因：--output 目录删不掉（句柄未释放 / 只读 / 被杀软占用）、配置层抛错、\n' +
        '  用例文件收集到了但全部在 fixture 阶段失败。屏幕上"跑过了"不等于跑过。',
    );
  } else if (final === 0 && counted) {
    // v2.0 §5.4 元规则：轮询没跑 / 站点曾中断时，不许说"全绿"。
    const word = h.maxStreak >= 3 || h.samples === 0 ? '用例通过（站点曾中断，不宣称全绿）' : '全绿';
    console.log(`\n[run-all] 计划 ${counted.total} 条，上报 ${counted.seen} 条，${word}。`);
  }
  process.exit(final);
}

// 被 import（红检）时不执行主流程，只导出判据函数。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2));
}
