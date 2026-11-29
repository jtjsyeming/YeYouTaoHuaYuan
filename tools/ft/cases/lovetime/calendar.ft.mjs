// 爱情计时器日历年月天副行（原「B / D-03」组，C-87 迁入）：三行秒数相位 / 320px / 独立反算 / 跨年自愈
// 编号：FT-11 / FT-12 / FT-13 / FT-17 / FT-24
// 来源：2026-11-17 批 C 域迁移（C-84~C-91，《49》§3）。用例体逐字搬迁，只改两处：
//   group 由批次名改为所在域目录名（FT-66 要求）、BASE 常量改为 getBase()（--base 仍由根入口 setBase）。

import { ft, getBase } from '../../runner/index.mjs';
import { fresh, open, sleep } from '../../runner/browser.mjs';
import { addMonths, addYears, calendarElapsed, formatCalendar } from './lib-time.mjs';


// ═══════════════ B 组：D-03 日历年月天副行（新功能，重点） ═══════════════
ft('FT-11', 'lovetime', '自选/恢复按钮后三行秒数的瞬时一致性（相位对齐）', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  const MIN_PHI = 250;
  const secs = () => page.evaluate(() => [...document.querySelectorAll('div.timer')].map(t => {
    const m = /(\d+)\s*秒/.exec(t.textContent); return m ? +m[1] : null;
  }));

  // ① 取一次 φ ≥ MIN_PHI 的加载
  let phi = null;
  for (let i = 0; i < 6; i++) {
    await open(page, '/loveTime', 2200);
    const t = await page.evaluate(() => new Promise(resolve => {
      const el = document.querySelectorAll('div.timer')[0];
      const obs = new MutationObserver(() => { obs.disconnect(); resolve(Date.now()); });
      obs.observe(el, { childList: true, characterData: true, subtree: true });
      setTimeout(() => { obs.disconnect(); resolve(null); }, 5000);
    }));
    if (t !== null && t % 1000 >= MIN_PHI) { phi = t % 1000; break; }
  }
  if (phi === null) {
    await ctx.close();
    return { pass: false, expect: '三行秒数必须同时进入新秒', actual: { error: '6 次加载均未取到 φ ≥ 250ms 的相位' }, kind: 'pass' };
  }

  // ② 等到"下一个整秒边界 + 40ms"，点击，并在下一次 tick 之前轮询
  const nowMs = await page.evaluate(() => Date.now());
  const boundary = Math.floor(nowMs / 1000) * 1000 + 1000;
  await sleep(Math.max(0, boundary + 40 - nowMs));
  await page.evaluate(() => document.querySelectorAll('.love-reset-bar fluent-button')[0].click());

  const deadline = boundary + phi - 40;
  let last = null, bad = null;
  while (Date.now() < deadline) {
    last = await secs();
    if (new Set(last).size > 1) { bad = last; break; }
    await sleep(20);
  }
  await ctx.close();
  return {
    pass: bad === null,
    expect: '整秒边界后点击：三行秒数必须同时进入新秒（未修复时被点行为 k、另两行为 k-1）',
    actual: { phi, mismatch: bad, lastSeen: last, errors: errs.slice(0, 3) },
    kind: 'pass',
  };
});


ft('FT-12', 'lovetime', '320px 视口：三条副行不裁切、页面不横向溢出', async browser => {
  const { ctx, page, errs } = await fresh(browser, { width: 320, height: 568 });
  await open(page, '/loveTime', 1600);
  const m = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth,
    calendars: [...document.querySelectorAll('.timer-calendar')].map(e => ({
      text: e.textContent.trim(), sh: e.scrollHeight, ch: e.clientHeight, sw: e.scrollWidth, cw: e.clientWidth })),
    mainRows: [...document.querySelectorAll('.timer')].map(e => ({ sh: e.scrollHeight, ch: e.clientHeight })),
  }));
  await ctx.close();
  const overflow = m.scrollW > m.clientW;
  const clipped = m.calendars.some(c => c.sh > c.ch + 1 || c.sw > c.cw + 1) || m.mainRows.some(r => r.sh > r.ch + 1);
  return {
    pass: !overflow && !clipped && m.calendars.length === 3,
    expect: '320px（比既有 LT-30 的 375px 更窄）下三行副行完整、无横向滚动条',
    actual: { ...m, overflow, clipped, errors: errs.slice(0, 3) },
  };
});


