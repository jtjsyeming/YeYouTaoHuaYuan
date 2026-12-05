// 内容闸与恢复失败路径（原「R / E 组」，C-85 迁入）：伪分上界 / 拒档不留残 / 恢复异常 / 键盘路径 / 切页守卫
// 编号：FT-18 / FT-19 / FT-20 / FT-21 / FT-22 / FT-23 / FT-27 / FT-28 / FT-29
// 来源：2026-11-17 批 C 域迁移（C-84~C-91，《49》§3）。用例体逐字搬迁，只改两处：
//   group 由批次名改为所在域目录名（FT-66 要求）、BASE 常量改为 getBase()（--base 仍由根入口 setBase）。

import { ft } from '../../runner/index.mjs';
import { fresh, open, sleep } from '../../runner/browser.mjs';
import { BEST, archOf, bestOf, boardOf, capOf, clickDir, firstEffectiveDir, grid, nonEmpty, readState, readStore, scoreOf, seedAndReload, sigOf } from './lib2048.mjs';


ft('FT-18', 'game2048', '内容闸残余面：可证上界以内的伪高分仍被接受并污染永久最高分', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  const cells = Array(16).fill(0);
  cells[0] = 2048; cells[5] = 1024; cells[10] = 512;
  const cap = capOf(cells);
  // 标准 2048 每次合并得分 = 合并结果，恒为 4 的倍数、spawn 不计分 ⇒ 总分必为 4 的倍数。
  // cap-2 既在闸的上界内，又明确不可能由任何真实对局达到（cap-8 反而可能对应两个 spawn 4，不能用作伪分）。
  const fake = cap - 2;
  await open(page, '/game_2048', 900);
  await page.evaluate(b => localStorage.removeItem(b), BEST);
  await seedAndReload(page, grid(cells, fake));
  const restored = await readState(page), st1 = await readStore(page);
  const dir = firstEffectiveDir(boardOf(restored));
  if (dir) await clickDir(page, dir, 500);
  const st2 = await readStore(page);
  await page.evaluate(() => sessionStorage.clear());   // 关掉"会话"，模拟明天再来
  await open(page, '/game_2048', 900);
  const freshBest = bestOf(await readState(page));
  await ctx.close();
  const accepted = scoreOf(restored) === fake;
  const polluted = freshBest >= fake;
  return {
    // 期望：伪分被拒，或至少不得抬升 localStorage 的永久纪录
    pass: !accepted || !polluted,
    expect: '内容闸应拒绝 cap 以内、但非 4 倍数（标准 2048 不可能达到）的伪分；即便接受，也不得写进 localStorage 最高分',
    actual: { cap, fake, fakeIsMultipleOf4: fake % 4 === 0, accepted, restoredScore: restored.score,
      archiveAfterRestore: archOf(st1),
      direction: dir, bestAfterOneMove: st2.best, bestInFreshSession: freshBest, polluted,
      errors: errs.slice(0, 3) },
  };
});


ft('FT-19', 'game2048', '正向：真实对局产生的存档不被内容闸误杀', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  await open(page, '/game_2048', 1300);
  const steps = [];
  for (let i = 0; i < 12; i++) {
    const s = await readState(page);
    if (s.over) break;
    const d = firstEffectiveDir(boardOf(s));
    if (!d) break;
    await clickDir(page, d, 300);
    steps.push(d);
  }
  const live = await readState(page), liveStore = await readStore(page);
  const arch = archOf(liveStore);
  const { ctx: c2, page: p2, errs: e2 } = await fresh(browser);
  await seedAndReload(p2, arch);
  const back = await readState(p2);
  await c2.close();
  await ctx.close();
  return {
    pass: !!arch && scoreOf(back) === scoreOf(live) && sigOf(back) === sigOf(live),
    expect: '真实对局存档（分数 ≤ 盘面可证上界）必须能原样恢复，分数与 16 格签名逐项一致',
    actual: { steps: steps.length, liveScore: live.score, liveSig: sigOf(live),
      archiveScore: arch?.score ?? null, archiveCap: arch ? capOf(arch.cells) : null,
      restoredScore: back.score, restoredSig: sigOf(back),
      errors: [...errs, ...e2].slice(0, 3) },
  };
});


