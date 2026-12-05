// D-33 / D-39 漏测补位：真机"格子塌成黑块"三轮没被 FT 抓到，根因是只查 DOM 不查屏幕。
// 这组用例是套件里第一批**像素级**判据：截真实渲染 → canvas 采样格子中心 → 数颜色。
//
// 四象限覆盖（亮/暗 × 有图/拦图）：
//   FT-0 亮色 + 有图      → sprite 应画出图案
//   FT-1 强制暗化 + 有图  → 暗化改写颜色，但不应把图案抹掉
//   FT-2 亮色 + 拦图      → 字牌图（SVG data-URI）应露出
//   FT-3 强制暗化 + 拦图  → 用户截图那一格：暗化 + 无 sprite，字牌仍须可见
//
// 判据纪律：不看 computed style / data-* 取证字段有没有"声明"，只看采样出来的像素。
import { ft } from '../../runner/index.mjs';
import { openWithStorage } from '../../runner/browser.mjs';
import { sampleGrid, setAutoDark, autoDarkProbe, mobileContext } from '../../runner/visual.mjs';
import { LLK_BOARD, LLK_SEEN } from '../../fixtures/llk.mjs';

// v2.7（H-023）：20 行 × 16 列 = 320 个格位。
const BOARD = { cols: 16, rows: 20 };

// 「有图案」的格数下限**按可消除数算**，不写死：
// 320 格里 128~130 格铺了方块，其余是黑块与空位 —— 那两类中心是纯色，本来就只会采到 1 种颜色。
// 拿全盘 320 当分母的写法（v1.x 的「48 格里至少 40 格」）在这里必然红。
// 可消除数**从页面上取**（`[data-face]` 的个数就是它），不解析 C# 点阵 —— 那个正则在 e2e 侧已有一份，
// 再抄一份就是"改图必漏"的双份真源。取页面自证的值也够用：断言的是"这些方块真的画出了图案"。
const PATTERN_RATIO = 0.85;
// 12 张点阵里**最少**的那张的可消除数 —— 低于它就是"没铺盘"，不该被 0.85 兜过去。
// v2.7 时最小是鸡（134）；《61》C-117 降量到 64 对后是 128（除虎 130 外全 128）。
// ⚠ 这个数是"全年第 1 到 12 月"的下界，不是当月值 —— 拿当月值当门槛，换月就会假红。
const MIN_BLOCKS = 128;
const minPattern = blocks => Math.floor(blocks * PATTERN_RATIO);

/** 页面自报的可消除方块数 —— 与 `LianliankanThemes.PlayableCount(issue)` 同值。 */
const blockCount = page => page.locator('.llk-cell[data-face]').count();

const cleanErrors = errs => errs.filter(e => !/Failed to load resource|ERR_FAILED/.test(e));

ft('FT-90', 'lianliankan', '亮色有图_320格位里的方块确有图案不是纯色块', async (browser, ctx) => {
  const { ctx: bctx, page, errs } = await mobileContext(browser);
  try {
    await openWithStorage(page, ctx.base, '/lianliankan', LLK_SEEN, 1600);
    const blocks = await blockCount(page);
    const grid = await sampleGrid(page, '.llk-board', BOARD);
    const need = minPattern(blocks);
    const pass = grid.total === LLK_BOARD.cells && blocks >= MIN_BLOCKS && grid.colored >= need
      && grid.cellH >= 12 && cleanErrors(errs).length === 0;
    return {
      pass,
      expect: '手机视口亮色下，320 个格位中"铺了方块"的那些（≥130 个）至少 85% 中心采到 2 种以上颜色'
        + '（图案可见），格子高度 ≥12px 不塌陷',
      actual: { blocks, need, colored: grid.colored, total: grid.total, cellW: grid.cellW, cellH: grid.cellH,
        samplePalette: grid.cells.filter(c => c.colors >= 2).slice(0, 3),
        flatCells: grid.cells.filter(c => c.colors === 1).map(c => c.r * BOARD.cols + c.c).slice(0, 12),
        errors: cleanErrors(errs).slice(0, 3) },
    };
  } finally { await bctx.close(); }
});

