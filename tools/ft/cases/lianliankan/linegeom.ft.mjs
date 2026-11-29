// C-80（D-38）连线不漂移：参照格 idx 0 被消（scale .6 缩水）后，端点仍对齐格中心。
// ★ 盘必须「部分污染」：只让 idx 0 空、idx 1/6 活；三格同时被消时误差恰好互相抵消（不修也绿）。
//   期望中心用 offsetLeft/offsetWidth 布局值，绝不用 getBoundingClientRect（那是被测代码自己的公式 = 自证）。
import { ft } from '../../runner/index.mjs';
import { fresh, openWithStorage, waitStable } from '../../runner/browser.mjs';
import { LLK_SEEN, LLK_SESSION, llkCellsWith, llkSessionPayload } from '../../fixtures/llk.mjs';

// v2.7（H-023）：20 行 × 16 列，行主序下标用 `r * 16 + c`。
const idx = (r, c) => r * 16 + c;
const PAIR_A = idx(0, 1);  // 1，与 PAIR_B 相邻必可连
const MID = idx(0, 0);     // 0 空 —— 关键：参照格被消
const PAIR_B = idx(1, 0);  // 6

ft('FT-87', 'lianliankan', '连线端点_参照格被消后仍对齐格中心', async (browser, ctx) => {
  const { ctx: bctx, page, errs } = await fresh(browser);
  try {
    await openWithStorage(page, ctx.base, '/lianliankan', {
      ...LLK_SEEN,
      ['session:' + LLK_SESSION]: llkSessionPayload(
        llkCellsWith([[PAIR_A, 5], [PAIR_B, 5], [idx(6, 4), 7], [idx(6, 5), 7]]), 5),
    }, 1400);

    const before = await page.evaluate(() => [...document.querySelectorAll('.llk-cell[data-face]')].length);
    await page.locator(`.llk-cell[data-idx="${PAIR_A}"]`).click();
    await waitStable(page, () => document.querySelectorAll('.is-selected').length === 1 ? true : null,
      { timeout: 5000, interval: 30 });
    await page.locator(`.llk-cell[data-idx="${PAIR_B}"]`).click();

    const line = await waitStable(page, () => {
      const l = document.querySelector('polyline[data-llk-mode]');
      return l && l.getAttribute('data-llk-mode') === 'success' ? l.getAttribute('points') : null;
    }, { timeout: 3500, interval: 20 });
    const pts = (line.value ?? '').trim().split(/\s+/).filter(Boolean).map(s => s.split(',').map(Number));
    const threePoints = pts.length === 3;   // 正面锚：线没画出来时下面会在空数组上假绿

    const want = await page.evaluate(ids => {
      const b = document.querySelector('.llk-board');
      return ids.map(i => {
        const el = b.querySelector(`[data-idx="${i}"]`);
        return [el.offsetLeft + el.offsetWidth / 2, el.offsetTop + el.offsetHeight / 2];
      });
    }, [PAIR_A, MID, PAIR_B]);

    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    let worst = 0;
    const used = new Set();
    for (const p of pts) {
      let bi = -1, bd = Infinity;
      want.forEach((w, i) => {
        if (used.has(i)) return;
        const d = dist(p, w);
        if (d < bd) { bd = d; bi = i; }
      });
      if (bi >= 0) used.add(bi);
      worst = Math.max(worst, bd);
    }

    const pass = before === 4 && line.ok && threePoints && used.size === 3 && worst <= 2 && errs.length === 0;
    return {
      pass,
      expect: '把参照格消掉后，连接线两端仍落在格子的正中间，不能整体歪一格',
      actual: { before, pts, want, threePoints, used: [...used], worst: Number(worst.toFixed(2)), lineMs: line.ms, errors: errs.slice(0, 3) },
    };
  } finally { await bctx.close(); }
});