ft('FT-20', 'game2048', '恢复失败路径：getItem 抛异常后不能把页面永久卡在「正在恢复对局」', async browser => {
  const { ctx, page, errs } = await fresh(browser, { width: 1400, height: 1000 }, () => {
    const orig = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k) {
      if (k === 'jtjsym.g2048.session') throw new Error('FT-20 injected getItem failure');
      return orig.call(this, k);
    };
  });
  await open(page, '/game_2048', 1800);
  const ui = await page.evaluate(() => ({
    loading: !!document.querySelector('.game-container.session-loading'),
    tip: !!document.querySelector('.session-tip'),
    disabled: [...document.querySelectorAll('.controls fluent-button')].map(b => b.disabled),
    replayDisabled: document.querySelector('.replay-btn')?.disabled ?? null,
    // #blazor-error-ui 是模板常驻元素（默认 display:none），不能按"存在"判出错，必须看可见性
    errorUi: (() => { const e = document.querySelector('#blazor-error-ui');
      return !!e && getComputedStyle(e).display !== 'none'; })(),
  }));
  const before = await readState(page);
  const dir = firstEffectiveDir(boardOf(before));
  if (dir) await clickDir(page, dir, 500);
  const after = await readState(page);
  await ctx.close();
  return {
    pass: !ui.loading && !ui.tip && ui.disabled.every(d => !d) && ui.replayDisabled !== true
      && !ui.errorUi && !!dir && sigOf(after) !== sigOf(before),
    expect: 'finally 必须在恢复的任何失败路径解除 isRestoring：无加载态、按钮全可用、仍可正常走子、circuit 不断',
    actual: { ui, direction: dir, boardChanged: sigOf(after) !== sigOf(before), errors: errs.slice(0, 3) },
  };
});


ft('FT-21', 'game2048', '恢复窗口内程序化点击方向按钮：不得造成画面与存档分裂', async browser => {
  const { ctx, page, errs } = await fresh(browser, { width: 1400, height: 1000 }, () => {
    window.__ft21 = { clicked: 0 };
    const start = () => {
      const mo = new MutationObserver(() => {
        if (window.__ft21.clicked >= 3) return;
        const b = document.querySelector('.controls fluent-button.dir-btn');
        if (b) { window.__ft21.clicked++; b.click(); }
      });
      mo.observe(document.documentElement, { childList: true, subtree: true });
    };
    if (document.documentElement) start();
    else document.addEventListener('DOMContentLoaded', start, { once: true });
  });
  const cells = Array(16).fill(0);
  [0, 3, 6, 9].forEach((i, k) => { cells[i] = 2 << k; });
  await seedAndReload(page, grid(cells, 20));
  const probe = await page.evaluate(() => window.__ft21);
  const s = await readState(page), st = await readStore(page), arch = archOf(st);
  const consistent = !!arch && arch.cells.join(',') === sigOf(s) && String(arch.score) === String(scoreOf(s));
  await ctx.close();
  return {
    pass: consistent,
    expect: 'isRestoring 守卫必须覆盖方向入口：窗口内的点击被忽略，恢复结束后画面与存档逐格一致',
    actual: { clicksInjected: probe?.clicked ?? 0, score: s.score, sig: sigOf(s),
      archiveScore: arch?.score ?? null, archiveSig: arch?.cells?.join(',') ?? null,
      consistent, errors: errs.slice(0, 3) },
  };
});


