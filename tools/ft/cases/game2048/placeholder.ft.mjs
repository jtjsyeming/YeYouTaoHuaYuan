// C-74（D-35 / P-040）2048 最高分：预渲染首帧必须是占位，读到存储后才解锁真实值。
// 两半缺一即等于没修：只改模板 ⇒ 交互首帧被 isBestLoaded 提前置位顶成 0；
// 只改时序 ⇒ 预渲染那一帧仍是「最高分：0」。这里两半分别取样，任一半错都判红。
import { ft } from '../../runner/index.mjs';
import { fresh, waitStable } from '../../runner/browser.mjs';

const KEY = 'jtjsym.g2048.best';
const BEST = 732;

ft('FT-85', 'game2048', '最高分_预渲染占位且读到后才显示真实值', async (browser, ctx) => {
  const { ctx: bctx, page, errs } = await fresh(browser);
  try {
    await page.goto(ctx.base + '/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, String(BEST)]);
    const resp = await page.goto(ctx.base + '/game_2048', { waitUntil: 'domcontentloaded' });
    const html = await resp.text();
    const head = html.match(/最高分：[^<]{0,20}/g)?.slice(0, 2) ?? [];
    // 预渲染（ServerPrerendered）那一帧必须仍是占位，绝不能出现「最高分：0」
    const prerenderOk = /最高分：(?:&#x2014;|—|&mdash;)/.test(html) && !/最高分：\s*0(?!\d)/.test(html);

    await page.waitForFunction(() => !!window.Blazor, null, { timeout: 15000 }).catch(() => {});
    const live = await waitStable(page, s =>
      document.querySelector('p.best-score')?.textContent?.trim() === s ? s : null,
    { timeout: 8000, interval: 60, arg: `最高分：${BEST}` });

    const stored = await page.evaluate(k => localStorage.getItem(k), KEY);
    const pass = prerenderOk && live.ok && stored === String(BEST) && errs.length === 0;
    return {
      pass,
      expect: '刚打开时最高分显示占位横杠，不是 0；等本地纪录读完后才变成真实值，且存储没被改动',
      actual: { prerenderHead: head, prerenderOk, live: live.value, liveMs: live.ms, stored, errors: errs.slice(0, 3) },
    };
  } finally { await bctx.close(); }
});
