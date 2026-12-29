// 竞态哨兵（P-196 / 《107》）：弱机 CPU 竞争下重复跑计时类 spec，把"慢 runner 偶发假红"
// 变成"隔日全量必现/必绿"。retries 维持 0（P-176），--repeat-each=2 是识别重复不是掩盖重试。
//
// 起站口径（P-118 二选一）：本脚本**不碰 webServer、不自己起站**，复用既有看护实例
// （本地 site-runner.mjs，CI 自检步骤起的 14074）。站点不可达直接退出码 2 并提示。
// 输出目录沿用 playwright.config.mjs 默认（P-156：仓库外系统临时目录）。
//
// 用法：node tools/e2e/scripts/flake-stress.mjs
// 退出码：0 = 哨兵绿；1 = 哨兵红（含豁免项，豁免≠绿灯）；2 = 站点不可达 / 环境错。
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const E2E = path.resolve(HERE, '..');
const CLI = path.join(E2E, 'node_modules', 'playwright', 'cli.js');
const BASE_URL = process.env.BASE_URL || 'http://localhost:14074';

/** 压测对象；新增计时器驱动页面/用例时，核对清单必须包含"哨兵覆盖确认"。 */
const SENTINEL_SPECS = ['tests/d24_tetris_session.spec.mjs'];
const REPEAT_EACH = 2;

/** 豁免清单：spec 名 → 已登记 P-xxx。历史只减不增，新增须登记 P-xxx + 核对清单说明；
 *  命中豁免只免"当场修"，本步骤仍计红（豁免≠绿灯，逼着台账跟踪）。 */
const ALLOW = new Set();

/** 死循环 worker：制造真实 CPU 竞争，比单纯 --repeat 更能触发 SignalR 往返变慢。 */
const SPIN_CODE = 'while (true) {}';

async function main() {
  // 1) 起站自检：只复用既有实例，不碰 webServer
  try {
    const r = await fetch(BASE_URL);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  } catch (e) {
    console.error(`[flake-stress] 站点 ${BASE_URL} 不可达（${e.message}）—— 请先用 node tools/e2e/site-runner.mjs 起站`);
    process.exit(2);
  }

  const workerCount = Math.max(2, os.cpus().length - 1);
  const workers = Array.from({ length: workerCount }, () => new Worker(SPIN_CODE, { eval: true }));
  console.log(`[flake-stress] 弱机模拟：${workerCount} 个 CPU 空转 worker；压测 ${SENTINEL_SPECS.join(', ')} ×${REPEAT_EACH}`);

  let res;
  try {
    // 等价于 `npx playwright test <specs> --repeat-each=2`（用 process.execPath 直接调 CLI，规避 Windows npx.cmd 差异）
    res = spawnSync(process.execPath, [CLI, 'test', ...SENTINEL_SPECS, `--repeat-each=${REPEAT_EACH}`], {
      cwd: E2E,
      encoding: 'utf8',
      env: { ...process.env, BASE_URL },
      timeout: 15 * 60 * 1000,
    });
  } finally {
    await Promise.all(workers.map(w => w.terminate()));
  }

  const out = `${res.stdout ?? ''}${res.stderr ?? ''}`;
  if (res.error) {
    console.error(`[flake-stress] 执行异常：${res.error.message}`);
    process.exit(2);
  }
  if (res.status === 0) {
    console.log('[flake-stress] ✓ 竞态哨兵绿（基线 0 保持）');
    process.exit(0);
  }

  // 解析 Playwright list reporter 的失败清单：`  1) [chromium] › tests\... › 标题`
  const failed = [];
  for (const line of out.split(/\r?\n/)) {
    const m = /^\s*\d+\)\s*(.+)$/.exec(line);
    if (m && !failed.includes(m[1].trim())) failed.push(m[1].trim());
  }
  if (failed.length === 0) failed.push('（未能从 stdout 解析失败清单，见上方 Playwright 日志）');

  console.log(`[flake-stress] 竞态哨兵红：${failed.join(' | ')}`);
  for (const [spec, issue] of ALLOW) {
    if (failed.some(f => f.includes(spec))) console.log(`[flake-stress] 豁免（${issue}）：${spec} — 仍计红，须台账跟踪销号`);
  }
  console.log('修复路径：a) 改稳定值口径（waitForValueStable） b) 若确属产品缺陷登记 D-xxx');
  console.log('棘轮：本步骤基线为绿，新增豁免须登记 P-xxx 并更新 ALLOW（只减不增）');
  process.exit(1);
}

main().catch(e => {
  console.error(`[flake-stress] 未捕获异常：${e.stack ?? e.message}`);
  process.exit(2);
});