ft('FT-22', 'game2048', '键盘路径的「渲染即已落盘」不变式（OnKeyDown 改 async lambda 后）', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  await open(page, '/game_2048', 1500);
  // P-039：把"固定等 1500ms"换成键盘就绪信号。慢机 / CI 上 register 晚到会让真实按键落空，
  // 表现成 channel=dispatchEvent / snapshots=0 的假 FAIL（本轮全量实测 8 PASS / 1 FAIL 即此）。
  const kbdReady = await page
    .waitForFunction(() => window.__jtjsymKbdReady === true, null, { timeout: 15000 })
    .then(() => true)
    .catch(() => false);
  const before = await readState(page);
  await page.evaluate(() => {
    window.__ft22 = [];
    const snap = () => {
      const raw = sessionStorage.getItem('jtjsym.g2048.session');
      const tiles = [...document.querySelectorAll('.game-container .tile')].map(t => t.textContent.trim());
      window.__ft22.push({ raw, tiles: tiles.map(t => parseInt(t, 10) || 0).join(',') });
    };
    const mo = new MutationObserver(snap);
    mo.observe(document.querySelector('.game-container'),
      { childList: true, subtree: true, characterData: true, attributes: true });
  });
  // 先试真实键盘；**同一方向不生效就换方向**，四方向都不动才退回程序化事件。
  // 换方向的理由：开局两块是随机的，若两块恰好贴右墙，ArrowRight 就是合法但无效的一步
  // （盘面不变 ⇒ moved=false ⇒ 假 FAIL），这与"落盘不变式"无关。实测 6 例抽样 1 次即踩到。
  let s1 = await readState(page);
  let channel = 'keyboard.press';
  let triedDir = null;
  for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']) {
    await page.keyboard.press(key);
    await sleep(450);
    s1 = await readState(page);
    triedDir = key;
    if (sigOf(s1) !== sigOf(before)) break;
  }
  if (sigOf(s1) === sigOf(before)) {
    // 兜底：真键盘通道整体失效（监听没装上）时才走这里，并如实记为 dispatchEvent
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
    await sleep(450);
    s1 = await readState(page);
    channel = 'dispatchEvent';
    triedDir = 'ArrowRight';
  }
  const snaps = await page.evaluate(() => window.__ft22);
  const moved = sigOf(s1) !== sigOf(before);
  const last = snaps[snaps.length - 1] || null;
  const lastArch = last?.raw ? archOf({ session: last.raw }) : null;
  const inSync = !!lastArch && lastArch.cells.join(',') === last.tiles && last.tiles === sigOf(s1);
  await ctx.close();
  return {
    pass: moved && inSync,
    expect: '键盘走子后，DOM 出现该步的同一帧 sessionStorage 必须已是同一盘面（await 落盘不得退回 fire-and-forget）',
    actual: { channel, triedDir, moved, snapshots: snaps.length, kbdReady, lastDomSig: last?.tiles ?? null,
      lastArchiveSig: lastArch?.cells?.join(',') ?? null, finalDomSig: sigOf(s1), inSync,
      errors: errs.slice(0, 3) },
  };
});


