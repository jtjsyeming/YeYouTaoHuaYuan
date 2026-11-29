// 独立实现回放与抽离等价（原「H / 本轮」组，C-86 迁入）：分数矩阵 %4 / 骨架化副作用 / 键盘就绪信号
// 编号：FT-32 / FT-47 / FT-48 / FT-50
// 来源：2026-11-17 批 C 域迁移（C-84~C-91，《49》§3）。用例体逐字搬迁，只改两处：
//   group 由批次名改为所在域目录名（FT-66 要求）、BASE 常量改为 getBase()（--base 仍由根入口 setBase）。

import { ft, getBase } from '../../runner/index.mjs';
import { fresh, open, sleep } from '../../runner/browser.mjs';
import { readSrc } from '../../runner/static.mjs';
import { boardOf, clickDir, grid, readState, readStore, scoreOf, seedAndReload, sim } from './lib2048.mjs';


ft('FT-32', 'game2048', 'H-008 抽离等价性：独立 2048 实现回放多步走子的分数与盘面签名', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  const cells = Array(16).fill(0);
  [2, 4, 8, 16, 2, 4].forEach((v, i) => { cells[i] = v; });
  await seedAndReload(page, grid(cells, 0));
  let s = await readState(page), b = boardOf(s);
  const rows = [];
  for (const dir of ['left', 'down', 'right', 'up', 'left', 'down']) {
    const exp = sim(b, dir);
    if (JSON.stringify(exp.board) === JSON.stringify(b)) { rows.push({ dir, skipped: true }); continue; }
    await clickDir(page, dir, 380);
    const s1 = await readState(page), got = boardOf(s1);
    const diff = [];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++)
      if (got[r][c] !== exp.board[r][c]) diff.push({ r, c, expected: exp.board[r][c], actual: got[r][c] });
    const gainActual = scoreOf(s1) - scoreOf(s);
    const spawnOK = diff.length === 1 && exp.board[diff[0].r][diff[0].c] === 0 && [2, 4].includes(diff[0].actual);
    rows.push({ dir, gainExpected: exp.gain, gainActual, spawnOK, diff });
    b = got; s = s1;
  }
  const core = readSrc('jtjsym/jtjsym/Services/Game2048Core.cs');
  await ctx.close();
  const checked = rows.filter(r => !r.skipped);
  return {
    pass: checked.length >= 4 && checked.every(r => r.spawnOK && r.gainActual === r.gainExpected) && errs.length === 0,
    expect: '抽离到 Services/Game2048Core 后，每步的合并结果 = 独立实现 + 恰好 1 个 spawn，且得分增量严格相等',
    actual: { rows, checked: checked.length, errors: errs.slice(0, 3),
      note: 'Core.Merge 的补零用 line.Length（原组件用 GridSize=4）；当前所有调用都传 4 格故等价，若将来传入异长线，SetRow/SetColumn 会拿到异长数组' },
  };
});


ft('FT-47', 'game2048', 'P-019 存档分数矩阵：%4 拒伪分且合法分零误杀（独立注入回放）', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  const caps = [
    { name: 'cap内·等于上界', cells: [4, 4], score: 8, want: true },
    { name: 'cap内·4倍数', cells: [4, 4], score: 4, want: true },
    { name: 'cap内·零分', cells: [4, 4], score: 0, want: true },
    { name: 'cap内·非4倍数', cells: [4, 4], score: 6, want: false },
    { name: '超cap', cells: [4, 4], score: 9, want: false },
    { name: '远超高伪分', cells: [4, 4], score: 999999, want: false },
    { name: '负分·-4', cells: [4, 4], score: -4, want: false },
    { name: '非2幂块', cells: [3], score: 0, want: false },
    { name: '全零盘', cells: [], score: 0, want: false },
    { name: 'FT-18 老伪分', cells: [2048, 1024, 512], score: 33790, want: false },
    { name: '精确上界', cells: [2048, 1024, 512], score: 33792, want: true },
    { name: '超上界·仍4倍数', cells: [2048, 1024, 512], score: 33796, want: false },
    { name: '4倍数伪分残余', cells: [2048, 1024, 512], score: 33788, want: true },
  ];
  const rows = [];
  for (const c of caps) {
    const cells = Array.from({ length: 16 }, (_, i) => c.cells[i] ?? 0);
    await seedAndReload(page, grid(cells, c.score));
    const st = await readState(page);
    const store = await readStore(page);
    const shown = scoreOf(st);
    rows.push({ name: c.name, score: c.score, want: c.want,
      accepted: store.session !== null && shown === c.score, shown,
      session: store.session ? 'kept' : 'cleared' });
  }
  await ctx.close();
  const wrong = rows.filter(r => r.accepted !== r.want);
  return {
    pass: wrong.length === 0 && errs.length === 0,
    expect: '13 档独立注入：非 4 倍数 / 负分 / 非 2 幂 / 全零 / 超上界一律拒并清档；cap 内 4 倍数一律放行',
    actual: { rows, wrong: wrong.map(r => r.name), errors: errs.slice(0, 3),
      note: '不复用 d18 / G2048-41 的注入；33788 一档是《28》§9 已登记的"4 倍数伪分"残余，放行属预期而非漏检' },
  };
});


