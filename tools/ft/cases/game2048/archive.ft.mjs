// D-17 对局进度会话保持（原「A 组」，C-84 迁入）：合法档 / 伪分 / 空盘软锁 / 非法值 / 死局恢复 / 克隆标签 / 落盘时序
// 编号：FT-01 / FT-02 / FT-03 / FT-04 / FT-05 / FT-06 / FT-07
// 来源：2026-11-17 批 C 域迁移（C-84~C-91，《49》§3）。用例体逐字搬迁，只改两处：
//   group 由批次名改为所在域目录名（FT-66 要求）、BASE 常量改为 getBase()（--base 仍由根入口 setBase）。

import { ft } from '../../runner/index.mjs';
import { fresh, open, sleep } from '../../runner/browser.mjs';
import { KEY, bestOf, boardOf, clickDir, grid, nonEmpty, readState, readStore, seedAndReload, sim } from './lib2048.mjs';



// ═══════════════ A 组：D-17 对局进度会话保持（新功能，重点） ═══════════════
ft('FT-01', 'game2048', '存档内容合法性：只校验 v 与 cells 长度之外的取值', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  const cases = [
    ['负分', grid([2, 4, ...Array(14).fill(0)], -5)],
    ['非 2 幂块', grid([3, 3, 6, 7, ...Array(12).fill(0)], 0)],
    ['全空盘', grid(Array(16).fill(0), 0)],
    ['超大值', grid([2147483647, 2, ...Array(14).fill(0)], 0)],
    ['伪造高分', grid([2, 4, ...Array(14).fill(0)], 999999)],
  ];
  const rows = [];
  for (const [name, payload] of cases) {
    await seedAndReload(page, payload);
    const s = await readState(page);
    rows.push({ name, score: s.score, best: s.best, blocks: nonEmpty(s),
      values: [...new Set(s.tiles.filter(Boolean))].slice(0, 6) });
  }
  // 预期：非法内容应被拒绝并退化为标准新局（2 块、分数 0、值域仅 2/4）
  const rejected = r => r.score === '分数：0' && r.blocks === 2 && r.values.every(v => v === '2' || v === '4');
  const accepted = rows.filter(r => !rejected(r)).map(r => r.name);
  await ctx.close();
  return {
    pass: accepted.length === 0 && errs.length === 0,
    expect: '非法 cells/score 的存档应被拒绝并退化为新局（2 块 / 分数 0 / 值域 2、4）',
    actual: { rows, accepted, errors: errs.slice(0, 3) },
  };
});


ft('FT-02', 'game2048', '伪造分数经恢复写入 localStorage 最高分且跨会话持久', async browser => {
  const { ctx, page } = await fresh(browser);
  const cells = Array(16).fill(0); cells[0] = 2; cells[1] = 4;
  await seedAndReload(page, grid(cells, 999999));
  const a = await readState(page), sa = await readStore(page);
  await page.evaluate(k => sessionStorage.removeItem(k), KEY);
  await open(page, '/game_2048', 1200);
  const b = await readState(page), sb = await readStore(page);
  await ctx.close();
  return {
    pass: bestOf(a) === 0 && sb.best === null,
    expect: '伪造存档不得把最高分写进 localStorage（该键是永久存储）',
    actual: { afterRestore: { score: a.score, best: a.best, storedBest: sa.best },
      afterClearingSession: { score: b.score, best: b.best, storedBest: sb.best } },
  };
});


ft('FT-03', 'game2048', '全空盘存档导致游戏永久软锁（四方向均无法产生新块）', async browser => {
  const { ctx, page } = await fresh(browser);
  await seedAndReload(page, grid(Array(16).fill(0), 0));
  const before = await readState(page);
  for (const d of ['left', 'right', 'up', 'down']) await clickDir(page, d);
  const after = await readState(page);
  await ctx.close();
  return {
    pass: nonEmpty(before) >= 2 || nonEmpty(after) >= 2,
    expect: '恢复后棋盘应可继续游戏（至少 2 块，或按一次方向后能生成新块）',
    actual: { afterRestoreBlocks: nonEmpty(before), afterFourDirectionsBlocks: nonEmpty(after),
      score: after.score, over: after.over },
  };
});