ft('FT-23', 'game2048', '快速切页 / 连续刷新下 circuit 与 disposed 守卫的稳定性', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  const trail = [];
  for (let i = 0; i < 6; i++) {
    await page.goto(i % 2 ? '/game_2048' : '/counter', { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(e => trail.push('goto:' + e.message.slice(0, 60)));
    await sleep(120);
  }
  await page.goto('/game_2048', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.Blazor, null, { timeout: 15000 }).catch(() => {});
  await sleep(1200);
  const s = await readState(page);
  const ui = await page.evaluate(() => ({
    reconnect: (() => { const e = document.querySelector('#blazor-error-ui');
      return !!e && getComputedStyle(e).display !== 'none'; })(),
    loading: !!document.querySelector('.game-container.session-loading'),
    tiles: document.querySelectorAll('.game-container .tile').length,
  }));
  await ctx.close();
  return {
    pass: !ui.reconnect && !ui.loading && ui.tiles === 16 && errs.length === 0,
    expect: '快速切页不得触发未处理异常 / 重连横幅 / 永久加载态，最终页面仍可渲染 16 格',
    actual: { trail, ui, score: s.score, errors: errs.slice(0, 5) },
    kind: 'observe',
    // P-162：观察项必须带原因码 —— 它量的是"快速切页时调度顺序"，机器慢一点就可能换一种时序，
    // 升级成闸就是用随机的红换"看起来很严"。留 observe + 理由，让报告能说清为什么没判。
    reason: 'scheduler-jitter',
  };
});


ft('FT-27', 'game2048', '内容闸拒档后应清除坏档：二次进入不得残留或重复拒绝', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  const cells = Array(16).fill(0); cells[0] = -2;
  await seedAndReload(page, grid(cells, -5));
  const s1 = await readState(page), st1 = await readStore(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.Blazor, null, { timeout: 15000 }).catch(() => {});
  await sleep(1000);
  const s2 = await readState(page), st2 = await readStore(page);
  await ctx.close();
  return {
    pass: st1.session === null && st2.session === null && scoreOf(s1) === 0 && scoreOf(s2) === 0,
    expect: '被拒的坏档应从 sessionStorage 移除，二次进入仍是干净新局，不留残留',
    actual: { firstPass: { score: s1.score, blocks: nonEmpty(s1), session: st1.session },
      secondPass: { score: s2.score, blocks: nonEmpty(s2), session: st2.session },
      errors: errs.slice(0, 3) },
  };
});


ft('FT-28', 'game2048', '恢复窗口内注入键盘方向事件：按键静默丢弃且画面存档一致', async browser => {
  const { ctx, page, errs } = await fresh(browser, { width: 1400, height: 1000 }, () => {
    window.__ft28 = { sent: 0 };
    const fire = () => {
      for (let i = 0; i < 3; i++) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
        window.__ft28.sent++;
      }
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fire, { once: true });
    else fire();
  });
  const cells = Array(16).fill(0);
  [0, 3, 6, 9].forEach((i, k) => { cells[i] = 2 << k; });
  await seedAndReload(page, grid(cells, 20));
  const probe = await page.evaluate(() => window.__ft28);
  const s = await readState(page), st = await readStore(page), arch = archOf(st);
  const consistent = !!arch && arch.cells.join(',') === sigOf(s) && String(arch.score) === String(scoreOf(s));
  await ctx.close();
  return {
    pass: consistent,
    expect: '恢复窗口内的键盘输入不得改写对局；窗口结束前按键会被静默丢弃（可用性现象单列登记）',
    actual: { keysInjected: probe?.sent ?? 0, score: s.score, sig: sigOf(s),
      archiveScore: arch?.score ?? null, consistent,
      note: '键盘监听注册在 OnAfterRenderAsync 的恢复分支之后，故窗口内按键无人接收',
      errors: errs.slice(0, 3) },
    kind: 'observe',
    // P-162：观察项带原因码。它靠"注入按键的时机正落在恢复窗口内"才成立，
    // 而窗口长度取决于机器（存档恢复耗时），换台机器可能注入晚了 —— 是时序观测，不是判据。
    reason: 'ms-window',
  };
});


ft('FT-29', 'game2048', '内容闸值域上界：131072 接受 / 262144 拒绝 / 非 2 幂拒绝', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  const rows = [];
  for (const [name, v, want] of [['2^17 边界', 131072, true], ['2^18 越界', 262144, false], ['非 2 幂 6', 6, false]]) {
    const cells = Array(16).fill(0); cells[0] = v;
    await seedAndReload(page, grid(cells, 0));
    const s = await readState(page);
    const first = parseInt(s.tiles[0], 10) || 0;
    rows.push({ name, value: v, expectedAccept: want, firstTile: first, accepted: first === v, score: s.score });
  }
  await ctx.close();
  return {
    pass: rows.every(r => r.accepted === r.expectedAccept),
    expect: 'MaxTileValue = 1<<17：等于上界的最大块应可恢复，超过上界与非 2 幂应退化为新局',
    actual: { rows, errors: errs.slice(0, 3) },
  };
});
