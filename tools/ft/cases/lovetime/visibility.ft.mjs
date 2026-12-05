// 爱情计时器可见性（原「H / D-08」组，C-87 迁入）：初始即后台 / 后台→前台补刷
// 编号：FT-30 / FT-31
// 来源：2026-11-17 批 C 域迁移（C-84~C-91，《49》§3）。用例体逐字搬迁，只改两处：
//   group 由批次名改为所在域目录名（FT-66 要求）、BASE 常量改为 getBase()（--base 仍由根入口 setBase）。

import { ft } from '../../runner/index.mjs';
import { fresh, open, sleep } from '../../runner/browser.mjs';


// ═══════════════ D 组：23~27 号 H 系列修复后的独立探测（2026-11-07 第 2 轮） ═══════════════
// 原则：不复制修复文档 §4 的门禁，只打「修复本身引入的新边界」与「门禁没覆盖的路径」。

ft('FT-30', 'lovetime', 'D-08 边界：页面初始即在后台打开时 register 是否同步当前可见性', async browser => {
  const run = async (hidden) => {
    let frames = 0;
    const { ctx, page, errs } = await fresh(browser, { width: 1400, height: 1000 },
      hidden ? () => { Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true }); } : null);
    // ⚠ 注册必须早于 open()：WebSocket 在建连那一刻就开，晚注册会漏掉建连期的帧。
    page.on('websocket', ws => ws.on('framereceived', () => { frames++; }));
    await open(page, '/loveTime', 1800);
    // ⚠ baseline 必须晚于 open()（P-041）：建连 + 首屏渲染本身就会推一堆帧，
    //   用 total 当判据的话 hidden 侧恒 > 0，用例必红；反过来若把复位写在 open() 之前，
    //   注册点又漏掉建连期 ⇒ 两件事必须分开：注册在前、baseline 在后。
    const baseline = frames;
    const rows = [];
    for (let i = 0; i < 4; i++) {
      rows.push(await page.evaluate(() => document.querySelector('div.timer')?.textContent.trim() ?? null));
      await sleep(1200);
    }
    const state = await page.evaluate(() => document.visibilityState);
    const delta = frames - baseline;
    await ctx.close();
    return { state, rows, changed: new Set(rows.filter(Boolean)).size > 1, baseline, delta, errors: errs.slice(0, 3) };
  };
  const hidden = await run(true), visible = await run(false);
  // 判据看**帧增量**，不看总帧数：增量为 0 才叫"真的没在推"。
  // （旧判据只看 rows 变没变：4 次采样 1.2s 一拍，组件若以更慢的节奏推一次就会漏判。）
  return {
    pass: hidden.delta === 0 && hidden.changed === false && visible.delta > 0 && visible.changed === true,
    expect: '初始即 hidden 的标签：采样窗内 SignalR 帧增量 = 0（真暂停）且文案不变；visible 对照组必须增量 > 0 且文案在变',
    actual: { hidden, visible,
      rootCause: 'lovetimer.js 的 register() 只在 visibilitychange 事件里通知 .NET，注册时不读 document.visibilityState；初始已在后台则无事件可派发，组件 isHidden 恒为 false' },
  };
});


ft('FT-31', 'lovetime', 'D-08 正向：后台→前台应先补刷一次再恢复秒刷（不等下一个 tick）', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  await open(page, '/loveTime', 1600);
  const line = () => page.evaluate(() => document.querySelector('div.timer')?.textContent.trim() ?? null);
  const setVis = state => page.evaluate(s => {
    if (s === null) {
      const d = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');
      Object.defineProperty(document, 'visibilityState', d);
    } else Object.defineProperty(document, 'visibilityState', { get: () => s, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
  const before = await line();
  await setVis('hidden');
  await sleep(3200);
  const during = await line();
  await setVis(null);
  await sleep(200);                 // 只够 interop 往返，远小于 1s tick —— 若没补刷这里仍是旧值
  const immediate = await line();
  await sleep(1300);
  const after = await line();
  const years = await page.evaluate(() => {
    const opts = [...document.querySelectorAll('fluent-option')].map(o => o.textContent.trim()).filter(t => /^\d{4}$/.test(t));
    return { count: opts.length, first: opts[0] ?? null, last: opts[opts.length - 1] ?? null };
  });
  await ctx.close();
  return {
    pass: during === before && immediate !== during && after !== immediate,
    expect: 'hidden 期间主行冻结；恢复后立刻（<1 tick）补刷到当前时间；随后秒刷继续',
    actual: { before, during, immediate, after, years, errors: errs.slice(0, 3) },
    kind: 'observe',
    // P-162：观察项带原因码。判"恢复后 <1 tick 内补刷"依赖 1 秒定时器的相位，
    // 跑在慢机器上可能刚好错过一个 tick —— 量的是时序，不升级成闸。
    reason: 'sub-tick',
  };
});
