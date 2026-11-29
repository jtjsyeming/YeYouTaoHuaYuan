// C-65（D-29）：「最快时间」单行跟随难度，不再两段并排、不串档。
// 判据来源：2026-11-14 交互探针实测（初级 44 / 中级 77、切档后 81→256 格）。
import { ft } from '../../runner/index.mjs';
import { fresh, openWithStorage, waitStable } from '../../runner/browser.mjs';

const readBest = page => page.evaluate(() => ({
  count: document.querySelectorAll('.best-score').length,
  text: document.querySelector('.best-score')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
  diff: document.querySelector('.best-score')?.getAttribute('data-diff') ?? null,
  cells: document.querySelectorAll('.ms-cell').length,
}));

ft('FT-67', 'minesweeper', '最快时间_切换难度后_只显示当前档且不串档', async (browser, ctx) => {
  const { ctx: bctx, page, errs } = await fresh(browser);
  try {
    await openWithStorage(page, ctx.base, '/minesweeper', {
      'jtjsym.ms.fastest.beginner': '44',
      'jtjsym.ms.fastest.intermediate': '77',
    }, 900);
    const beginner = await readBest(page);
    // fluent-select 的选项默认收起，必须先展开再点（2026-11-14 交互探针实测）。
    await page.locator('.ms-difficulty').click();
    await page.waitForTimeout(250);
    await page.locator('.ms-difficulty fluent-option[value="intermediate"]').click();
    const switched = await waitStable(page, () => {
      const el = document.querySelector('.best-score');
      return el?.getAttribute('data-diff') === 'intermediate'
        && document.querySelectorAll('.ms-cell').length === 256 ? true : null;
    }, { timeout: 8000, interval: 80 });
    const intermediate = await readBest(page);

    const pass = beginner.count === 1 && beginner.diff === 'beginner'
      && /44 秒/.test(beginner.text || '') && !/77/.test(beginner.text || '')
      && switched.ok
      && intermediate.count === 1 && intermediate.diff === 'intermediate'
      && /77 秒/.test(intermediate.text || '') && !/44/.test(intermediate.text || '')
      && intermediate.cells === 256 && errs.length === 0;
    return {
      pass,
      expect: '两档纪录都预置时，初级视图只显示初级值、切中级后只显示中级值，且始终只有一行最快时间',
      actual: { beginner, switchedMs: switched.ms, intermediate, switchOk: switched.ok, errors: errs.slice(0, 3) },
    };
  } finally { await bctx.close(); }
});