ft('FT-91', 'lianliankan', '强制暗化下有图_图案不被暗化抹掉', async (browser, ctx) => {
  const { ctx: bctx, page, errs } = await mobileContext(browser);
  try {
    await setAutoDark(page, true);
    await openWithStorage(page, ctx.base, '/lianliankan', LLK_SEEN, 1600);
    const probe = await autoDarkProbe(page);
    const blocks = await blockCount(page);
    const grid = await sampleGrid(page, '.llk-board', BOARD);
    // 探针没生效（内核不支持 CDP 暗化）就不能拿"图案还在"当产品通过。
    // P-162：这里原来是 `{ pass:false, kind:'observe' }` —— "没验"被记成了"验了但不判"，
    //   屏幕上只打一行 OBSV，退出码 0。改 `skip` 是**说清"本次未真正执行判据"**，
    //   并带原因码：同名 reason 连续 3 轮就红（这台机器上这套用例已经形同不存在）。
    if (!probe.active) {
      return { kind: 'skip', reason: 'probe-inactive',
        expect: '强制暗化生效时图案仍可见',
        actual: { note: '本机内核未进入暗化，四象限中的暗化半边无法判定', probe,
          colored: grid.colored, total: grid.total } };
    }
    const need = minPattern(blocks);
    const pass = grid.total === LLK_BOARD.cells && blocks >= MIN_BLOCKS && grid.colored >= need
      && grid.cellH >= 12 && cleanErrors(errs).length === 0;
    return {
      pass,
      expect: '强制暗化下，铺了方块的格位仍有 ≥85% 中心保留图案颜色（暗化改色但不抹图），格子不塌',
      actual: { probe, blocks, need, colored: grid.colored, total: grid.total, cellH: grid.cellH,
        flatCells: grid.cells.filter(c => c.colors === 1).map(c => c.r * BOARD.cols + c.c).slice(0, 12),
        errors: cleanErrors(errs).slice(0, 3) },
    };
  } finally { await bctx.close(); }
});

ft('FT-92', 'lianliankan', '亮色拦图_字牌图露出而不是黑块', async (browser, ctx) => {
  const { ctx: bctx, page, errs } = await mobileContext(browser);
  try {
    await page.route('**/Images/llk/faces.png', r => r.abort().catch(() => {}));
    await openWithStorage(page, ctx.base, '/lianliankan', LLK_SEEN, 1800);
    const blocks = await blockCount(page);
    const grid = await sampleGrid(page, '.llk-board', BOARD);
    const need = minPattern(blocks);
    const pass = grid.total === LLK_BOARD.cells && blocks >= MIN_BLOCKS && grid.colored >= need
      && grid.cellH >= 12 && cleanErrors(errs).length === 0;
    return {
      pass,
      expect: 'sprite 被拦掉后，铺了方块的格位仍有 ≥85% 露出字牌图（两色以上），不是纯平深块',
      actual: { blocks, need, colored: grid.colored, total: grid.total, cellH: grid.cellH,
        samplePalette: grid.cells.filter(c => c.colors >= 2).slice(0, 3),
        flatCells: grid.cells.filter(c => c.colors === 1).map(c => c.r * BOARD.cols + c.c).slice(0, 12),
        errors: cleanErrors(errs).slice(0, 3) },
    };
  } finally { await bctx.close(); }
});

ft('FT-93', 'lianliankan', '强制暗化加拦图_字牌仍可见', async (browser, ctx) => {
  const { ctx: bctx, page, errs } = await mobileContext(browser);
  try {
    await setAutoDark(page, true);
    await page.route('**/Images/llk/faces.png', r => r.abort().catch(() => {}));
    await openWithStorage(page, ctx.base, '/lianliankan', LLK_SEEN, 1800);
    const probe = await autoDarkProbe(page);
    const blocks = await blockCount(page);
    const grid = await sampleGrid(page, '.llk-board', BOARD);
    if (!probe.active) {
      // P-162：同上，改 `skip` + 原因码（原本是 observe，"没验"混进了"验了不判"）。
      return { kind: 'skip', reason: 'probe-inactive',
        expect: '暗化 + 无 sprite 时字牌仍可见',
        actual: { note: '本机内核未进入暗化，用户截图那一格无法判定', probe,
          colored: grid.colored, total: grid.total } };
    }
    const need = minPattern(blocks);
    const pass = grid.total === LLK_BOARD.cells && blocks >= MIN_BLOCKS && grid.colored >= need
      && grid.cellH >= 12 && cleanErrors(errs).length === 0;
    return {
      pass,
      expect: '强制暗化且 sprite 被拦（用户截图场景）：铺了方块的格位仍有 ≥85% 字牌可辨，不是黑块',
      actual: { probe, blocks, need, colored: grid.colored, total: grid.total, cellH: grid.cellH,
        samplePalette: grid.cells.filter(c => c.colors >= 2).slice(0, 3),
        flatCells: grid.cells.filter(c => c.colors === 1).map(c => c.r * BOARD.cols + c.c).slice(0, 12),
        errors: cleanErrors(errs).slice(0, 3) },
    };
  } finally { await bctx.close(); }
});
