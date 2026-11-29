// C-71（D-32）消除瞬间不再把 sprite 顶成第 1 张脸。
// 判据来源：2026-11-15 LL-23 逐帧探针 —— 修复前第二击后 21ms 跳变，且 opacity 在 340ms 延迟期恒为 1，
// 错误图案静止可见 330ms。这里用「按格锚点 + face≥2 + backgroundPosition」三件套独立看守。
import { ft } from '../../runner/index.mjs';
import { fresh, openWithStorage, waitStable } from '../../runner/browser.mjs';
import { LLK_SEEN, LLK_SESSION, llkCellsWith, llkSessionPayload } from '../../fixtures/llk.mjs';

const A = 0;                 // idx(0,0)
const B = 1;                 // idx(0,1)，与 A 相邻必可连
const TARGET = 9;            // Position(9)=(2,1)，两轴都非零 ≠ 兜底 (0,0)
const FILLER = 1;            // 另一对，避免消完即胜局（其余 44 格本就 is-gone）

const readPos = (page, i) => page.evaluate(n => {
  const e = document.querySelector(`.llk-cell[data-idx="${n}"]`);
  if (!e) return null;
  const cs = getComputedStyle(e);
  return {
    bg: cs.backgroundPosition,
    c: e.style.getPropertyValue('--c'),
    r: e.style.getPropertyValue('--r'),
    gone: e.classList.contains('is-gone'),
    face: e.getAttribute('data-face'),
  };
}, i);

ft('FT-79', 'lianliankan', '消除瞬间_图案停在原位不跳成第一张脸', async (browser, ctx) => {
  const { ctx: bctx, page, errs } = await fresh(browser);
  try {
    await openWithStorage(page, ctx.base, '/lianliankan', {
      ...LLK_SEEN,
      ['session:' + LLK_SESSION]: llkSessionPayload(
        llkCellsWith([[A, TARGET], [B, TARGET], [46, FILLER], [47, FILLER]]), 5),
    }, 1400);

    const live = await page.evaluate(() => [...document.querySelectorAll('.llk-cell[data-face]')]
      .map(c => ({ i: Number(c.getAttribute('data-idx')), f: Number(c.getAttribute('data-face')) })));
    const seeded = live.length === 4 && live.filter(x => x.f === TARGET).length === 2;

    const before = await readPos(page, A);
    // 橡皮图章看守：若基线就是兜底 0% 0%，本用例在修复前后都绿，什么也守不住。
    const nonFallback = !!before && before.bg !== '0% 0%';

    await page.locator(`.llk-cell[data-idx="${A}"]`).click();
    await waitStable(page, () => document.querySelectorAll('.is-selected').length === 1 ? true : null,
      { timeout: 6000, interval: 30 });
    await page.locator(`.llk-cell[data-idx="${B}"]`).click();   // 裸 click，不睡掉渲染窗口

    const gone = await waitStable(page, i =>
      document.querySelector(`.llk-cell[data-idx="${i}"]`)?.classList.contains('is-gone') ? true : null,
    { timeout: 4000, interval: 10, arg: A });
    const after = await readPos(page, A);

    // 窗口是单向的：消除后图案再也不该变，读晚无妨；读早已被 is-gone 锚点挡住。
    const pass = seeded && nonFallback && gone.ok && !!after
      && after.bg === before.bg && after.face === null && errs.length === 0;
    return {
      pass,
      expect: '点掉一对图案后，消失中的格子仍停在原来的图案上，不跳成第 1 张脸；脸编号字段按约定移除',
      actual: {
        live, seeded, before, after, goneMs: gone.ms, nonFallback,
        errors: errs.slice(0, 3),
      },
    };
  } finally { await bctx.close(); }
});