ft('FT-04', 'game2048', '非法存档值进入合并：产生非 2 幂与 int 溢出负分', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  const rows = [];
  await seedAndReload(page, grid([3, 3, 0, 0, ...Array(12).fill(0)], 0));
  await clickDir(page, 'left');
  let s = await readState(page);
  rows.push({ name: '3+3', values: [...new Set(s.tiles.filter(Boolean))].slice(0, 8), score: s.score, classes: [...new Set(s.classes)].slice(0, 5) });
  await seedAndReload(page, grid([2147483647, 2147483647, 0, 0, ...Array(12).fill(0)], 0));
  await clickDir(page, 'left');
  s = await readState(page);
  rows.push({ name: 'int.MaxValue*2', values: [...new Set(s.tiles.filter(Boolean))].slice(0, 8), score: s.score, classes: [...new Set(s.classes)].slice(0, 5) });
  await ctx.close();
  const all = rows.flatMap(r => r.values.map(String));
  return {
    pass: all.every(v => /^\d+$/.test(v) && (Number(v) & (Number(v) - 1)) === 0) && rows.every(r => /分数：\d+$/.test(r.score || '')),
    expect: '棋盘值恒为 2 的幂、分数恒非负（标准 2048 不变量）',
    actual: { rows, errors: errs.slice(0, 3) },
  };
});


ft('FT-05', 'game2048', '正向：死局盘面恢复后由 IsGameOver() 重算遮罩与禁用态', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  const dead = [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2];
  // 18 号文档 §5.3：原 fixture 是 grid(dead, 1234)，但 16 块 2/4 的盘面 cap = 8 个 4 × 4 = 32，
  // 1234 分在这个盘面上不可能存在（内容非法），闸一上线后会被拒 → FT-05 假红。
  // 24 ≤ 32 才是"内容合法"的档，这样测到的才是"恢复 + 重算遮罩"，而不是"被拒绝后开新局"。
  await seedAndReload(page, grid(dead, 24));
  const s = await readState(page), st = await readStore(page);
  await ctx.close();
  return {
    pass: s.over && s.disabled.every(Boolean) && !/"isGameOver"/.test(st.session || ''),
    expect: '存档不含 isGameOver，恢复后应自动出遮罩且四个方向按钮禁用',
    actual: { over: s.over, disabled: s.disabled, score: s.score, best: s.best, archive: st.session, errors: errs.slice(0, 3) },
  };
});


ft('FT-06', 'game2048', '语义边界：window.open / 复制标签克隆 sessionStorage', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  await open(page, '/game_2048', 1400);
  for (let i = 0; i < 6; i++) await clickDir(page, ['left', 'down', 'right', 'up'][i % 4], 220);
  const a = await readState(page), sa = await readStore(page);
  // 隔离探针①：popup 打开前先在 A 写一个键 —— 规范规定 window.open 克隆开启者的会话存储，
  // 所以 popup 侧应当读到这个值；而克隆之后两边的写入必须互不可见（这才是与 localStorage 的真实差别）。
  await page.evaluate(() => sessionStorage.setItem('ft06.k', 'A-before'));
  const [popup] = await Promise.all([
    page.waitForEvent('popup', { timeout: 10000 }).catch(() => null),
    page.evaluate(() => window.open('/game_2048', '_blank')),
  ]);
  let b = null, sb = null;
  const iso = {};
  if (popup) {
    await popup.waitForLoadState('domcontentloaded').catch(() => {});
    await popup.waitForFunction(() => !!window.Blazor, null, { timeout: 15000 }).catch(() => {});
    await sleep(1300);
    b = await readState(popup); sb = await readStore(popup);
    // 探针②：popup 读 A 的键（应为克隆快照 A-before）、写自己独有的键再回读
    Object.assign(iso, await popup.evaluate(() => {
      const popupSawA = sessionStorage.getItem('ft06.k');
      sessionStorage.setItem('ft06.k2', 'B-only');
      return { popupSawA, ownRoundTrip: sessionStorage.getItem('ft06.k2') === 'B-only' };
    }).catch(() => ({ popupSawA: 'ERR', ownRoundTrip: false })));
    // 探针③：此后 A 改写同一个键 → popup 仍应停在克隆时的 A-before；A 也不应看到 popup 的键
    await page.evaluate(() => sessionStorage.setItem('ft06.k', 'A-after'));
    iso.popupSeesLaterAWrite = await popup.evaluate(() => sessionStorage.getItem('ft06.k')).catch(() => 'ERR');
    iso.aSeesPopupKey = await page.evaluate(() => sessionStorage.getItem('ft06.k2')).catch(() => 'ERR');
  }
  // 全新 browsing context（对照）
  const p3 = await ctx.newPage();
  await open(p3, '/game_2048', 1100);
  const c = await readState(p3), sc = await readStore(p3);
  await ctx.close();
  // 判据随文档口径变更：规范行为就是"克隆"，因此"继承"才是应当成立的那一侧；
  // 并且要额外证明"继承之后各写各的"——这才是 sessionStorage 与 localStorage 的真实差别。
  const inherited = !!(sb && sa.session && sb.session === sa.session);
  const isolated =
    iso.popupSawA === 'A-before' && iso.ownRoundTrip === true &&
    iso.aSeesPopupKey === null && iso.popupSeesLaterAWrite === 'A-before';
  return {
    pass: !!popup && inherited && isolated,
    expect: 'window.open/复制标签会克隆 sessionStorage（规范行为）：新标签从同一残局开局，且此后两标签的写入互不影响',
    actual: { a: { blocks: nonEmpty(a), score: a.score, session: sa.session },
      popup: b && { blocks: nonEmpty(b), score: b.score, session: sb.session, inherited },
      isolate: iso,
      freshContext: { blocks: nonEmpty(c), score: c.score, session: sc.session }, errors: errs.slice(0, 3) },
    // P-161：原 `kind:'observe'` 升级为闸。判的是**存储语义**（clone 后才成立的隔离），
    // 不受机器快慢影响 —— 与"抖动型观测"不是一类东西，长期 observe 等于白算。
  };
});


