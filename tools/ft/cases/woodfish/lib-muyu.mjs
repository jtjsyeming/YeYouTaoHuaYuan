// 电子木鱼域内共用：按钮选择器与飘字取数（原 `Test/functiontest.mjs:1629-1635`，C-89 迁入）
// `fishStatus` / `fishCountOf` 不在这里重复：`runner/browser.mjs` 早有同名导出（C-83 前的重复实现已清）。

export const FISH = 'fluent-button.muyu-btn';
export const fishPops = page => page.evaluate(() => [...document.querySelectorAll('.gongde-pop')].map(e => {
  const c = getComputedStyle(e);
  return { text: e.textContent, left: parseFloat(e.style.left), top: parseFloat(e.style.top),
    aria: e.getAttribute('aria-hidden'), position: c.position,
    duration: c.animationDuration, color: c.color, animation: c.animationName };
}));
