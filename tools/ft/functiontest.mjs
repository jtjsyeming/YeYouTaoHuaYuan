// 夜游桃花源（jtjsym）自研功能测试 / function test
//
// 定位：不复用《07-测试文档-全量测试用例》与 tools/e2e 的既有用例。
//       全部由源码审查驱动，覆盖「数据结构合法性、异步生命周期竞态、浏览器存储语义边界、
//       独立实现反算、跨模块回归、工程静态事实」——即既有套件没有断言过的面。
//
// 运行前提：
//   1) 站点已启动（建议独立于调试实例，避免旧 IL）：
//      dotnet run -c Release --no-launch-profile --environment Development --urls http://localhost:14075
//   2) tools/e2e/node_modules 已安装（本文件直接复用其中的 @playwright/test，不新增依赖）
//   3) node tools/ft/functiontest.mjs [--base http://localhost:14075] [--only FT-01,FT-07] [--group woodfish] [--json <path>]
//
// 判定口径：
//   PASS / FAIL = 与「标准 2048 规则 + 数据完整性 + 代码自身声明的语义」比对；
//   INFO        = 只记录事实与现象，不判对错（用户要求：现象、技术要点一律登记）。
//   每条用例自带独立预期与证据，失败不中断其余用例。
//
// ⚠ C-84~C-91（《49》§3 批 C）起：**本文件只剩注册中心接线与运行器**。
//   全部用例已按功能域迁入 cases/<域>/*.ft.mjs，由 discoverCases() 自动发现。
//   新增用例一律写进 cases/，不要再往本文件里加 ft(...)；分组由目录名决定（FT-66）。
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
// 规范 §3：共用 runner/ 的注册中心与汇总器；用例从 cases/<功能域>/ 自动发现。
import { CASES, discoverCases, setBase, VIOLATIONS, DISCOVERED } from './runner/index.mjs';
import { summarize } from './runner/report.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');   // tools/ft → 仓库根（P-158 从 Test/ 迁入）
const require = createRequire(pathToFileURL(path.join(ROOT, 'tools/e2e/package.json')).href);
const { chromium } = require('@playwright/test');

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:14075');
const ONLY = arg('--only', '').split(',').map(s => s.trim()).filter(Boolean);
const GROUP = arg('--group', '').split(',').map(s => s.trim()).filter(Boolean);
const JSON_OUT = arg('--json', '');
setBase(BASE);

// ───────────────────────── 执行 ─────────────────────────
// 规范 §3 R1 / 阶段 1：新增用例一律在 cases/<功能域>/*.ft.mjs，由 runner 自动发现。
await discoverCases(path.join(HERE, 'cases'));
const selected = CASES.filter(c =>
  (ONLY.length ? ONLY.includes(c.id) : true) &&
  (GROUP.length ? GROUP.includes(c.group) : true));
const results = [];
let browser = null;
try {
  // 站点可达性预检
  const probe = await fetch(BASE + '/').then(r => r.status).catch(() => 0);
  if (probe !== 200) {
    // 站点没起是**环境问题**，不是门禁红：给 2，别让 CI 把"没起站"记成"产品坏了"。
    console.error(`[FT] 站点不可达：${BASE}（HTTP ${probe}）。请先启动站点，或用 --base 指定地址。`);
    process.exit(2);
  }
  browser = await chromium.launch({ headless: true });
  for (const c of selected) {
    let r;
    const ctx = { base: BASE, cases: CASES, violations: VIOLATIONS, discovered: DISCOVERED };
    try { r = await c.fn(browser, ctx); }
    catch (e) { r = { pass: false, kind: 'error', expect: '用例不应抛出异常', actual: { error: String(e && e.stack || e).slice(0, 500) } }; }
    const kind = r.kind || (r.pass ? 'pass' : 'fail');
    const row = { id: c.id, group: c.group, name: c.name, kind, pass: !!r.pass, expect: r.expect, actual: r.actual };
    results.push(row);
    const tag = kind === 'info' ? 'INFO' : kind === 'observe' ? (r.pass ? 'PASS' : 'OBSV') : (r.pass ? 'PASS' : 'FAIL');
    console.log(`${tag}  ${c.id}  [${c.group}] ${c.name}`);
    if (tag === 'FAIL' || tag === 'OBSV' || tag === 'INFO') console.log('       ' + JSON.stringify(r.actual).slice(0, 900));
  }
} finally {
  if (browser) await browser.close();
}
const summary = summarize(results, BASE);
console.log('\n===SUMMARY=== ' + JSON.stringify(summary));
const payload = JSON.stringify({ summary, results }, null, 2);
if (JSON_OUT) { fs.writeFileSync(JSON_OUT, payload, 'utf8'); console.log('JSON -> ' + JSON_OUT); }
console.log('===RESULT===' + payload);

// 门禁红必须反映到退出码，否则 CI / 脚本里这条命令等于永远绿（2026-11-22 实测：98 项里 2 红 / exit 0）。
// 观察项（observe）与登记项（info）**不参与**退出码 —— 与"不判红"口径一致（runner/report.mjs 的 fail 桶）。
// 2 = 用法错：--only 是逗号分隔的**精确编号**，写成 /FT-9[0-9]/ 会一条都不跑，那时 fail=0 会伪装成绿。
if (selected.length === 0) {
  console.error('[FT] 未选中任何用例：--only 传逗号分隔的精确编号（不是正则），--group 取目录名');
  process.exitCode = 2;
} else {
  process.exitCode = summary.fail > 0 ? 1 : 0;
}
