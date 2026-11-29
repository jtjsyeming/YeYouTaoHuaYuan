// C-73（D-34）判据优先级：页面自己的资源条目（直接事实）优先于 JS 探针（代理指标）。
// 两条互补：① CSS 成 + 探针必败 ⇒ 不摘图（条目闸短路）；② 先降级 + 图迟到 ⇒ 退避撤 class 自愈。
// 造"CSS 成、JS 败"必须打桩 Image.src，不能按请求序号拦截（CSS 命中缓存后探针根本不发第二个请求）。
import { ft } from '../../runner/index.mjs';
import { fresh, openWithStorage, waitStable, sleep } from '../../runner/browser.mjs';
import { LLK_SEEN } from '../../fixtures/llk.mjs';

const stubProbeFail = () => {
  const RealImage = window.Image;
  const desc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  window.__ftLlkProbeHits = 0;
  localStorage.setItem('jtjsym.llk.rulesSeen', '1');
  window.Image = function () {
    const img = new RealImage();
    Object.defineProperty(img, 'src', {
      configurable: true,
      get() { return desc.get.call(img); },
      set() {
        window.__ftLlkProbeHits += 1;
        setTimeout(() => img.dispatchEvent(new Event('error')), 0);
      },
    });
    return img;
  };
};

const rtFacts = page => page.evaluate(() => {
  const abs = new URL('/Images/llk/faces.png', document.baseURI).href;
  const es = performance.getEntriesByName(abs);
  return { url: abs, n: es.length, status: es.map(e => e.responseStatus ?? 200) };
});

ft('FT-81', 'lianliankan', 'CSS图已到但JS探针失败_不摘图且走条目闸', async (browser, ctx) => {
  const { ctx: bctx, page, errs } = await fresh(browser, { width: 1400, height: 1000 }, stubProbeFail);
  try {
    await openWithStorage(page, ctx.base, '/lianliankan', LLK_SEEN, 1600);
    const state = await waitStable(page, () => {
      const b = document.querySelector('.llk-board');
      return b && b.dataset.llkSprite === 'ok'
        ? { src: b.dataset.llkSpriteSrc, degraded: b.classList.contains('llk-no-sprite') }
        : null;
    }, { timeout: 7000, interval: 60 });

    // 两个场景锚缺一不可：只查条目无法排除"根本没请求过图"；只查打桩无法证明 CSS 真的可用。
    const rt = await rtFacts(page);
    const probe = await page.evaluate(async () => {
      const before = window.__ftLlkProbeHits;
      const img = new Image();
      // src 必须在 await 之前赋值：await 会立即挂起，写在它后面等于先等满 900ms 才触发打桩。
      const p = new Promise(res => {
        img.onerror = () => res('error');
        img.onload = () => res('load');
        setTimeout(() => res('timeout'), 900);
      });
      img.src = '/Images/llk/faces.png';
      return { delta: window.__ftLlkProbeHits - before, outcome: await p };
    });

    const pass = state.ok && state.value.src === 'css' && state.value.degraded === false
      && rt.n >= 1 && rt.status.includes(200)
      && probe.delta === 1 && probe.outcome === 'error' && errs.length === 0;
    return {
      pass,
      expect: 'JS 探针明明失败，但页面自己已经拿到图 ⇒ 不降级，取证字段标记为 css 短路',
      actual: { state: state.value, rt, probe, errors: errs.slice(0, 3) },
    };
  } finally { await bctx.close(); }
});

ft('FT-82', 'lianliankan', '图迟到后_降级态自动撤销回到正常牌面', async (browser, ctx) => {
  const { ctx: bctx, page, errs } = await fresh(browser, { width: 1400, height: 1000 }, stubProbeFail);
  try {
    // CSS 图晚 6s：探针先瞬 error → 降级；图到后条目出现 → 退避复查撤 class。
    await page.route('**/Images/llk/faces.png', async r => {
      await sleep(6000);
      await r.continue().catch(() => {});
    });
    await openWithStorage(page, ctx.base, '/lianliankan', LLK_SEEN, 1600);

    const down = await waitStable(page, () => {
      const b = document.querySelector('.llk-board');
      return b && b.dataset.llkSprite === 'fallback'
        ? { degraded: b.classList.contains('llk-no-sprite') } : null;
    }, { timeout: 11000, interval: 80 });

    const up = await waitStable(page, () => {
      const b = document.querySelector('.llk-board');
      return b && b.dataset.llkSprite === 'ok'
        ? { src: b.dataset.llkSpriteSrc, degraded: b.classList.contains('llk-no-sprite') } : null;
    }, { timeout: 16000, interval: 120 });

    const spriteBack = await page.evaluate(() => {
      const c = document.querySelector('.llk-cell[data-face]');
      return c ? getComputedStyle(c).backgroundImage.includes('faces.png') : false;
    });

    const pass = down.ok && down.value.degraded === true
      && up.ok && up.value.src === 'css' && up.value.degraded === false
      && spriteBack && errs.length === 0;
    return {
      pass,
      expect: '弱网先看到字牌，图到了之后自动切回 sprite；恢复由资源条目判定，不需要再发探针请求',
      actual: { down: down.value, downMs: down.ms, up: up.value, upMs: up.ms,
        spriteBack, errors: errs.slice(0, 3) },
    };
  } finally { await bctx.close(); }
});
