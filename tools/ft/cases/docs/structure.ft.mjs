// 规范落地自检：目录分类、命名、分组、编号连续性、未回潮
// 依据 3测试报告/测试代码规范.md §3 / §4 / §8
import fs from 'node:fs';
import path from 'node:path';
import { ft, CASES, VIOLATIONS } from '../../runner/index.mjs';
import { docRootExists, docRootMissing, TEST_ROOT, existsTest, existsDoc, readDoc, listTestFiles, gitOut } from '../../runner/static.mjs';

ft('FT-66', 'docs', '测试目录_按功能域分类_结构与命名合规', async (browser, ctx) => {
  if (!docRootExists) return docRootMissing();
  // P-065 / C-77：domains **动态取**，不再硬编码 7 个。
  // 旧写法把 7 个域写死在数组里：新增 minesweeper/ lianliankan/ 后仍是 7，
  // "缺一个域"看不出、"多一个空目录"也看不出 —— 计数与目录是同一份事实，不能写成两份。
  const domainsDir = path.join(TEST_ROOT, 'cases');
  const domains = fs.existsSync(domainsDir)
    ? fs.readdirSync(domainsDir, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort()
    : [];
  // 10 这个数字是"需要人来确认"的闸：目录数变了就该有人看一眼是不是新域，而不是自动通过。
  // C-83 起 9 → 10：新增 `meta`（元测试：台账 / 静态 / CI / 路由 / 套件资产）。
  // H-032-4 / C-141：新增 `planetwar` 域（PW-01~06 → FT-105~110）；H-033 / C-144 扩至 PW-01~10 → FT-105~114，本机完整目录树恰为 10 个域。
  // ⚠ 这个数与新目录**必须同批改**：只改数或只建目录都会红；而目录不能空着占位（空域一致性由 FT-103 判红）。
  const domainsCountOk = domains.length === 10;
  // P-163：**空域清单的双向一致性全归 FT-103**（《67》验收 C1）：
  //   清单→目录（死项/幽灵项）与 目录→清单（意外空域）都是同一份事实的两面，
  //   在这里再判一遍就会变成"一个事实两条闸"，改一处忘另一处便互相矛盾。
  const runnerFiles = ['index.mjs', 'browser.mjs', 'static.mjs', 'report.mjs', 'phase.mjs', 'lastrun.mjs'];
  const missingRunner = runnerFiles.filter(f => !existsTest(path.join('runner', f)));
  const caseFiles = listTestFiles('cases', '.ft.mjs');
  const badNames = caseFiles.filter(f => !/^[a-z0-9-]+\.ft\.mjs$/.test(path.basename(f)));
  const rootCases = fs.readdirSync(TEST_ROOT, { withFileTypes: true })
    .filter(e => e.isFile() && e.name.endsWith('.ft.mjs')).map(e => e.name);
  const ids = CASES.map(c => Number(String(c.id).replace('FT-', '')))
    .filter(Number.isFinite).sort((a, b) => a - b);
  const missingIds = Array.from({ length: ids.at(-1) ?? 0 }, (_, i) => i + 1)
    .filter(n => !ids.includes(n));
  // P-158：FT 已入库到 tools/ft/（进 CI 的前提）⇒ 判据从"未被加回版本库"翻转为"必须在库里且不被忽略"。
  // P-163：**这条事实现在只由 FT-55 判**（它已经在做同一件事），本用例连 `gitOut` 都不调用 ——
  //   调用一次就会让 FT-103 的"事实去重"计数变成 2，而那个计数正是用来防止同一事实两条闸的。
  const spec = existsDoc('3测试报告/测试代码规范.md') ? readDoc('3测试报告/测试代码规范.md') : '';
  const specOk = spec.includes('cases/') && spec.includes('runner/') && spec.includes('.ft.mjs');

  const pass = domainsCountOk
    && missingRunner.length === 0
    && caseFiles.length >= 1 && badNames.length === 0 && rootCases.length === 0
    // group 反向校验**复用** runner 已经做完的那一份：「每个用例的 group 必须等于所在目录名」
    // 已经在 discoverCases() 里逐条比对并写进 VIOLATIONS，这里断言它为空即可。
    // 别在用例里重写一遍 —— 根入口 63 条用的是批次名/需求号（本轮、R、D-17…），重写会让它们全红。
    && VIOLATIONS.length === 0 && ctx.violations.length === 0
    && missingIds.length === 0 && specOk;

  return {
    pass,
    expect: 'cases/ 下的功能域目录数 = 10、新用例都在分类目录内、文件名与 group 合规、编号连续（空域清单的一致性由 FT-103 单独判）',
    actual: {
      domains, domainsCountOk,
      missingRunner, caseFiles, badNames, rootCases,
      discovered: ctx.discovered, violations: ctx.violations,
      caseCount: CASES.length, maxId: ids.at(-1) ?? null, missingIds,
      specExists: !!spec, specOk,
      note: '「tools/ft/ 已入库」只由 FT-55 判、「空域清单 ↔ 目录实况」只由 FT-103 判（P-163 事实去重）；本用例只守目录结构与命名。group 校验只有 runner 那一份（VIOLATIONS）',
    },
  };
});
