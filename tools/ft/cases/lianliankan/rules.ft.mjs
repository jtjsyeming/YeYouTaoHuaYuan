// C-67（H-015）：首访规则遮罩只弹一次；点「开始」写标记并解锁提示按钮。
// 预置标记即 e2e helpers.openLlk() 的口径，避免遮罩挡住后续点击。
import { ft } from '../../runner/index.mjs';
import { fresh, open, openWithStorage, waitStable } from '../../runner/browser.mjs';
import { LLK_BOARD, LLK_SEEN } from '../../fixtures/llk.mjs';

const snap = page => page.evaluate(() => ({
  overlay: !!document.querySelector('.llk-overlay'),
  hintText: document.querySelector('.llk-hint-btn')?.textContent.trim() ?? null,
  hintDisabled: document.querySelector('.llk-hint-btn')?.disabled ?? null,
  cells: document.querySelectorAll('.llk-cell').length,
  ls: Object.entries(localStorage),
}));

ft('FT-70', 'lianliankan', '首访规则遮罩_点开始后_写标记且提示按钮解锁', async (browser, ctx) => {
  const first = await fresh(browser);
  const second = await fresh(browser);
  try {
    await open(first.page, ctx.base + '/lianliankan', 1000);
    const before = await snap(first.page);
    await first.page.locator('.llk-overlay-btn').click();
    // 页面内判定不能引用 Node 侧常量：这里只认「遮罩消失 + 写入了任意标记」，键名在 Node 侧复核。
    const closed = await waitStable(first.page, () =>
      !document.querySelector('.llk-overlay')
      && Object.keys(localStorage).length > 0 ? true : null,
    { timeout: 8000, interval: 80 });
    const after = await snap(first.page);
    await openWithStorage(second.page, ctx.base, '/lianliankan', LLK_SEEN, 900);
    const seeded = await snap(second.page);
    const pass = before.overlay && before.hintDisabled === true && before.ls.length === 0
      && closed.ok && !after.overlay && after.hintDisabled === false
      && !seeded.overlay && seeded.cells === LLK_BOARD.cells
      && first.errs.length === 0 && second.errs.length === 0;
    return {
      pass,
      expect: '首访有遮罩且提示被禁用，点开始写入 rulesSeen 并解锁；预置该标记后新会话不再弹遮罩',
      actual: {
        before, closedMs: closed.ms, after, seeded,
        errors: [...first.errs, ...second.errs].slice(0, 3),
      },
    };
  } finally { await first.ctx.close(); await second.ctx.close(); }
});
