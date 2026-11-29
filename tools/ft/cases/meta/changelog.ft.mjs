// 《28》v2.0 改动清单静态核对（原「本轮」组，C-91 迁入）
// 编号：FT-46
// 来源：2026-11-17 批 C 域迁移（C-84~C-91，《49》§3）。用例体逐字搬迁，只改两处：
//   group 由批次名改为所在域目录名（FT-66 要求）、BASE 常量改为 getBase()（--base 仍由根入口 setBase）。

import { ft } from '../../runner/index.mjs';
import { readSrc } from '../../runner/static.mjs';
import { TETRIS } from '../../fixtures/layout.mjs';


// ═══════════════ 本轮专项：《28》v2.0 开放项一次性收口（2026-11-08 第 2 轮） ═══════════════
// 独立实现，不复用既有 e2e 断言。两条线：① 新改动本身是否逐点落地；
// ② 新改动有没有打断别的路径（骨架化副作用 / 布局边界 / 就绪信号生命周期 / 子集机制）。

ft('FT-46', 'meta', '《28》v2.0 改动清单逐点静态落地核对', async () => {
  const core = readSrc('jtjsym/jtjsym/Services/Game2048Core.cs');
  const g2048 = readSrc('jtjsym/jtjsym/Pages/MyPage/Game_2048.razor');
  const tetris = readSrc('jtjsym/jtjsym/Pages/MyPage/Tetris.razor');
  const ltime = readSrc('jtjsym/jtjsym/wwwroot/js/lovetimer.js');
  const kbd = readSrc('jtjsym/jtjsym/wwwroot/js/gamekeyboard.js');
  const pkg = readSrc('tools/e2e/package.json');
  const yml = readSrc('.github/workflows/tests.yml');
  const nf = readSrc('tools/e2e/tests/code_nf.spec.mjs');
  const d08 = readSrc('tools/e2e/tests/d08_visibility.spec.mjs');
  const d14 = readSrc('tools/e2e/tests/d14_mobile_layout.spec.mjs');
  const d18 = readSrc('tools/e2e/tests/d18_archive_guard.spec.mjs');
  const unit = readSrc('jtjsym/jtjsym.Tests/Game2048CoreTests.cs');
  const readme = readSrc('README.md');
  const gi = readSrc('.gitignore');
  // C-86 域迁移后 FT-28 不再住根入口：本行只用于「FT-28 是否仍是 observe」这一条登记，
  // 所以指向它的新家（cases/game2048/gate.ft.mjs）而不是 functiontest.mjs。
  const own = readSrc('tools/ft/cases/game2048/gate.ft.mjs');
  // ── P-071：布局预算改为「提取产品实际值 + 比对登记表」 ──
  // ⚠ 正则必须带上下文：`/min-height: (\d+)px/` 的首个命中是 :324 的 `60px`（面板最小高度），
  //   `/100dvh - (\d+)px/` 的首个命中是 :213 的 `142px`（基础公式），照抄会立刻误红。
  //   下面两条分别锚在"媒体查询断点"与"max(12px, …) 地板"上，全文件各只有一处。
  const budget = Number((/max\(12px, calc\(\(100dvh - (\d+)px\) \/ 20\)\)/.exec(tetris) || [])[1] ?? NaN);
  const bp = Number((/and \(min-height: (\d+)px\)/.exec(tetris) || [])[1] ?? NaN);
  const infoRows = (tetris.match(/class="info-row[^"]*"/g) || []).length; // :59 / :67 / :76（第 3 处是 info-row best-score）
  const budgetDetail = {
    actual: { budget, bp, infoRows },
    expected: { budgetPx: TETRIS.budgetPx, breakpointPx: TETRIS.breakpointPx, infoRows: TETRIS.infoRows },
    hint: '若刚给侧栏加/删了信息行，请同步 tools/ft/fixtures/layout.mjs 并在注释里注明来源编号（C-52 / D-23 先例）',
  };
  const checks = {
    p019_coreMigration: /public static bool IsValidArchive/.test(core) && /Game2048Core\.IsValidArchive\(cells, score\)/.test(g2048),
    p019_mod4: /score % 4 != 0/.test(core),
    p020_skeleton: /isRestoring \? "" :/.test(g2048) && /isRestoring \? "—"/.test(g2048),
    p023_767: /max-width: 767px/.test(tetris) && !/max-width: 780px/.test(tetris),
    // 判据变更（第 9 轮）：C-52 / D-23 加「最高分」一行后侧栏 +30，预算常数 450 → 480。
    // 旧写法把旧实现的字面量当回归判据，改盯「常数已同步 + 431px 断点仍在 + 信息行数对得上 + 注明来源」。
    // P-071：数值不再写死在用例里，统一从 Test/fixtures/layout.mjs 的 TETRIS 登记表取。
    p023_budget:
      budget === TETRIS.budgetPx &&
      bp === TETRIS.breakpointPx &&
      infoRows === TETRIS.infoRows &&
      new RegExp(TETRIS.sourceIssue).test(tetris),
    p026_initialSync: /OnVisibilityChanged', document\.visibilityState/.test(ltime),
    p027_testPr: /"test:pr"/.test(pkg) && /npm run test:pr/.test(yml),
    p029_xmlContract: /长度由调用方保证/.test(core),
    p032_errorText: /errs\.slice\(0, 4\)/.test(nf),
    p035_readme: !/1设计文档\//.test(readme),
    p035_gitignore: /1设计文档\//.test(gi),
    p039_readyFlag: /__jtjsymKbdReady = true/.test(kbd) && /__jtjsymKbdReady = false/.test(kbd),
    d08_4: /D08-4 初始即 hidden/.test(d08),
    d18_non4: /archive\(\[4, 4\], 6\)/.test(d18),
    d14_768: /w: 768, h: 1024/.test(d14),
    unitTheory: /IsValidArchive_EnforcesAllFourCriteria/.test(unit) && /Merge_ThreeCellLine_ReturnsThreeCells/.test(unit),
  };
  const missing = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
  // 《28》v2.0 §2.7 / §9 要求把 FT-28 从 observe 升为门禁，单列登记（不进本用例判红）
  const i28 = own.indexOf("ft('FT-28',");
  const ft28StillObserve = i28 >= 0 && /kind:\s*'observe'/.test(own.slice(i28, i28 + 2600));
  return {
    pass: missing.length === 0,
    expect: '17 个改动点应在产品代码 / 测试资产中逐点可证',
    actual: {
      checks, missing, ft28StillObserve,
      // ← P-071：红的时候这一行就是"下一步"。原先只有 missing 的键名，
      //   看得到 `p023_budget` 红了却看不到"产品 480 / 登记表 450"，得自己去 grep 源码。
      budgetDetail,
      note: 'FT-28 仍为 observe 属《28》§9 要求未落实的实施偏差，单列登记；STA 判据不覆盖它',
    },
  };
});
