// 2048 恢复窗口与预渲染（原「D-17」组尾，C-84 迁入）：首帧竞态 / ServerPrerendered 闪烁 / 存储被禁降级
// 编号：FT-08 / FT-09 / FT-10
// 来源：2026-11-17 批 C 域迁移（C-84~C-91，《49》§3）。用例体逐字搬迁，只改两处：
//   group 由批次名改为所在域目录名（FT-66 要求）、BASE 常量改为 getBase()（--base 仍由根入口 setBase）。

import { ft, getBase } from '../../runner/index.mjs';
import { fresh, open, sleep } from '../../runner/browser.mjs';
import { KEY, clickDir, grid, nonEmpty, readState, readStore, scoreOf, seedAndReload } from './lib2048.mjs';


ft('FT-08', 'game2048', '恢复窗口竞态探测：首帧点「重玩」是否被旧档覆盖（含点击生效性自检）', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  const cells = Array(16).fill(0);
  cells[0] = 8; cells[5] = 16; cells[10] = 32; cells[15] = 64;
  // 注意：observe 的 target 必须是 document（addInitScript 执行时 documentElement 可能还不存在），
  // 否则 MutationObserver.observe 会抛 "parameter 1 is not of type 'Node'"，把测试脚本自身的异常
  // 误记成产品问题。同时记录分数轨迹，用来判断这次点击是否真的到达了服务端。
  await page.addInitScript(() => {
    window.__ftTrail = [];
    window.__ftClicked = false;
    const snap = () => {
      const p = [...document.querySelectorAll('p')].find(x => x.textContent.trim().startsWith('分数'));
      const v = p && p.textContent.trim();
      if (v && window.__ftTrail[window.__ftTrail.length - 1] !== v) window.__ftTrail.push(v);
    };
    new MutationObserver(snap).observe(document, { childList: true, subtree: true, characterData: true });
    const tick = () => {
      if (!window.__ftClicked && window.Blazor) {
        const b = document.querySelector('.replay-btn');
        if (b) { window.__ftClicked = true; b.click(); }
      }
      if (!window.__ftClicked) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const results = [];
  for (let i = 0; i < 5; i++) {
    await open(page, '/game_2048', 700);
    await page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [KEY, JSON.stringify(grid(cells, 40))]);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.Blazor, null, { timeout: 15000 }).catch(() => {});
    await sleep(1200);
    const s = await readState(page), st = await readStore(page);
    const probe = await page.evaluate(() => ({ clicked: window.__ftClicked, trail: window.__ftTrail }));
    const arch = st.session ? JSON.parse(st.session) : null;
    // 判据核心：存档与画面必须一致。点进来的瞬间重玩若被随后的恢复撤销，就会出现
    // "内存是旧残局、存档是新局"的分裂 —— 这正是 P-006 的可判别痕迹（分数轨迹看不出来：
    // 预渲染首帧本来就是"分数：0"，恢复成功也同样是 0→40）。
    const consistent = !!arch && arch.cells.join(',') === s.tiles.map(t => parseInt(t, 10) || 0).join(',')
      && String(arch.score) === String(scoreOf(s));
    results.push({ i, score: s.score, blocks: nonEmpty(s), values: [...new Set(s.tiles.filter(Boolean))],
      clicked: probe.clicked, scoreTrail: probe.trail,
      archiveScore: arch ? arch.score : null, consistent });
  }
  await ctx.close();
  return {
    // 《19》判据升级（原来是 kind:'info' + pass:true，永远只打印 INFO，不可能"转 PASS"）：
    // element.click() 绕得过 disabled / pointer-events，正好用来验证代码守卫（isRestoring）。
    // 守卫生效时：点击被忽略 → 恢复照常 → 画面=存档 → consistent；
    // 守卫失效时：RestartGame 先写新档、恢复再用旧值覆盖画面 → 两者分裂 → 必红（修复前实测 5/5）。
    pass: results.every(r => r.clicked && r.consistent),
    expect: '恢复窗口内点「重玩」不得造成"画面与存档分裂"：存档与会话存储必须逐格一致',
    actual: { results, clicksAttempted: results.filter(r => r.clicked).length,
      inconsistent: results.filter(r => !r.consistent).length, errors: errs.slice(0, 3),
      note: '守卫在 OnReplayClicked（用户入口）；RestartGame 仍被 OnInitialized 调用，故不能把守卫下沉' },
  };
});