ft('FT-07', 'game2048', 'fire-and-forget 落盘：走子后立刻刷新是否丢失最后一步', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  // 判据必须是「16 格盘面签名」而不是分数：位移步 gain=0，只比分数会把丢档恒判成通过
  // （既有 d17 spec 也强调「往返类一律比盘面签名」，此处同理）。
  // 点击的是一个「必然改变棋盘」的方向，若刷新后盘面与点击前逐格相同，说明这一步没进存档。
  const run = async (waitDom, n) => {
    let lost = 0, total = 0, skipped = 0; const detail = [];
    await open(page, '/game_2048', 1400);
    await clickDir(page, 'left', 600);   // 先建立一份确定存在的存档
    for (let i = 0; i < n; i++) {
      const before = await readState(page);
      if (before.over) { await page.locator('.overlay-replay-btn').click(); await sleep(500); }
      const b = boardOf(before);
      const dir = ['left', 'down', 'right', 'up'].find(d => JSON.stringify(sim(b, d).board) !== JSON.stringify(b));
      if (!dir) { skipped++; continue; }
      const sel = { up: '⬆️', left: '⬅️', down: '⬇️', right: '➡️' }[dir];
      await page.locator(`.controls fluent-button:has-text("${sel}")`).click();
      if (waitDom) {
        await page.waitForFunction(sig => {
          const t = [...document.querySelectorAll('.game-container .tile')].map(x => x.textContent.trim()).join(',');
          return t && t !== sig;
        }, before.tiles.join(','), { timeout: 4000 }).catch(() => {});
      }
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!window.Blazor, null, { timeout: 15000 }).catch(() => {});
      await sleep(800);
      const after = await readState(page);
      const sameAsBefore = JSON.stringify(after.tiles) === JSON.stringify(before.tiles);
      total++;
      if (sameAsBefore) lost++;
      detail.push({ i, dir, beforeSig: before.tiles.join(','), afterSig: after.tiles.join(','), lost: sameAsBefore });
    }
    return { total, lost, skipped, detail };
  };
  const instant = await run(false, 10);
  const afterDom = await run(true, 8);
  await ctx.close();
  return {
    // 《19》判据口径变更（必须留痕）：门禁只看 afterDom。
    // 理由：instant（点完立即 reload）在任何客户端方案下都可能丢 —— 事件未必已到服务端、
    //      到了服务端 interop 也未必执行完，这是 Blazor Server 的架构边界（状态在服务端、interop 必然异步）。
    //      拿它当门禁会在物理极限上随机红（与 P-001 同型）。instant 的丢步率原样保留在 actual 里供报告引用。
    pass: afterDom.lost === 0,
    expect: '等 DOM 出现该步结果后再刷新 → 100% 保持（"渲染即已落盘"不变式）；零等待刷新仅作观测，不判红',
    actual: { instantReload: instant, afterDomUpdateReload: afterDom, errors: errs.slice(0, 3) },
  };
});
