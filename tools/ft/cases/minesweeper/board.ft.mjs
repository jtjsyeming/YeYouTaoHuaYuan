// H-013 / C-59（D-26）：首点安全必然洪泛；恢复局按存档还原，不把未翻格当零格。
import { ft } from '../../runner/index.mjs';
import { fresh, open, waitStable } from '../../runner/browser.mjs';

ft('FT-68', 'minesweeper', '首点_首次翻开_安全且必然洪泛', async (browser, ctx) => {
  const { ctx: bctx, page, errs } = await fresh(browser);
  try {
    await open(page, ctx.base + '/minesweeper', 900);
    const before = await page.evaluate(() => document.querySelectorAll('.ms-cell.ms-revealed').length);
    await page.locator('.ms-cell').first().click();
    const flooded = await waitStable(page, () =>
      document.querySelectorAll('.ms-cell.ms-revealed').length >= 3 ? true : null,
    { timeout: 8000, interval: 80 });
    const after = await page.evaluate(() => ({
      revealed: document.querySelectorAll('.ms-cell.ms-revealed').length,
      firstClass: document.querySelector('.ms-cell')?.className ?? null,
      ps: [...document.querySelectorAll('p')].map(x => x.textContent.trim()).slice(0, 8),
      rawSession: sessionStorage.getItem('jtjsym.ms.session'),
    }));
    let snap = null;
    let parseOk = false;
    try { snap = JSON.parse(after.rawSession); parseOk = true; } catch { /* 档不存在，判红 */ }
    const pass = before === 0 && flooded.ok && after.revealed >= 3
      && !/ms-n[1-8]/.test(after.firstClass || '')
      && parseOk && snap.minesPlaced === true && Array.isArray(snap.cells)
      && !after.ps.some(t => /踩雷|失败|游戏结束/.test(t))
      && errs.length === 0;
    return {
      pass,
      expect: '首次点开的那一格相邻雷数恒为 0、必然触发洪泛翻开多格，且立刻写出可解析的对局快照',
      actual: {
        before, floodedMs: flooded.ms, revealed: after.revealed, firstClass: after.firstClass,
        ps: after.ps, parseOk, snapShape: snap ? {
          v: snap.v, rows: snap.rows, cols: snap.cols, mineCount: snap.mineCount,
          difficulty: snap.difficulty, minesPlaced: snap.minesPlaced, cellCount: snap.cells?.length,
        } : null,
        errors: errs.slice(0, 3),
      },
    };
  } finally { await bctx.close(); }
});

ft('FT-69', 'minesweeper', '恢复对局_刷新后_从暂停态续走且盘面一致', async (browser, ctx) => {
  const { ctx: bctx, page, errs } = await fresh(browser);
  try {
    await open(page, ctx.base + '/minesweeper', 900);
    await page.locator('.ms-cell').first().click();
    const saved = await waitStable(page, () => {
      const s = sessionStorage.getItem('jtjsym.ms.session');
      try { return s && JSON.parse(s).minesPlaced === true ? s : null; } catch { return null; }
    }, { timeout: 8000, interval: 80 });
    const before = await page.evaluate(() => ({
      revealed: document.querySelectorAll('.ms-cell.ms-revealed').length,
      elapsedText: [...document.querySelectorAll('p')].map(x => x.textContent.trim()).find(t => t.startsWith('用时')) ?? null,
    }));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.Blazor, null, { timeout: 15000 }).catch(() => {});
    const resumed = await waitStable(page, () => {
      const t = document.querySelector('.ms-resume-tip');
      return t?.textContent.trim() ? t.textContent.trim() : null;
    }, { timeout: 8000, interval: 80 });
    const after = await page.evaluate(() => ({
      revealed: document.querySelectorAll('.ms-cell.ms-revealed').length,
      ps: [...document.querySelectorAll('p')].map(x => x.textContent.trim()).slice(0, 8),
      sessionStill: !!sessionStorage.getItem('jtjsym.ms.session'),
    }));
    let parsed = null;
    try { parsed = JSON.parse(saved.value); } catch { /* 判红 */ }
    const pass = saved.ok && !!parsed && resumed.ok && /计时已暂停/.test(resumed.value || '')
      && after.revealed === before.revealed && after.sessionStill && errs.length === 0;
    return {
      pass,
      expect: '刷新后从会话档恢复：显示「已恢复上一局（计时已暂停）」、已翻格数与存档一致、档仍在',
      actual: {
        savedOk: saved.ok, savedMs: saved.ms, savedElapsedSec: parsed?.elapsedSec ?? null,
        before, resumedMs: resumed.ms, resumeTip: resumed.value, after,
        errors: errs.slice(0, 3),
      },
    };
  } finally { await bctx.close(); }
});
