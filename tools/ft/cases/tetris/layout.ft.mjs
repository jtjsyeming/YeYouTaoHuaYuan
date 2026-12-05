// 俄罗斯方块布局（原「R / H」组，C-88 迁入）：<h1> 后多视口 / 横屏四档
// 编号：FT-25 / FT-33
// 来源：2026-11-17 批 C 域迁移（C-84~C-91，《49》§3）。用例体逐字搬迁，只改两处：
//   group 由批次名改为所在域目录名（FT-66 要求）、BASE 常量改为 getBase()（--base 仍由根入口 setBase）。

import { ft } from '../../runner/index.mjs';
import { fresh, open } from '../../runner/browser.mjs';


ft('FT-25', 'tetris', 'Tetris 新增 <h1> 后多视口布局：标题 30px 配平与纵向零溢出（P-023）', async browser => {
  const rows = [];
  // 6 档：320/375 手机（L3 Grid）、768×1024 iPad 竖屏（P-023 的关键档，L2 上界 780→767 后走横排）、
  // 700×1000（L2 堆叠 + 高度预算）、768×500（矮窗横排）、1400×900 桌面
  for (const vp of [{ width: 320, height: 568 }, { width: 375, height: 667 },
                    { width: 768, height: 1024 }, { width: 700, height: 1000 },
                    { width: 768, height: 500 }, { width: 1400, height: 900 }]) {
    const { ctx, page, errs } = await fresh(browser, vp);
    await open(page, '/tetris', 900);
    const m = await page.evaluate(() => {
      const h1 = document.querySelector('h1.tetris-title');
      const cs = h1 ? getComputedStyle(h1) : null;
      const c = document.querySelector('.tetris-container');
      const cv = document.querySelector('canvas');
      const r = cv?.getBoundingClientRect();
      return {
        h1: !!h1,
        outerH: h1 ? h1.getBoundingClientRect().height + parseFloat(cs.marginBottom || 0) : null,
        lineHeight: cs?.lineHeight ?? null, marginBottom: cs?.marginBottom ?? null,
        minHeight: c ? getComputedStyle(c).minHeight : null,
        scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth,
        scrollH: document.documentElement.scrollHeight, innerH: window.innerHeight,
        canvasBottom: r ? Math.round(r.bottom) : null,
      };
    });
    rows.push({ vp: `${vp.width}×${vp.height}`, ...m, errors: errs.slice(0, 2) });
    await ctx.close();
  }
  // 纵向判据此前只是"单独登记"（H-006 历史项），P-023 把它升为硬门禁：
  // 改前 768×1024 是 1050/1024、700×1000 是 1050/1000、768×500 是 808/500，全部红。
  const bad = rows.filter(r => !r.h1 || r.scrollW > r.clientW || Math.abs((r.outerH ?? 0) - 30) > 1);
  const badV = rows.filter(r => r.scrollH > r.innerH);
  return {
    pass: bad.length === 0 && badV.length === 0,
    expect: '六档视口均有标题、无横向溢出、标题外高恰为 30px，且纵向零滚动（scrollH ≤ innerH）',
    actual: { rows, badWidths: bad.map(r => r.vp), verticalOverflow: badV.map(r => `${r.vp}: ${r.scrollH}/${r.innerH}`),
      note: '纵向零滚动靠 L2 上界 780→767 + 堆叠态高度预算 max(12px,(100dvh−450px)/20) 达成（P-023）' },
  };
});


ft('FT-33', 'tetris', 'H-006 横屏四档视口：棋盘/侧栏/操作区完整可见且无横向溢出', async browser => {
  const rows = [];
  for (const vp of [{ width: 844, height: 390 }, { width: 812, height: 375 },
                    { width: 740, height: 360 }, { width: 667, height: 375 }]) {
    const { ctx, page, errs } = await fresh(browser, vp);
    await open(page, '/tetris', 900);
    await page.waitForSelector('.game-canvas', { timeout: 8000 }).catch(() => {});
    const m = await page.evaluate(() => {
      const q = s => document.querySelector(s)?.getBoundingClientRect();
      // 棋盘是 div 网格（.game-canvas），不是 <canvas>；--cell-size 定义在 .tetris-container 上
      const cv = q('.game-canvas'), sp = q('.side-panel'), ct = q('.game-controls');
      const cell = document.querySelector('.grid-cell');
      return { vh: innerHeight, vw: innerWidth,
        canvasBottom: cv ? Math.round(cv.bottom) : null,
        panelBottom: sp ? Math.round(sp.bottom) : null,
        controlsBottom: ct ? Math.round(ct.bottom) : null,
        canvasWidth: cv ? Math.round(cv.width) : null,
        cellSize: cell ? getComputedStyle(cell).width : null,
        boardCells: document.querySelectorAll('.grid-cell').length,
        scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth,
        scrollH: document.documentElement.scrollHeight };
    });
    rows.push({ vp: `${vp.width}x${vp.height}`, ...m, errors: errs.slice(0, 2) });
    await ctx.close();
  }
  const hardBad = rows.filter(r => r.canvasBottom === null || r.panelBottom === null || r.canvasBottom > r.vh || r.panelBottom > r.vh);
  const softBad = rows.filter(r => r.controlsBottom !== null && r.controlsBottom > r.vh + 10);
  const widthBad = rows.filter(r => r.scrollW > r.clientW);
  return {
    pass: hardBad.length === 0 && softBad.length === 0 && widthBad.length === 0,
    expect: '四档横屏：棋盘与侧栏底部不超视口、操作区溢出 ≤10px、无横向溢出',
    actual: { rows, hardBad: hardBad.map(r => r.vp), softBad: softBad.map(r => r.vp),
      widthBad: widthBad.map(r => r.vp),
      note: '《23》v2.0 自述 844×390 下格子降到 ~12.4px、横向留白，属已接受的取舍；这里记录实测值' },
    kind: 'observe',
    // P-162：观察项带原因码。操作区允许 10px 溢出是**已接受的取舍**（横屏小屏的必然代价），
    // 不是待修缺陷；判红就等于要求产品做一件它明确决定不做的事。
    reason: 'accepted-tradeoff',
  };
});
