// H-013 / H-014 新页面接入全站；C-57 删除 MineSweeper WinForms 旁支后的静态清理。
import fs from 'node:fs';
import path from 'node:path';
import { ft } from '../../runner/index.mjs';
import { fresh, waitStable } from '../../runner/browser.mjs';
import { ROOT, readSrc, gitOut } from '../../runner/static.mjs';

const ROUTES = ['/', '/counter', '/loveTime', '/game_2048', '/tetris', '/minesweeper', '/lianliankan'];

ft('FT-76', 'navigation', '新增两页_导航与首页卡片_链接齐全且各页可达', async (browser, ctx) => {
  const nav = readSrc('jtjsym/jtjsym/Shared/NavMenu.razor');
  const home = readSrc('jtjsym/jtjsym/Pages/Index.razor');
  // 连连看的入口自 H-018（C-95）起指向关卡日历 /llkcalendar；盘面页 /lianliankan 由日历上的日期格进入。
  const staticOk = ['minesweeper', 'llkcalendar'].every(k => nav.includes(k) && home.includes(k));
  const wide = await fresh(browser);
  const narrow = await fresh(browser, { width: 320, height: 568 });
  try {
    const rows = [];
    for (const r of ROUTES) {
      await wide.page.goto(ctx.base + r, { waitUntil: 'domcontentloaded', timeout: 20000 });
      const w = await waitStable(wide.page, () => {
        const h = document.querySelector('h1');
        return h?.textContent.trim() ? h.textContent.trim() : null;
      }, { timeout: 8000, interval: 80 });
      rows.push({ route: r, h1: w.value, ok: w.ok, ms: w.ms });
    }
    const narrowRows = [];
    for (const r of ['/minesweeper', '/lianliankan', '/tetris']) {
      await narrow.page.goto(ctx.base + r, { waitUntil: 'domcontentloaded', timeout: 20000 });
      const w = await waitStable(narrow.page, () => {
        const h = document.querySelector('h1');
        const d = document.documentElement;
        return h?.textContent.trim() && d.scrollWidth <= d.clientWidth
          ? { sw: d.scrollWidth, cw: d.clientWidth } : null;
      }, { timeout: 8000, interval: 80 });
      narrowRows.push({ route: r, ...(w.value || {}), ok: w.ok });
    }
    const pass = staticOk && rows.length === 7 && rows.every(x => x.ok)
      && narrowRows.every(x => x.ok)
      && wide.errs.length === 0 && narrow.errs.length === 0;
    return {
      pass,
      expect: '7 条路由都有主标题可打开、导航与首页卡片都含两个新游戏，320×568 下三个新页零横向溢出',
      actual: { staticOk, rows, narrowRows,
        errors: [...wide.errs, ...narrow.errs].slice(0, 4) },
    };
  } finally { await wide.ctx.close(); await narrow.ctx.close(); }
});

ft('FT-77', 'navigation', 'WinForms旁支_删除后_仓库无残留硬引用', async (browser, ctx) => {
  const legacyDir = fs.existsSync(path.join(ROOT, 'MineSweeper'));
  const sln = readSrc('jtjsym/jtjsym.sln');
  const tracked = gitOut('ls-files').split('\n').filter(f => /MineSweeper/i.test(f));
  const winforms = tracked.filter(f => /^MineSweeper\//i.test(f));
  const webPage = readSrc('jtjsym/jtjsym/Pages/MyPage/MineSweeper.razor');
  const pass = !legacyDir && winforms.length === 0 && !/MineSweeper\.csproj/i.test(sln)
    && tracked.length > 0 && /扫雷/.test(webPage);
  return {
    pass,
    expect: 'WinForms 旁支目录、解决方案引用与版本库里的旁支文件全部清掉，站内扫雷页仍在',
    actual: { legacyDir, slnHasWinForms: /MineSweeper\.csproj/i.test(sln),
      trackedMineSweeper: tracked, winformsLeft: winforms, webPageHasTitle: /扫雷/.test(webPage) },
  };
});