ft('FT-13', 'lovetime', '独立实现反算三行副行文案（不写死期望值）', async browser => {
  const { ctx, page } = await fresh(browser);
  await open(page, '/loveTime', 1500);
  const texts = await page.evaluate(() => [...document.querySelectorAll('.timer-calendar')].map(e => e.textContent.trim()));
  const now = new Date();
  const anchors = [new Date(2018, 3, 22), new Date(2022, 1, 25), new Date(2023, 7, 8)];
  const expected = anchors.map(a => formatCalendar(calendarElapsed(a, now)));
  // 页面在两次取时之间可能跨秒/跨天，故允许「今天」的边界差 1 天
  const rows = texts.map((t, i) => ({ line: i, actual: t, independentlyComputed: expected[i], equal: t === expected[i] }));
  await ctx.close();
  return {
    pass: rows.every(r => r.equal),
    expect: '副行文案应与 Node 侧独立实现的日历逐级扣减结果逐字一致',
    actual: { serverDate: now.toISOString(), rows },
  };
});


ft('FT-17', 'lovetime', '既有 D-03 用例期望算法的时刻依赖（Math.round vs TimeSpan.Days）', async browser => {
  const { ctx, page } = await fresh(browser);
  await open(page, '/loveTime', 1500);
  const texts = await page.evaluate(() => [...document.querySelectorAll('.timer-calendar')].map(e => e.textContent.trim()));
  const now = new Date();
  const anchors = [new Date(2018, 3, 22), new Date(2022, 1, 25), new Date(2023, 7, 8)];
  // 复刻 P-001 修复【前】的 round 口径（d03_calendar.spec.mjs 已改 floor，此处故意保留旧口径做历史对照）
  const roundText = a => {
    const r = calendarElapsed(a, now);
    const d = Math.round((now.getTime() - addMonths(addYears(a, r[0]), r[1]).getTime()) / 86400000);
    return formatCalendar([r[0], r[1], d]);
  };
  const rows = texts.map((t, i) => ({
    line: i, page: t,
    floorBased: formatCalendar(calendarElapsed(anchors[i], now)),
    roundBased: roundText(anchors[i]),
  }));
  await ctx.close();
  return {
    pass: true, kind: 'info',
    expect: '仅登记事实：既有 spec 的 round 口径是否与页面一致，以及当前本地时刻',
    actual: { localHour: now.getHours(), rows,
      roundMismatchCount: rows.filter(r => r.roundBased !== r.page).length,
      floorMismatchCount: rows.filter(r => r.floorBased !== r.page).length },
  };
});


ft('FT-24', 'lovetime', '年份下拉当前年完整性与预渲染首帧（P-014 跨年自愈的运行时可验证部分）', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  // FluentUI 渲染的是 <fluent-select>/<fluent-option>，不是原生 <select>/<option>
  const html = await (await fetch(getBase() + '/loveTime')).text();
  const preOptions = (html.match(/<fluent-option\b/g) || []).length;
  await open(page, '/loveTime', 1300);
  const sels = await page.evaluate(() => [...document.querySelectorAll('fluent-select')]
    .map(s => [...s.querySelectorAll('fluent-option')].map(o => o.textContent.trim()))
    .filter(a => a.length > 20 && /^\d{4}$/.test(a[0])));
  await ctx.close();
  const year = new Date().getFullYear();
  const want = year - 1950 + 1;
  // 页面只有一组日期选择器：年(77) / 月(12) / 日(31)，故年份下拉恒为 1 个
  const ok = sels.length === 1 && sels.every(a => a.length === want && a[0] === '1950' && a[a.length - 1] === String(year));
  return {
    pass: ok && preOptions >= want,
    expect: `年份下拉含 1950~${year} 共 ${want} 项，且预渲染首帧就带 fluent-option（不是空 select 闪一下）`,
    actual: { year, want, prerenderOptionCount: preOptions,
      runtimeYearSelects: sels.map(a => ({ count: a.length, first: a[0], last: a[a.length - 1] })),
      errors: errs.slice(0, 3),
      note: '跨年自愈需改服务端时钟，Node 侧无法伪造；仅静态复核 EnsureYearsFresh 的触发条件' },
  };
});
