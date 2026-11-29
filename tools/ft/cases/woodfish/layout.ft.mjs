// C-50 专项：文案由「次数: 0」变长为「本次功德：0」后的布局与预渲染复核
import { ft } from '../../runner/index.mjs';
import { fresh, open, pageMetrics } from '../../runner/browser.mjs';
import { VIEWPORTS } from '../../fixtures/viewports.mjs';

ft('FT-65', 'woodfish', '文案变长后_窄屏_不撑破布局', async (browser, ctx) => {
  const html = await (await fetch(ctx.base + '/counter')).text();
  // 预渲染只作证据：Razor 可能在文本与表达式之间插入标记，不拿它当硬判据（FT-48 教训）
  const prerenderHits = (html.match(/本次功德：/g) || []).length;
  const rows = [];
  for (const vp of VIEWPORTS) {
    const { ctx: bctx, page, errs } = await fresh(browser, { width: vp.width, height: vp.height });
    try {
      await open(page, ctx.base + '/counter', 700);
      const m = await pageMetrics(page);
      const btn = await page.evaluate(() => {
        const e = document.querySelector('fluent-button.muyu-btn');
        if (!e) return null;
        const r = e.getBoundingClientRect();
        const cy = r.top + r.height / 2;
        return { cy: +cy.toFixed(1), ratio: +(cy / innerHeight).toFixed(3) };
      });
      rows.push({
        vp: vp.name, status: m.status, scrollW: m.scrollW, clientW: m.clientW,
        noOverflow: m.scrollW <= m.clientW + 1, btn, errors: errs.length,
      });
    } finally { await bctx.close(); }
  }
  const pass = rows.every(r =>
    r.noOverflow && r.status === '本次功德：0' && r.btn &&
    r.btn.ratio > 0.2 && r.btn.ratio < 0.55 && r.errors === 0);
  return {
    pass,
    expect: '文案变长后三档视口都不横向溢出，状态行仍是「本次功德：0」，按钮仍落在视口约 1/3 处',
    actual: { prerenderHits, rows, note: '按钮比例沿用《29》§3.3 的 1/3 落点，取 0.2~0.55 宽松区间' },
  };
});
