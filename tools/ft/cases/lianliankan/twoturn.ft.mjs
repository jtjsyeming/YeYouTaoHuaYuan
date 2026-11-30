// C-78（D-37）两折可连不再误判「连不上」：4 块最小盘中 face1 的 (0,0)/(5,4) 真最省 = 2 拐。
// 修复前 0-1 BFS 同层先到先得多报 1 拐（→3）⇒ 落③层不消除、画虚线；这里用「消除 + 实线」双锚。
// 4 块 = 2 对，过成对闸；奇数档会被静默丢弃回落真实盘（指纹：块数变成满盘 128~130）。
//
// ⚠ v2.7（H-023）盘面是 20 行 × 16 列 ⇒ 行主序下标必须用 `r * 16 + c` 算，(5,4) = 84、(4,0) = 64。
//   沿用 8×6 时代的 34 / 24 会落到**完全不同的格**（34 = (2,2)），造出来的盘和注释描述的几何无关。
import { ft } from '../../runner/index.mjs';
import { fresh, openWithStorage, waitStable } from '../../runner/browser.mjs';
import { LLK_SEEN, LLK_SESSION, llkCellsWith, llkSessionPayload } from '../../fixtures/llk.mjs';

const COLS = 16;
const idx = (r, c) => r * COLS + c;
const A = idx(0, 0);
const B = idx(5, 4);    // 与 A 两折可连（↑ → → ↓ 走到第 5 行上方再进格）
const O1 = idx(0, 3);   // 障碍：堵掉「沿第 0 行横着走过去」那条 1 拐捷径
const O2 = idx(4, 0);   // 障碍：堵掉「沿第 0 列竖着走下去」那条 1 拐捷径

ft('FT-86', 'lianliankan', '两折可连_点下去消除且画实线不画虚线', async (browser, ctx) => {
  const { ctx: bctx, page, errs } = await fresh(browser);
  try {
    await openWithStorage(page, ctx.base, '/lianliankan', {
      ...LLK_SEEN,
      ['session:' + LLK_SESSION]: llkSessionPayload(
        llkCellsWith([[A, 1], [O1, 2], [O2, 2], [B, 1]]), 5),
    }, 1400);

    const live = await page.evaluate(() => [...document.querySelectorAll('.llk-cell[data-face]')]
      .map(c => ({ i: Number(c.getAttribute('data-idx')), f: Number(c.getAttribute('data-face')) })));
    const seeded = live.length === 4 && live.filter(x => x.f === 1).length === 2;

    await page.locator(`.llk-cell[data-idx="${A}"]`).click();
    await waitStable(page, () => document.querySelectorAll('.is-selected').length === 1 ? true : null,
      { timeout: 5000, interval: 30 });
    await page.locator(`.llk-cell[data-idx="${B}"]`).click();

    const gone = await waitStable(page, i =>
      document.querySelector(`.llk-cell[data-idx="${i}"]`)?.classList.contains('is-gone') ? true : null,
    { timeout: 4000, interval: 20, arg: A });
    // 实线正面锚：修复前落③层画虚线并留 hint class，这里两者都要排除
    const line = await waitStable(page, () => {
      const l = document.querySelector('polyline[data-llk-mode]');
      return l ? l.getAttribute('data-llk-mode') : null;
    }, { timeout: 3000, interval: 20 });
    const hintCells = await page.locator('.llk-cell.is-hint').count();

    const pass = seeded && gone.ok && line.value === 'success' && hintCells === 0 && errs.length === 0;
    return {
      pass,
      expect: '两折就能连上的一对，点下去要真的消掉并画实线，不该画成「连不上」的虚线',
      actual: { live, seeded, goneMs: gone.ms, lineMode: line.value, hintCells, errors: errs.slice(0, 3) },
    };
  } finally { await bctx.close(); }
});
