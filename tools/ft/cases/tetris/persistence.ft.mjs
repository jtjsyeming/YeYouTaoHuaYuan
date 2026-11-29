// C-52 / C-54（D-23 / D-25）最高分持久化与坏值容错；C-53（D-24）会话档坏档整档丢弃。
import { ft } from '../../runner/index.mjs';
import { fresh, openWithStorage, waitStable } from '../../runner/browser.mjs';

const bestText = page => page.evaluate(() => [...document.querySelectorAll('.best-score')]
  .map(x => x.textContent.replace(/\s+/g, ' ').trim()));

ft('FT-74', 'tetris', '最高分_预置500后_显示500且坏值退化为0', async (browser, ctx) => {
  const { ctx: bctx, page, errs } = await fresh(browser);
  try {
    await openWithStorage(page, ctx.base, '/tetris', { 'jtjsym.tetris.best': '500' }, 900);
    const good = await bestText(page);
    await page.evaluate(() => localStorage.setItem('jtjsym.tetris.best', 'abc'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.Blazor, null, { timeout: 15000 }).catch(() => {});
    // 「—」是首屏占位（isBestLoaded 之前的骨架态），10ms 就命中属无效锚点、会假绿。
    // 严格等最终读数 0：坏值读失败应与无纪录一样退化成 0。
    const placeholder = await bestText(page);
    const bad = await waitStable(page, () => {
      const t = [...document.querySelectorAll('.best-score')]
        .map(x => x.textContent.replace(/\s+/g, ' ').trim());
      return t.length === 1 && /^最高分:\s*0$/.test(t[0]) ? t[0] : null;
    }, { timeout: 8000, interval: 80 });
    const rows = await page.evaluate(() => [...document.querySelectorAll('.info-row')]
      .map(x => x.textContent.replace(/\s+/g, ' ').trim()).slice(0, 5));
    const pass = good.length === 1 && /500/.test(good[0]) && bad.ok && errs.length === 0;
    return {
      pass,
      expect: '预置的最高分能读出来并跨刷新保留；存了非数字坏值时退化为 0，不把坏字串或首屏占位留给玩家',
      actual: { good, placeholder, bad: bad.value, badMs: bad.ms, badOk: bad.ok,
        infoRows: rows, errors: errs.slice(0, 3),
        note: 'placeholder 只登记：用于区分「骨架态 —」与「读完后的退化值 0」' },
    };
  } finally { await bctx.close(); }
});

ft('FT-75', 'tetris', '对局会话_坏档_整档丢弃并开新局', async (browser, ctx) => {
  const { ctx: bctx, page, errs } = await fresh(browser);
  try {
    await openWithStorage(page, ctx.base, '/tetris', {
      'session:jtjsym.tetris.session': '{"v":1,"garbage":true}',
    }, 900);
    const after = await page.evaluate(() => ({
      cells: document.querySelectorAll('.grid-cell').length,
      rows: [...document.querySelectorAll('.info-row')]
        .map(x => x.textContent.replace(/\s+/g, ' ').trim()).slice(0, 5),
      sessionGone: sessionStorage.getItem('jtjsym.tetris.session') === null,
      resumeTip: document.querySelector('.session-tip')?.textContent.trim() ?? null,
    }));
    const pass = after.cells === 200 && after.rows.some(r => /^分数:\s*0$/.test(r))
      && !after.resumeTip && errs.length === 0;
    return {
      pass,
      expect: '结构不合法的会话档被整档丢弃，页面开一局新的（200 格、分数 0、没有恢复提示）',
      actual: { ...after, note: 'sessionGone 只登记不判：清档时机属实现选择，不作为产品缺陷判据', errors: errs.slice(0, 3) },
    };
  } finally { await bctx.close(); }
});