ft('FT-48', 'game2048', 'P-020 骨架化副作用：DOM 不摘、分数占位、最高分首帧与恢复后表现', async browser => {
  const html = await (await fetch(getBase() + '/game_2048')).text();
  const tileCount = (html.match(/class="tile [^"]*"/g) || []).length;
  const numericTiles = (html.match(/class="tile [^"]*"\s*>\s*[1-9]\d*/g) || []).length;
  // Razor 会把破折号 HTML 实体化：预渲染实际输出 `<p>分数：&#x2014;</p>`，
  // 只按字面量 `—` 匹配会假红（本用例首跑即踩到，属测试资产判据陷阱，不是产品缺陷）
  const scoreDash = /分数：(?:—|&#x2014;|&mdash;)/.test(html);
  const bestInHtml = (/最高分：\s*([^<\s]*)/.exec(html) || [])[1] ?? null;
  const { ctx, page, errs } = await fresh(browser, { width: 1400, height: 1000 },
    () => { try { localStorage.setItem('jtjsym.g2048.best', '999'); } catch { /* no storage */ } });
  await open(page, '/game_2048', 1300);
  const st = await readState(page);
  await ctx.close();
  const scoreNumeric = /^\d+$/.test((st.score || '').replace(/[^\d]/g, ''));
  return {
    pass: tileCount === 16 && numericTiles === 0 && scoreDash && scoreNumeric,
    expect: '预渲染 HTML 仍是 16 个 .tile（DOM 未摘）、零数字块、分数为「—」；交互实例恢复后分数为数字',
    actual: { prerender: { tileCount, numericTiles, scoreDash, bestInHtml },
      afterRestore: { score: st.score, best: st.best, scoreNumeric },
      bestJump: bestInHtml !== (st.best || '').replace(/[^\d]/g, ''),
      errors: errs.slice(0, 3),
      note: '最高分不在骨架化范围内：预渲染输出 0，恢复后由 localStorage 跳到真实值，是 P-020 的连带首屏跳变' },
  };
});


ft('FT-50', 'game2048', 'P-039 键盘就绪信号的置位与跨页重建时序', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  const read = () => page.evaluate(() => window.__jtjsymKbdReady ?? null);
  const steps = [];
  await open(page, '/game_2048', 1200);
  steps.push({ step: '2048 首载', ready: await read() });
  await page.goto(getBase() + '/counter', { waitUntil: 'domcontentloaded' });
  await sleep(900);
  steps.push({ step: '整页导航到 counter', ready: await read() });
  await open(page, '/tetris', 1100);
  steps.push({ step: 'tetris 首载', ready: await read() });
  await open(page, '/game_2048', 1100);
  steps.push({ step: '回到 2048', ready: await read() });
  await ctx.close();
  return {
    pass: steps[0].ready === true && steps[2].ready === true && steps[3].ready === true,
    expect: '2048 / Tetris / 返回 2048 三处 register 后信号均为 true；整页导航后信号应消失（JS 模块重建）',
    actual: { steps, errors: errs.slice(0, 3),
      note: 'counter 页无键盘组件，读到 null/undefined 属预期（不是 false —— removeListeners 只在同页 unregister 时置 false）' },
  };
});
