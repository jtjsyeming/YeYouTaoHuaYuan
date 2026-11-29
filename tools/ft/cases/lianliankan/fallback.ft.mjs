// C-72（H-016 / D-33）图真的画不出来时，纯平色块要降级成可读的字牌。
// v2.7（H-023）：盘面 16 列 ⇒ 320 屏格宽 13.25px，两字放不下 ⇒ 字牌降成**单字标**（`LlkCopy.ShortName1`）。
// 判据来源：2026-11-15 LL-24 实测（route abort → 米白底 #F3ECE1 / 深字 #2B2B2B / 字标字数）。
// C-73 之后多了取证字段 data-llk-sprite-src：abort 场景仍应走探针（probe），不能伪装成条目闸短路。
import { ft } from '../../runner/index.mjs';
import { fresh, openWithStorage, waitStable } from '../../runner/browser.mjs';
import { LLK_SEEN } from '../../fixtures/llk.mjs';

ft('FT-80', 'lianliankan', '图被拦_降级单字牌可读且颜色固定', async (browser, ctx) => {
  const { ctx: bctx, page, errs } = await fresh(browser);
  try {
    // 必须 route.abort 而非改 CSS：要造「浏览器侧真的没图」这一半象限。
    await page.route('**/Images/llk/faces.png', r => r.abort().catch(() => {}));
    await openWithStorage(page, ctx.base, '/lianliankan', LLK_SEEN, 1600);

    const state = await waitStable(page, () => {
      const b = document.querySelector('.llk-board');
      return b && b.dataset.llkSprite === 'fallback'
        ? { src: b.dataset.llkSpriteSrc, cls: b.classList.contains('llk-no-sprite') }
        : null;
    }, { timeout: 9000, interval: 80 });

    const card = await page.evaluate(() => {
      const c = [...document.querySelectorAll('.llk-cell[data-face]')][0];
      const fb = c?.querySelector('.llk-face-fb');
      if (!fb) return null;
      const s = getComputedStyle(fb);
      return {
        text: fb.textContent.trim(),
        display: s.display,
        bg: s.backgroundColor,
        color: s.color,
        stripe: s.borderLeftWidth,
        sprite: getComputedStyle(c).backgroundImage,
        cls: c.className,
      };
    });

    // route.abort() 必然让浏览器打一条资源加载失败 —— 这是本用例造出来的场景，不是产品异常。
    // 其余 console / pageerror 仍算红，不能把整个 errs 一放了之。
    const productErrs = errs.filter(e => !/Failed to load resource: net::ERR_FAILED/.test(e));
    // C-92（D-39）改了"降级后背景怎么写"：不再是 background-image:none，而是**收成一层字牌图**。
    // 判据随之从"等于 'none'"改成"没有 sprite 且确实声明了字牌图" —— 后者更严（前者任何非 sprite 值都算过）。
    const noSprite = !/faces\.png/.test(card.sprite) && /data:image\/svg\+xml/.test(card.sprite);
    const pass = state.ok && state.value.cls === true && state.value.src === 'probe'
      && !!card && card.text.length === 1 && card.display !== 'none'
      && card.bg === 'rgb(243, 236, 225)' && card.color === 'rgb(43, 43, 43)'
      && noSprite && productErrs.length === 0;
    return {
      pass,
      expect: '图被浏览器拦掉时，格子换成单字牌：米白底深字、可读、sprite 关掉且只剩字牌图；取证字段说明是探针判出来的',
      actual: { state: state.value, stateMs: state.ms, card,
        productErrors: productErrs.slice(0, 3), abortedResourceNoise: errs.length - productErrs.length },
    };
  } finally { await bctx.close(); }
});