ft('FT-09', 'game2048', 'ServerPrerendered 首屏闪烁：预渲染新局 → 恢复残局', async browser => {
  // 《19》判据改写：pass 从 !changed 换成"首帧是否带加载态"。
  // 理由：ServerPrerendered 下"不跳变"不可能达成（预渲染实例读不到 sessionStorage），
  //       加了半透明也不改变文本 → 旧判据恒 OBSV、永远不可能变好。能达成的只有"跳变前是加载态"。
  const { ctx, page, errs } = await fresh(browser, { width: 1400, height: 1000 }, () => {
    window.__preHasLoading = null;   // 每次导航（含 reload）都由 addInitScript 重置后重新记录
    const snap = () => {
      if (window.__preHasLoading === null) {
        window.__preHasLoading = !!document.querySelector('.game-container.session-loading');
      }
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', snap, { once: true });
    else snap();
  });
  const cells = Array(16).fill(0);
  [0, 3, 6, 9, 12, 15].forEach((i, k) => { cells[i] = 2 << k; });
  await seedAndReload(page, grid(cells, 88));
  const restored = await readState(page);
  // 服务端返回的预渲染 HTML 是确定性的证据
  const html = await (await fetch(getBase() + '/game_2048')).text();
  const preScore = /分数：\s*(\d+)/.exec(html)?.[1] ?? null;
  const preBest = /最高分：\s*(\d+)/.exec(html)?.[1] ?? null;
  const preTiles = (html.match(/class="tile [^"]*">\d+/g) || []).length;
  const preHtmlLoading = /class="[^"]*\bsession-loading\b/.test(html);
  await page.goto('/game_2048', { waitUntil: 'domcontentloaded' });
  const first = await readState(page);
  const preHasLoading = await page.evaluate(() => window.__preHasLoading);
  await page.waitForFunction(() => !!window.Blazor, null, { timeout: 15000 }).catch(() => {});
  await sleep(1100);
  const settled = await readState(page);
  await ctx.close();
  const changed = JSON.stringify(first.tiles) !== JSON.stringify(settled.tiles) || first.score !== settled.score;
  return {
    // P-020 判据升级：预渲染实例的 isRestoring 恒为 true ⇒ 首屏必须是 **16 个空灰块 + 分数「—」**，
    // 即预渲染 HTML 里不能出现任何数字块（preTiles === 0）。它把"看起来像能玩的假新局"这件
    // 事从"只能缓解"变成可判定的门禁，故 kind 由 observe 升为门禁。
    pass: preHasLoading === true && preHtmlLoading && preTiles === 0,
    expect: '首帧（DOMContentLoaded）必须处于加载态：容器带 session-loading，且预渲染 HTML 不输出任何数字块',
    actual: { preHasLoading, preHtmlLoading,
      prerenderHtml: { score: preScore, best: preBest, numericTiles: preTiles },
      firstPaint: { score: first.score, best: first.best, blocks: nonEmpty(first) },
      afterRestore: { score: settled.score, best: settled.best, blocks: nonEmpty(settled) },
      restoredBefore: { score: restored.score }, changed, errors: errs.slice(0, 3) },
  };
});


ft('FT-10', 'game2048', '正向降级：浏览器存储 setItem 被禁时游戏仍可玩且无未处理异常', async browser => {
  const { ctx, page, errs } = await fresh(browser, { width: 1400, height: 1000 }, () => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (String(k).startsWith('jtjsym.')) { const e = new Error('QuotaExceededError (simulated)'); e.name = 'QuotaExceededError'; throw e; }
      return orig.call(this, k, v);
    };
  });
  await open(page, '/game_2048', 1500);
  const initial = await readState(page);
  for (const d of ['left', 'down', 'right', 'up']) await clickDir(page, d, 260);
  const after = await readState(page);
  const st = await readStore(page);
  await ctx.close();
  return {
    pass: nonEmpty(initial) === 2 && !after.over && errs.length === 0,
    expect: '存储被禁时读失败恒 0 / 写失败静默，游戏本身零降级、控制台无未处理异常',
    actual: { initialBlocks: nonEmpty(initial), afterFourMoves: { blocks: nonEmpty(after), score: after.score, best: after.best, over: after.over },
      store: st, errors: errs.slice(0, 5) },
  };
});
