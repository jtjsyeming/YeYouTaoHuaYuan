// 规范落地自检：目录分类、命名、分组、编号连续性、未回潮
// 依据 3测试报告/测试代码规范.md §3 / §4 / §8
import fs from 'node:fs';
import path from 'node:path';
import { ft, CASES, VIOLATIONS } from '../../runner/index.mjs';
import { TEST_ROOT, existsTest, existsDoc, readDoc, listTestFiles, gitOut } from '../../runner/static.mjs';

ft('FT-66', 'docs', '测试目录_按功能域分类_结构与命名合规', async (browser, ctx) => {
  // P-065 / C-77：domains **动态取**，不再硬编码 7 个。
  // 旧写法把 7 个域写死在数组里：新增 minesweeper/ lianliankan/ 后仍是 7，
  // "缺一个域"看不出、"多一个空目录"也看不出 —— 计数与目录是同一份事实，不能写成两份。
  const domainsDir = path.join(TEST_ROOT, 'cases');
  const domains = fs.existsSync(domainsDir)
    ? fs.readdirSync(domainsDir, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort()
    : [];
  // 10 这个数字是"需要人来确认"的闸：目录数变了就该有人看一眼是不是新域，而不是自动通过。
  // C-83 起 9 → 10：新增 `meta`（元测试：台账 / 静态 / CI / 路由 / 套件资产）。
  // ⚠ 这个数与 `cases/meta/` 目录**必须同批改**：只改数 ⇒ "目录 9 个但要求 10"红；
  //    只建目录 ⇒ "10 个但要求 9"红。而 `meta/` 又不能空着占位（下面 unexpectedEmpty 会判红），
  //    所以它只能"一次建好并搬完"，不能先建空目录、以后再搬（《49》§3.3 #1 / §3.4）。
  const domainsCountOk = domains.length === 10;
  // 有三个域**故意留空**（预留位：用例还在根入口的旧批次里，迁过来之前目录先占住名字）。
  // 只有这三个允许空 —— 其余域被搬空（或新建一个空目录）必须判红，否则"目录还在、用例没了"看着是绿的。
  const RESERVED_EMPTY = ['calendar', 'game2048', 'lovetime'];
  const emptyDomains = domains.filter(d => listTestFiles(path.join('cases', d), '.ft.mjs').length === 0);
  const unexpectedEmpty = emptyDomains.filter(d => !RESERVED_EMPTY.includes(d));
  const runnerFiles = ['index.mjs', 'browser.mjs', 'static.mjs', 'report.mjs'];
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
  const tracked = gitOut('ls-files', 'tools/ft/').split('\n').filter(Boolean);
  const ignored = gitOut('check-ignore', 'tools/ft/functiontest.mjs').length > 0;
  const spec = existsDoc('3测试报告/测试代码规范.md') ? readDoc('3测试报告/测试代码规范.md') : '';
  const specOk = spec.includes('cases/') && spec.includes('runner/') && spec.includes('.ft.mjs');

  const pass = domainsCountOk && unexpectedEmpty.length === 0 && missingRunner.length === 0
    && caseFiles.length >= 1 && badNames.length === 0 && rootCases.length === 0
    // group 反向校验**复用** runner 已经做完的那一份：「每个用例的 group 必须等于所在目录名」
    // 已经在 discoverCases() 里逐条比对并写进 VIOLATIONS，这里断言它为空即可。
    // 别在用例里重写一遍 —— 根入口 63 条用的是批次名/需求号（本轮、R、D-17…），重写会让它们全红。
    && VIOLATIONS.length === 0 && ctx.violations.length === 0
    && missingIds.length === 0 && tracked.length > 0 && !ignored && specOk;

  return {
    pass,
    expect: 'cases/ 下的功能域目录数 = 10、除三个预留空域外不得有空目录、新用例都在分类目录内、文件名与 group 合规、编号连续，且 tools/ft/ 已被版本库跟踪且未被忽略（P-158 后 FT 要进 CI）',
    actual: {
      domains, domainsCountOk, emptyDomains, unexpectedEmpty, reservedEmpty: RESERVED_EMPTY,
      missingRunner, caseFiles, badNames, rootCases,
      discovered: ctx.discovered, violations: ctx.violations,
      caseCount: CASES.length, maxId: ids.at(-1) ?? null, missingIds,
      tracked, ignored, specExists: !!spec, specOk,
      note: 'P-158 起 tools/ft/ 必须入库（tracked 非空 + ignored 为假），否则 CI 的一步无从执行。group 校验只有 runner 那一份（VIOLATIONS）',
    },
  };
});
