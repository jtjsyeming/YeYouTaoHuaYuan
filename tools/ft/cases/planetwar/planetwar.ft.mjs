// H-032-4 / 《83》S6：星球争夺战自研 FT（PW-01~06 → FT-105~110）
// 目录即分组（FT-66）；纯浏览器真实交互 + hooks.debug 确定性加速，不复制 runner 辅助。
import { ft } from '../../runner/index.mjs';
import { fresh, open, waitStable } from '../../runner/browser.mjs';
import { readSrc } from '../../runner/static.mjs';

const NAV = 'jtjsym/jtjsym/Shared/NavMenu.razor';
const INDEX = 'jtjsym/jtjsym/Pages/Index.razor';

/** 等 JS 模块 init 完成（P-039 口径：等就绪信号，不猜固定时长）。 */
const waitReady = page => waitStable(page, () => !!window.__planetwar && !!window.__planetwar.state(),
  { timeout: 15000, interval: 80 });

/** 世界坐标 → 页面坐标（canvas 1600×1000 固定世界坐标，按包围盒缩放）。 */
async function worldToPage(page, wx, wy) {
  return page.evaluate(([x, y]) => {
    const r = document.getElementById('pw-canvas').getBoundingClientRect();
    return { x: r.left + x * r.width / 1600, y: r.top + y * r.height / 1000 };
  }, [wx, wy]);
}

ft('FT-105', 'planetwar', 'PW-01 页面可达 + NavMenu/首页入口链接存在（H-032-1）', async (browser, ctx) => {
  const nav = readSrc(NAV), home = readSrc(INDEX);
  const staticOk = /Href="planetwar"/.test(nav) && /href="planetwar"/.test(home);
  const { ctx: bc, page, errs } = await fresh(browser);
  try {
    const resp = await page.goto(ctx.base + '/planetwar', { waitUntil: 'domcontentloaded' });
    const h1 = await waitStable(page, () => document.querySelector('h1')?.textContent.trim() || null, { timeout: 8000 });
    const navLink = await page.locator('nav a.fluent-nav-link', { hasText: '星球争夺战' }).count();
    return {
      pass: staticOk && resp?.status() === 200 && !!h1.ok && h1.value.includes('星球争夺战') && navLink === 1 && errs.length === 0,
      expect: '静态双入口含 planetwar；/planetwar 返回 200、h1 与导航链接存在、无控制台异常',
      actual: { staticOk, status: resp?.status(), h1: h1.value, navLink, errors: errs.slice(0, 4) },
    };
  } finally { await bc.close(); }
});

ft('FT-106', 'planetwar', 'PW-02 canvas 初始化：非零尺寸 + 实际绘制 + 九宫开局（H-032-2）', async (browser, ctx) => {
  const { ctx: bc, page, errs } = await fresh(browser);
  try {
    await open(page, ctx.base + '/planetwar', 1000);
    const ready = await waitReady(page);
    const m = await page.evaluate(() => {
      const cv = document.getElementById('pw-canvas');
      const r = cv?.getBoundingClientRect();
      const d = cv?.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      let nonBg = 0;
      for (let i = 0; i < d.length; i += 400) if (d[i] !== 11 || d[i + 1] !== 16 || d[i + 2] !== 32) nonBg++;
      const hud = [...document.querySelectorAll('[data-pw-hud]')].map(e => e.textContent.trim());
      const st = window.__planetwar?.state();
      return { w: r ? Math.round(r.width) : 0, h: r ? Math.round(r.height) : 0,
        nonBg, hud, planetCount: st?.planets.length ?? 0, orbCount: st?.orbCount ?? 0,
        skinCount: window.__planetwar?.skinCount ?? 0,
        levels: st?.planets.map(p => p.level), skins: st?.planets.map(p => p.skin) };
    });
    return {
      pass: ready.ok && m.w > 0 && m.h > 0 && m.nonBg > 50 && m.planetCount === 9
        && m.orbCount > 0 && m.skinCount === 10
        && m.levels.every(v => v === 1) && m.skins.every(v => v === -1)
        && m.hud.every(v => v !== '—') && errs.length === 0,
      expect: 'init 后 canvas 非零尺寸且有实际绘制，九宫 9 星球全 L1/skin=-1，皮肤池 10 款，HUD 已解锁，无异常',
      actual: { ready: ready.ok, ...m, errors: errs.slice(0, 4) },
    };
  } finally { await bc.close(); }
});

ft('FT-107', 'planetwar', 'PW-03 圈选→派兵冒烟（Pointer 合成事件，R3）', async (browser, ctx) => {
  const { ctx: bc, page, errs } = await fresh(browser);
  try {
    await open(page, ctx.base + '/planetwar', 900);
    const ready = await waitReady(page);
    // 玩家星球在 (800,100)，守军绕星半径约 30~48；拖矩形 (700,0)→(900,200) 外接圆半径≈141，覆盖全部守军
    const a = await worldToPage(page, 700, 0), b = await worldToPage(page, 900, 200);
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up();
    const afterSelect = await page.evaluate(() => window.__planetwar.state());
    // 点击中立星 (800,500) 派兵：飞行体应当产生，选中清空
    const target = await worldToPage(page, 800, 500);
    await page.mouse.click(target.x, target.y);
    const afterSend = await page.evaluate(() => window.__planetwar.state());
    return {
      pass: ready.ok && afterSelect.selected > 0 && afterSend.selected === 0 && afterSend.flightCount > 0 && errs.length === 0,
      expect: '两点矩形外接圆只选中玩家能量体（selected>0）；点击目标星球后 selected 清零且产生飞行体',
      actual: { ready: ready.ok, selectedBefore: afterSelect.selected,
        selectedAfter: afterSend.selected, flightCount: afterSend.flightCount, errors: errs.slice(0, 4) },
    };
  } finally { await bc.close(); }
});

ft('FT-108', 'planetwar', 'PW-04 L4 皮肤定款与易主不换肤（R14-1~4，H-032-3）', async (browser, ctx) => {
  const { ctx: bc, page, errs } = await fresh(browser);
  try {
    await open(page, ctx.base + '/planetwar', 900);
    const ready = await waitReady(page);
    const r = await page.evaluate(() => {
      const D = window.__planetwar;
      const before = D.state().planets.map(p => p.skin);
      const l4 = D.feedToL4(1, 'player');                 // 玩家星喂满到 L4
      const fallNeutral = D.planetFall(1, 'red');         // 有主 → 中立（R6 第一段）
      const fallRed = D.claimNeutral(1, 'red');           // R17 血条占领：中立 → 归红方
      const aiRed = D.feedToL4(0, 'red');                 // AI 红方同规则
      const aiBlue = D.feedToL4(2, 'blue');               // AI 蓝方同规则
      return { before, l4, fallNeutral, fallRed, aiRed, aiBlue, skinCount: D.skinCount };
    });
    const skinOk = v => Number.isInteger(v) && v >= 0 && v < r.skinCount;
    return {
      pass: ready.ok && r.before.every(v => v === -1) && skinOk(r.l4.skin)
        && r.l4.level === 4 && r.l4.maxHp === 200 && r.l4.r === 43
        && r.fallNeutral.owner === null && r.fallNeutral.skin === r.l4.skin
        && r.fallRed.owner === 'red' && r.fallRed.skin === r.l4.skin
        && skinOk(r.aiRed.skin) && skinOk(r.aiBlue.skin) && errs.length === 0,
      expect: '升 L4 瞬间从 10 款随机定款；易主转中立与归红方均不换肤；红蓝 AI 同规则定款',
      actual: { ready: ready.ok, ...r, errors: errs.slice(0, 4) },
    };
  } finally { await bc.close(); }
});

ft('FT-109', 'planetwar', 'PW-05 胜负横幅与重开局清场（R8 / R14-3）', async (browser, ctx) => {
  const { ctx: bc, page, errs } = await fresh(browser);
  try {
    await open(page, ctx.base + '/planetwar', 900);
    const ready = await waitReady(page);
    await page.evaluate(() => window.__planetwar.feedToL4(1, 'player'));
    await page.evaluate(() => window.__planetwar.forceWinner('player'));
    const banner = await waitStable(page, () => {
      const e = document.querySelector('.pw-overlay');
      return e ? (e.textContent || '').trim() : null;
    }, { timeout: 8000 });
    await page.locator('.pw-overlay-btn').click();
    const after = await waitStable(page, () => {
      const s = window.__planetwar?.state();
      return s && s.winner === null && s.planets.every(p => p.level === 1 && p.skin === -1) ? s : null;
    }, { timeout: 8000 });
    const overlayGone = await page.locator('.pw-overlay').count() === 0;
    return {
      pass: ready.ok && banner.ok && banner.value.includes('玩家统一银河') && !!after.ok && overlayGone && errs.length === 0,
      expect: '胜负回调弹出 Blazor 横幅；点「再来一局」横幅消失，9 星全回 L1、skin=-1',
      actual: { ready: ready.ok, banner: banner.value, overlayGone,
        afterWinner: after.value?.winner, afterLevels: after.value?.planets.map(p => p.level),
        afterSkins: after.value?.planets.map(p => p.skin), errors: errs.slice(0, 4) },
    };
  } finally { await bc.close(); }
});

ft('FT-110', 'planetwar', 'PW-06 dispose 后无 rAF / 监听残留（切页回收，D-46）', async (browser, ctx) => {
  const { ctx: bc, page, errs } = await fresh(browser, { width: 1400, height: 1000 }, () => {
    window.__pwRaf = { req: 0, cancel: 0 };
    const or = window.requestAnimationFrame, oc = window.cancelAnimationFrame;
    window.requestAnimationFrame = function (cb) { window.__pwRaf.req++; return or.call(this, cb); };
    window.cancelAnimationFrame = function (id) { window.__pwRaf.cancel++; return oc.call(this, id); };
  });
  try {
    // 必须走 Blazor SPA 导航（点击 NavLink）：整页 goto 直接卸载文档，不会触发组件 DisposeAsync
    await open(page, ctx.base + '/planetwar', 900);
    const ready = await waitReady(page);
    const baseCount = await page.evaluate(() => window.__planetwar.disposeCount());
    for (let i = 0; i < 10; i++) {
      await page.locator('nav a.fluent-nav-link', { hasText: '按下试试' }).first().click();
      await page.waitForFunction(() => !window.__planetwar, null, { timeout: 8000 }).catch(() => {});
      await page.locator('nav a.fluent-nav-link', { hasText: '星球争夺战' }).first().click();
      await waitReady(page);
    }
    await page.locator('nav a.fluent-nav-link', { hasText: '按下试试' }).first().click();
    await page.waitForFunction(() => !window.__planetwar, null, { timeout: 8000 }).catch(() => {});
    const disposed = await page.evaluate(() => window.__planetwarDisposed || 0);
    const rafBefore = await page.evaluate(() => window.__pwRaf.req);
    await new Promise(r => setTimeout(r, 300));
    const raf = await page.evaluate(() => ({ ...window.__pwRaf, hasDebug: !!window.__planetwar }));
    return {
      pass: ready.ok && disposed - baseCount >= 10 && raf.cancel > 0 && !raf.hasDebug
        && raf.req - rafBefore <= 2 && errs.length === 0,
      expect: 'SPA 往返星球争夺战↔计数器 10 轮后 dispose 计数≥10、离开页后调试钩子撤销且无残余 rAF/异常',
      actual: { ready: ready.ok, baseCount, disposed, delta: disposed - baseCount,
        raf, rafDeltaAfterLeave: raf.req - rafBefore, errors: errs.slice(0, 4) },
    };
  } finally { await bc.close(); }
});

ft('FT-111', 'planetwar', 'PW-07 整数滴血判据：特级体攻城离散 tick（R5 / D-134）', async (browser, ctx) => {
  const src = readSrc('jtjsym/jtjsym/wwwroot/js/planetwar.js');
  const staticOk = src.includes('drainAcc') && src.includes('String(o.hp)')
    && !/p\.hp\s*-=\s*dt/.test(src) && !/o\.hp\s*-=\s*dt/.test(src);
  const { ctx: bc, page, errs } = await fresh(browser);
  try {
    await open(page, ctx.base + '/planetwar', 900);
    const ready = await waitReady(page);
    const r = await page.evaluate(() => {
      const D = window.__planetwar;
      const DT = 0.25, STEPS_PER_SEC = 4;                 // 0.25 为二进制精确值，避免 0.1 累加浮点误差
      // ① 单特级体攻城 ≥6s：o.hp 序列 4,3,2,1,0；p.hp 每 tick 恰 -1；全整数
      const init1 = D.attackSetup(4, [{ faction: 'red', strong: true }], 'blue');
      const orbId = init1.orbs[0].id;
      const hpSeries = [], planetSeries = [], allInt = [];
      let probe = init1;
      for (let s = 1; s <= 6; s++) {
        for (let k = 0; k < STEPS_PER_SEC; k++) {
          probe = D.step(DT);
          for (const o of probe.orbs) allInt.push(o.hp);
          for (const p of probe.planets) allInt.push(p.hp);
        }
        const orb = probe.orbs.find(o => o.id === orbId);
        const dead = probe.lastDead.find(o => o.id === orbId);
        hpSeries.push(orb ? orb.hp : (dead ? dead.hp : null));
        planetSeries.push(probe.planets[4].hp);
      }
      const orbGoneAtTick5 = hpSeries[4] === 0 && !probe.orbs.some(o => o.id === orbId);
      const noDrainAfterTick5 = planetSeries[5] === planetSeries[4];
      // ② 双体攻城：星球每秒 -2、段内阶梯不变化
      D.attackSetup(4, [{ faction: 'red', strong: true }, { faction: 'red', strong: true }], 'blue');
      const dual = [], dualMid = [];
      for (let s = 1; s <= 3; s++) {
        for (let k = 0; k < STEPS_PER_SEC; k++) dualMid.push(D.step(DT).planets[4].hp);
        dual.push(D.attackProbe().planets[4].hp);
      }
      // ③ 归属判据：两阵营先后攻第三方有主星，lastHitBy 每帧取最后攻击方；打空回中立（R6 第一段，R17 废止中立归属分支）
      const flip = [];
      for (const order of [['red', 'blue'], ['blue', 'red']]) {
        D.attackSetup(4, order.map(f => ({ faction: f, strong: true })), 'player');
        const pr = D.step(DT);
        const lastHitBy = pr.planets[4].lastHitBy;
        const fall = D.planetFall(4);                     // 有主 → 中立，不重置 level/skin
        flip.push({ order, lastHitBy, ownerAfterFall: fall.owner,
          hpInt: Number.isInteger(pr.planets[4].hp) && pr.orbs.every(o => Number.isInteger(o.hp)) });
      }
      // R17：中立星 hp 不被攻城磨掉、lastHitBy 不设置，占领改走血条
      D.attackSetup(4, [{ faction: 'red', strong: true }], null);
      const neutralProbe = D.step(DT, 4);
      const neutralHpKept = neutralProbe.planets[4].hp === neutralProbe.planets[4].maxHp
        && neutralProbe.planets[4].lastHitBy === null;
      return { hpSeries, planetSeries, allInt, orbGoneAtTick5, noDrainAfterTick5,
        dual, dualMid, flip, neutralHpKept, headDisplay: hpSeries.map(v => String(v)) };
    });
    const seqOk = JSON.stringify(r.hpSeries.slice(0, 5)) === JSON.stringify([4, 3, 2, 1, 0]);
    const planetOk = JSON.stringify(r.planetSeries) === JSON.stringify([49, 48, 47, 46, 45, 45]);
    const intOk = r.allInt.every(Number.isInteger) && !r.headDisplay.some(s => s.includes('.'));
    const dualOk = JSON.stringify(r.dual) === JSON.stringify([48, 46, 44])
      && r.dualMid.every(Number.isInteger)
      && r.dualMid.every((v, i) => i === 0 || i % 4 === 3 || v === r.dualMid[i - 1]);
    const flipOk = r.flip.every((f, i) => f.hpInt && f.lastHitBy === f.order[1] && f.ownerAfterFall === null);
    return {
      pass: staticOk && ready.ok && seqOk && planetOk && intOk && r.orbGoneAtTick5
        && r.noDrainAfterTick5 && dualOk && flipOk && r.neutralHpKept && errs.length === 0,
      expect: '源码无 p.hp/o.hp -= dt；单特级体 o.hp 恰 4,3,2,1,0 且头显无小数点，planet 每秒 -1；双体每秒 -2 阶梯离散；第 5 tick 死亡回收后不再扣血；有主星 lastHitBy 每帧取最后攻击方、打空回中立；R17 中立星 hp 恒满不磨空',
      actual: { ready: ready.ok, staticOk, seqOk, planetOk, intOk, dualOk, flipOk,
        neutralHpKept: r.neutralHpKept, ...r, errors: errs.slice(0, 4) },
    };
  } finally { await bc.close(); }
});

ft('FT-112', 'planetwar', 'PW-08 威胁感知与防御回援（R15-1/2，H-033）', async (browser, ctx) => {
  const { ctx: bc, page, errs } = await fresh(browser);
  try {
    await open(page, ctx.base + '/planetwar', 900);
    const ready = await waitReady(page);
    const r = await page.evaluate(() => {
      const D = window.__planetwar;
      D.aiScenario({
        planets: [
          { id: 0, owner: 'red', garrison: 12 },        // 受威胁星球
          { id: 3, owner: 'red', garrison: 30 },        // 友邻盈余星球
          { id: 4, owner: 'player', garrison: 6 },
        ],
        orbs: [
          { faction: 'player', mode: 'flight', tx: 200, ty: 100 },
          { faction: 'player', mode: 'flight', tx: 200, ty: 100 },
          { faction: 'player', mode: 'attack', planetId: 0 },
        ],
      });
      const t1 = D.aiStepNow('red');
      // 威胁解除后恢复出兵：L4 星避免自喂分支，储备线以上直接走 L3 进攻
      D.aiScenario({
        planets: [
          { id: 0, owner: 'red', level: 4, garrison: 60 },
          { id: 4, owner: 'player', garrison: 5 },
        ],
        aiT: { red: 0.001 },
      });
      D.step(0.016);
      const t2 = D.aiProbe();
      return { t1, t2 };
    });
    // D-139：sendSupport 派兵目标由圆心改为表面接触点（距星心 ≤ r+o.r+1 ≤ 30）
    const near = (f, cx, cy) => Math.hypot(f.tx - cx, f.ty - cy) <= 30;
    const threatOk = r.t1.threat.some(([id, n]) => id === 0 && n === 3);
    const reinforceOk = r.t1.flights.filter(f => f.faction === 'red' && near(f, 200, 100)).length >= 3
      && r.t1.planets[0].garrison === 12
      && !r.t1.flights.some(f => f.faction === 'red' && near(f, 800, 500));
    const timerOk = r.t1.threatened && r.t1.aiT.red === 0.5;
    const recoverOk = r.t2.aiT.red >= 2.2 && r.t2.aiT.red <= 3.8
      && r.t2.flights.some(f => f.faction === 'red' && !(f.tx === 200 && f.ty === 100));
    return {
      pass: ready.ok && threatOk && reinforceOk && timerOk && recoverOk && errs.length === 0,
      expect: '飞行/攻城敌体被感知；受威胁星冻结出兵、友邻派 flight 援军至其坐标、计时缩至 0.5s；威胁解除后恢复 2.2~3.8s 并出兵',
      actual: { ready: ready.ok, threatOk, reinforceOk, timerOk, recoverOk,
        threat: r.t1.threat, aiT1: r.t1.aiT, flights1: r.t1.flights,
        aiT2: r.t2.aiT, flights2: r.t2.flights, errors: errs.slice(0, 4) },
    };
  } finally { await bc.close(); }
});

ft('FT-113', 'planetwar', 'PW-09 定量储备升级与修血队（R15-3，H-033）', async (browser, ctx) => {
  const { ctx: bc, page, errs } = await fresh(browser);
  try {
    await open(page, ctx.base + '/planetwar', 900);
    const ready = await waitReady(page);
    const r = await page.evaluate(() => {
      const D = window.__planetwar;
      // ① 升级：守军达储备线 52 → 一次性喂足 50-exp 经验并真实升级
      D.aiScenario({ planets: [{ id: 0, owner: 'red', garrison: 52 }] });
      const up0 = D.aiStepNow('red');
      const upFlights = up0.flights.filter(f => f.faction === 'red' && f.tx === 200 && f.ty === 100).length;
      D.step(0.05, 200);                                 // 10s 让最外环自喂体抵达并逐秒转化（R18 轨道环外扩）
      const upgraded = D.aiProbe().planets[0];
      // ② 修血：受损 AI 星球 + 富余友邻 → 派修血队抵达按 R12 回血
      D.aiScenario({
        planets: [
          { id: 0, owner: 'red', hp: 20, garrison: 5 },
          { id: 3, owner: 'red', garrison: 30 },
        ],
      });
      const rep0 = D.aiStepNow('red');
      // D-139：修血队目标改为表面接触点（距星心 ≤30），抵达后按 +1/s 逐滴回血（非瞬时）
      const repFlights = rep0.flights.filter(f => f.faction === 'red'
        && Math.hypot(f.tx - 200, f.ty - 100) <= 30).length;
      D.step(0.05, 660);                                 // 33s：首批抵达，回血应处于中间态
      const repMid = D.aiProbe().planets[0].hp;
      D.step(0.05, 240);                                 // 再 12s：8 个普通体全部转化完毕
      const rep1 = D.aiProbe();
      return { upFlights, upgraded, repFlights, hpBefore: 20, hpMid: repMid, hpAfter: rep1.planets[0].hp,
        donorAfter: rep1.planets[3].garrison };
    });
    const upgradeOk = r.upFlights >= 45 && r.upgraded.level >= 2 && r.upgraded.maxHp >= 100 && r.upgraded.exp < 50;
    const repairOk = r.repFlights >= 4 && r.hpMid > r.hpBefore && r.hpMid < 28
      && r.hpAfter === 28 && r.hpAfter <= 50;
    return {
      pass: ready.ok && upgradeOk && repairOk && errs.length === 0,
      expect: '守军达储备线后一次性喂足 50-exp 并升级（maxHp≥100）；受损星由友邻派修血队至接触点逐滴回血（hp 20→中间态→28，8 体各 1 滴）',
      actual: { ready: ready.ok, upgradeOk, repairOk, ...r, errors: errs.slice(0, 4) },
    };
  } finally { await bc.close(); }
});

ft('FT-114', 'planetwar', 'PW-10 主动进攻玩家与攻防比闸（R15-4/5，H-033）', async (browser, ctx) => {
  const { ctx: bc, page, errs } = await fresh(browser);
  try {
    await open(page, ctx.base + '/planetwar', 900);
    const ready = await waitReady(page);
    const r = await page.evaluate(() => {
      const D = window.__planetwar;
      // ① 攻防比 ≥1.4：玩家星球近且守军薄弱 → AI 主动进攻
      D.aiScenario({
        planets: [
          { id: 0, owner: 'red', level: 4, garrison: 60 },
          { id: 3, owner: 'player', garrison: 5 },
        ],
      });
      const strong = D.aiStepNow('red');
      const targetsStrong = D.aiTargets('red', 0);
      // ② 攻防比 <1.4：玩家重兵防守 → 排除玩家，转向中立扩张
      D.aiScenario({
        planets: [
          { id: 0, owner: 'red', level: 4, garrison: 52 },
          { id: 3, owner: 'player', garrison: 60 },
        ],
      });
      const weak = D.aiStepNow('red');
      const targetsWeak = D.aiTargets('red', 0);
      // ③ 红蓝互殴不回退：敌方有主星球仍在候选集（无 -55 恒定罚分）
      D.aiScenario({
        planets: [
          { id: 0, owner: 'red', level: 4, garrison: 60 },
          { id: 1, owner: 'blue', level: 4, garrison: 12 },
        ],
      });
      const mutual = D.aiTargets('red', 0);
      return { strong, targetsStrong, weak, targetsWeak, mutual };
    });
    // D-137：AI 出兵目标已由星球圆心改为表面接触点（距离星心 ≤ r+o.r+1 ≤ 30）
    const nearP3 = f => Math.hypot(f.tx - 200, f.ty - 500) <= 30;
    const attackPlayer = r.targetsStrong[0]?.owner === 'player'
      && r.strong.flights.some(f => f.faction === 'red' && nearP3(f));
    const marginHold = !r.targetsWeak.some(t => t.owner === 'player')
      && r.targetsWeak[0]?.owner === null
      && r.weak.flights.length > 0
      && !r.weak.flights.some(f => f.faction === 'red' && nearP3(f));
    const mutualOk = r.mutual.some(t => t.owner === 'blue');
    return {
      pass: ready.ok && attackPlayer && marginHold && mutualOk && errs.length === 0,
      expect: '攻防比≥1.4 时 AI 主动选中并派兵打玩家；<1.4 时排除玩家目标转中立扩张；红蓝有主星球仍在候选集（互殴不回退）',
      actual: { ready: ready.ok, attackPlayer, marginHold, mutualOk,
        targetsStrong: r.targetsStrong.slice(0, 3), strongFlights: r.strong.flights.length,
        targetsWeak: r.targetsWeak.slice(0, 3), weakFlights: r.weak.flights.length,
        mutual: r.mutual.slice(0, 3), errors: errs.slice(0, 4) },
    };
  } finally { await bc.close(); }
});

ft('FT-115', 'planetwar', 'PW-11 攻城接触驻停：全程不进星体、落点驻停≤2px、整数滴血（D-137/R5）', async (browser, ctx) => {
  const src = readSrc('jtjsym/jtjsym/wwwroot/js/planetwar.js');
  const staticOk = src.includes('function contactPoint') && src.includes('function clampToContact')
    && src.includes('sendSelected(p ? p.x : w.x, p ? p.y : w.y, p)');
  const { ctx: bc, page, errs } = await fresh(browser);
  try {
    await open(page, ctx.base + '/planetwar', 900);
    const ready = await waitReady(page);
    const r = await page.evaluate(() => {
      const D = window.__planetwar;
      const DT = 0.05, STEPS_PER_SEC = 20;
      const init = D.flightSetup(4, [{ faction: 'red', strong: true }], 'blue', 50);
      const orbId = init.orbs[0].id;
      let probe = init, minGap = Infinity, maxJump = 0;
      let prev = { x: init.orbs[0].x, y: init.orbs[0].y };
      const track = () => {
        const o = probe.orbs.find(x => x.id === orbId);
        if (!o) return null;
        const p = probe.planets[4];
        minGap = Math.min(minGap, Math.hypot(o.x - p.x, o.y - p.y) - (p.r + o.r));
        maxJump = Math.max(maxJump, Math.hypot(o.x - prev.x, o.y - prev.y));
        prev = { x: o.x, y: o.y };
        return o;
      };
      for (let k = 0; k < 200; k++) {
        probe = D.step(DT);
        const o = track();
        if (!o || o.mode === 'attack') break;
      }
      const arrival = probe.orbs.find(o => o.id === orbId);
      const arrivalDist = arrival ? Math.hypot(arrival.x - 800, arrival.y - 500) : null;
      const hpSeries = [], planetSeries = [];
      let drift = 0;
      for (let s = 1; s <= 5; s++) {
        for (let k = 0; k < STEPS_PER_SEC; k++) {
          probe = D.step(DT);
          const o = track();
          if (o && arrival) drift = Math.max(drift, Math.hypot(o.x - arrival.x, o.y - arrival.y));
        }
        const orb = probe.orbs.find(o => o.id === orbId);
        const dead = probe.lastDead.find(o => o.id === orbId);
        hpSeries.push(orb ? orb.hp : (dead ? dead.hp : null));
        planetSeries.push(probe.planets[4].hp);
      }
      return { arrivalMode: arrival?.mode, arrivalDist, contactR: 22 + 7 + 1,
        minGap, maxJump, drift, hpSeries, planetSeries,
        lastHitBy: probe.planets[4].lastHitBy };
    });
    const gapOk = r.minGap >= -1;
    const jumpOk = r.maxJump <= 2 && r.drift <= 2;
    const contactOk = r.arrivalMode === 'attack' && r.arrivalDist >= 29 && r.arrivalDist <= 35;
    const hpOk = JSON.stringify(r.hpSeries) === JSON.stringify([4, 3, 2, 1, 0])
      && JSON.stringify(r.planetSeries) === JSON.stringify([49, 48, 47, 46, 45]);
    return {
      pass: staticOk && ready.ok && gapOk && jumpOk && contactOk && hpOk
        && r.lastHitBy === 'red' && errs.length === 0,
      expect: '派兵直指接触点；飞行与攻城全程距星心 ≥ p.r+o.r-1、单帧跳变与落点漂移 ≤2px；D-134 整数序列 4,3,2,1,0，星球每秒 -1，lastHitBy=red',
      actual: { ready: ready.ok, staticOk, gapOk, jumpOk, contactOk, hpOk, ...r, errors: errs.slice(0, 4) },
    };
  } finally { await bc.close(); }
});

ft('FT-116', 'planetwar', 'PW-12 星球自转：rot 单调/方向一致、帧序列确定性、L1~L3 地貌绘制（R16）', async (browser, ctx) => {
  const src = readSrc('jtjsym/jtjsym/wwwroot/js/planetwar.js');
  const staticOk = src.includes('ROT_SPEED') && src.includes('drawSmallPlanetSurface')
    && src.includes('p.rot += p.rotV * dt');
  const { ctx: bc, page, errs } = await fresh(browser);
  try {
    await open(page, ctx.base + '/planetwar', 900);
    const ready = await waitReady(page);
    const r = await page.evaluate(() => {
      const D = window.__planetwar;
      D.restart();
      const t0 = D.state().planets.map(p => ({ rot: p.rot, rotV: p.rotV }));
      const seq1 = [t0.map(p => p.rot)];
      for (let i = 0; i < 10; i++) seq1.push(D.step(0.1).planets.map(p => p.rot));
      const dirOk = t0.every((p, idx) => {
        const delta = seq1[10][idx] - seq1[0][idx];
        return Math.sign(delta) === Math.sign(p.rotV)
          && Math.abs(Math.abs(delta) - Math.abs(p.rotV) * 1.0) < 1e-6;
      });
      D.restart();
      const seq2 = [D.state().planets.map(p => p.rot)];
      for (let i = 0; i < 10; i++) seq2.push(D.step(0.1).planets.map(p => p.rot));
      const deterministic = JSON.stringify(seq1) === JSON.stringify(seq2);
      const proto = CanvasRenderingContext2D.prototype, orig = proto.rotate;
      let rotateCalls = 0;
      proto.rotate = function (...a) { rotateCalls++; return orig.apply(this, a); };
      try { D.step(0.016); } finally { proto.rotate = orig; }
      return { t0, dirOk, deterministic, rotateCalls, planetCount: t0.length };
    });
    return {
      pass: staticOk && ready.ok && r.dirOk && r.deterministic
        && r.rotateCalls >= r.planetCount && errs.length === 0,
      expect: '源码含 ROT_SPEED/drawSmallPlanetSurface；p.rot 随 tick 按 rotV 方向匀速变化，奇偶方向相反；两次同帧序列 rot 逐帧相等；L1~L3 地貌绘制调用 rotate ≥ 星球数',
      actual: { ready: ready.ok, staticOk, ...r, errors: errs.slice(0, 4) },
    };
  } finally { await bc.close(); }
});

ft('FT-117', 'planetwar', 'PW-13 生产韧性：触顶 acc 不空耗、无限生产不停摆（D-138 / R18）', async (browser, ctx) => {
  const src = readSrc('jtjsym/jtjsym/wwwroot/js/planetwar.js');
  const staticOk = /const MAX_ORBS\s*=\s*1000\b/.test(src)
    && !src.includes('PROD_GARR_CAP') && /const ACC_HOLD_MAX\s*=\s*5\b/.test(src)
    && src.includes('g.orbs.length < MAX_ORBS') && src.includes('const CELL = 24');
  const { ctx: bc, page, errs } = await fresh(browser);
  try {
    await open(page, ctx.base + '/planetwar', 900);
    const ready = await waitReady(page);
    const r = await page.evaluate(() => {
      const D = window.__planetwar, DT = 0.05;
      // ① 全场触顶 1000 体：acc 保留待产、钳 ≤5，消耗 1 体后 1s 内复产且无爆量
      const c0 = D.prodSetup({
        planets: [{ id: 0, owner: 'red', acc: 3 }, { id: 1, owner: 'player', acc: 3 }, { id: 4, owner: 'blue', acc: 3 }],
        totalOrbs: 1000,
      });
      const hold = D.step(DT, 20).planets.map(p => p.acc);
      const atCap = D.prodProbe();
      const owned = [0, 1, 4];
      D.dropFillerOrbs(1);
      const beforeResume = D.prodProbe();
      D.step(DT, 20);
      const resumed = D.prodProbe();
      // ② R18：单星守军 120 仍持续生产（软上限已取消）
      D.prodSetup({
        planets: [{ id: 0, owner: 'red', garrison: 120 },
          { id: 3, owner: 'player', garrison: 8 }, { id: 4, owner: 'blue', garrison: 0 }],
      });
      const capBefore = D.prodProbe();
      const capAfter = D.step(DT, 20);
      // ③ 真实开局 60s 模拟正常对局（每 2s 战斗消耗 4 名守军）：每秒均有产出、无爆量、不越硬上限
      D.restart();
      let prev = D.prodProbe().prodCount, stalled = 0, maxOrbs = 0, maxRate = 0;
      for (let s = 0; s < 60; s++) {
        if (s % 2 === 0) {
          const top = D.prodProbe().planets.filter(p => p.owner).sort((a, b) => b.garrison - a.garrison)[0];
          if (top && top.garrison >= 50) D.killGarrison(top.id, 4);
        }
        D.step(DT, 20);
        const pr = D.prodProbe();
        maxOrbs = Math.max(maxOrbs, pr.orbCount);
        maxRate = Math.max(maxRate, pr.prodCount - prev);
        if (pr.prodCount === prev) stalled++;
        prev = pr.prodCount;
      }
      return { caps: c0.caps, atCapOrbs: atCap.orbCount, owned, hold, atCapAcc: atCap.planets.map(p => p.acc),
        resumeDelta: resumed.prodCount - beforeResume.prodCount, resumedOrbs: resumed.orbCount,
        capPlanet0: [capBefore.planets[0].garrison, capAfter.planets[0].garrison],
        capPlanet3: [capBefore.planets[3].garrison, capAfter.planets[3].garrison],
        capPlanet4: [capBefore.planets[4].garrison, capAfter.planets[4].garrison],
        capAcc0: capAfter.planets[0].acc, stalled, maxOrbs, maxRate, totalProd: prev };
    });
    const holdOk = r.atCapOrbs === 1000
      && r.owned.every(i => r.hold[i] >= 3 && r.hold[i] <= 5)
      && r.atCapAcc.every(v => v <= 5);
    const resumeOk = r.resumeDelta >= 1 && r.resumeDelta <= 5 && r.resumedOrbs === 1000;
    const noSoftCapOk = r.capPlanet0[0] === 120 && r.capPlanet0[1] > 120
      && r.capPlanet3[1] > r.capPlanet3[0] && r.capPlanet4[1] > r.capPlanet4[0]
      && r.capAcc0 <= 5;
    const neverStallOk = r.stalled === 0 && r.maxOrbs <= 1000 && r.maxRate <= 30 && r.totalProd > 0;
    return {
      pass: staticOk && ready.ok && holdOk && resumeOk && noSoftCapOk && neverStallOk && errs.length === 0,
      expect: '源码 MAX_ORBS=1000/无 PROD_GARR_CAP/ACC_HOLD_MAX=5/网格 cell=24；触顶时 acc 保留 ≤5 不空耗、释放 1 位后 1s 内复产 ≤5 体；单星守军 120 仍持续生产；真实开局 60s 每秒均有产出且无爆量',
      actual: { ready: ready.ok, staticOk, holdOk, resumeOk, noSoftCapOk, neverStallOk, ...r, errors: errs.slice(0, 4) },
    };
  } finally { await bc.close(); }
});

ft('FT-118', 'planetwar', 'PW-14 持续回血：接触驻停逐秒 1 滴、回满入驻、普通体湮灭、易主转攻城（D-139）', async (browser, ctx) => {
  const src = readSrc('jtjsym/jtjsym/wwwroot/js/planetwar.js');
  const staticOk = src.includes('feedOrDock') && !src.includes('donateOrDock')
    && src.includes("o.mode = 'heal'") && src.includes("(o.mode === 'heal' || o.mode === 'feed') && o.planet === p")
    && src.includes('const cp = contactPoint(p, o.x, o.y, o)');
  const { ctx: bc, page, errs } = await fresh(browser);
  try {
    await open(page, ctx.base + '/planetwar', 900);
    const ready = await waitReady(page);
    const r = await page.evaluate(() => {
      const D = window.__planetwar, DT = 0.05, STEPS = 20;
      // ① 强体（5 血）回受损己方星球（46/50）：接触点驻停、每秒各 ±1、回满瞬间入驻
      const init = D.flightSetup(4, [{ faction: 'player', strong: true }], 'player', 50, 46);
      const id = init.orbs[0].id;
      let probe = init, minGap = Infinity, maxJump = 0, arrival = null, drift = 0;
      let prev = { x: init.orbs[0].x, y: init.orbs[0].y };
      const track = () => {
        const o = probe.orbs.find(x => x.id === id);
        if (!o) return null;
        const p = probe.planets[4];
        minGap = Math.min(minGap, Math.hypot(o.x - p.x, o.y - p.y) - (p.r + o.r));
        maxJump = Math.max(maxJump, Math.hypot(o.x - prev.x, o.y - prev.y));
        prev = { x: o.x, y: o.y };
        return o;
      };
      for (let k = 0; k < 120; k++) {
        probe = D.step(DT);
        const o = track();
        if (!o || o.mode === 'heal') { arrival = o ? { x: o.x, y: o.y } : null; break; }
      }
      const hpSeries = [], planetSeries = [], modes = [];
      for (let s = 1; s <= 4; s++) {
        for (let k = 0; k < STEPS; k++) {
          probe = D.step(DT);
          const o = track();
          if (o && arrival && o.mode === 'heal') drift = Math.max(drift, Math.hypot(o.x - arrival.x, o.y - arrival.y));
        }
        const orb = probe.orbs.find(o => o.id === id);
        hpSeries.push(orb ? orb.hp : null);
        planetSeries.push(probe.planets[4].hp);
        modes.push(orb?.mode ?? null);
      }
      const docked = D.step(DT).orbs.find(o => o.id === id)?.mode === 'garrison';
      // ② 普通体（1 血）1 秒湮灭换 1 血
      const nInit = D.flightSetup(4, [{ faction: 'player', strong: false }], 'player', 50, 49);
      const nid = nInit.orbs[0].id;
      let nProbe = nInit;
      for (let k = 0; k < 100; k++) {
        nProbe = D.step(DT);
        if (nProbe.orbs.find(o => o.id === nid)?.mode === 'heal') break;
      }
      const normalBefore = nProbe.planets[4].hp;
      for (let k = 0; k < STEPS; k++) nProbe = D.step(DT);
      const normalAfter = nProbe.planets[4].hp;
      const normalGone = !nProbe.orbs.some(o => o.id === nid) || nProbe.lastDead.some(o => o.id === nid);
      // ③ 回血途中星球被打空易主 → 强体原地转攻城
      const fInit = D.flightSetup(4, [{ faction: 'player', strong: true }], 'player', 50, 40);
      let fProbe = fInit;
      for (let k = 0; k < 120; k++) {
        fProbe = D.step(DT);
        if (fProbe.orbs.find(o => o.id === fInit.orbs[0].id)?.mode === 'heal') break;
      }
      const fall = D.planetFall(4, 'red');
      const afterFall = D.step(DT);
      const turnAttack = afterFall.orbs.find(o => o.id === fInit.orbs[0].id)?.mode === 'attack';
      const attackLastHitBy = afterFall.planets[4].lastHitBy;
      return { minGap, maxJump, drift, arrived: !!arrival, hpSeries, planetSeries, modes, docked,
        normalBefore, normalAfter, normalGone, fallOwner: fall.owner, turnAttack, attackLastHitBy };
    });
    const stayOk = r.arrived && r.minGap >= -1 && r.maxJump <= 2 && r.drift <= 2;
    const healOk = JSON.stringify(r.hpSeries) === JSON.stringify([4, 3, 2, 1])
      && JSON.stringify(r.planetSeries) === JSON.stringify([47, 48, 49, 50])
      && r.modes.every(m => m === 'heal') && r.docked;
    const normalOk = r.normalBefore === 49 && r.normalAfter === 50 && r.normalGone;
    const fallOk = r.fallOwner === null && r.turnAttack && r.attackLastHitBy === null;
    return {
      pass: staticOk && ready.ok && stayOk && healOk && normalOk && fallOk && errs.length === 0,
      expect: '源码 heal 态/planetFall 钩子/sendSupport 接触点到位且无 donateOrDock；强体接触点驻停（间隙≥-1、跳变与漂移≤2px），星球 47→48→49→50、体 4→3→2→1 后回满 dock；普通体 1s 湮灭换 1 血；易主回中立后 heal 体原地转 attack（R17 中立星不写 lastHitBy）',
      actual: { ready: ready.ok, staticOk, stayOk, healOk, normalOk, fallOk, ...r, errors: errs.slice(0, 4) },
    };
  } finally { await bc.close(); }
});

ft('FT-119', 'planetwar', 'PW-15 无限生产与环外扩 + AI 解冻 + 互撞网格等价（R18 / D-140 / D-143）', async (browser, ctx) => {
  const src = readSrc('jtjsym/jtjsym/wwwroot/js/planetwar.js');
  const staticOk = /const MAX_ORBS\s*=\s*1000\b/.test(src) && !src.includes('PROD_GARR_CAP')
    && src.includes('function ringCap(p, ring)')
    && src.includes('const CELL = 24, buckets = new Map()');
  const { ctx: bc, page, errs } = await fresh(browser);
  try {
    await open(page, ctx.base + '/planetwar', 900);
    const ready = await waitReady(page);
    const r = await page.evaluate(() => {
      const D = window.__planetwar, DT = 0.05;
      // D-143：页面端复刻 L1 周长容量 [15,21,27,32,38]（r=22, RING_OFFSET=10, RING_GAP=12, ORB_STEP=13）
      const caps = [];
      for (let ring = 0; ring < 6; ring++) caps.push(Math.floor(Math.PI * 2 * (22 + 10 + ring * 12) / 13));
      const expected = n => {
        const out = [];
        for (let ring = 0; out.length < n; ring++)
          for (let s = 0; s < caps[ring] && out.length < n; s++) out.push(ring);
        return out;
      };
      // ① 守军 120：容量前缀 0×15+1×21+2×27+3×32+4×25，继续生产外扩到 ring4 计 26
      const c0 = D.prodSetup({ planets: [{ id: 0, owner: 'red', garrison: 120 }] });
      const rings0 = c0.planets[0].rings;
      const e0 = expected(120);
      D.step(DT, 20);
      const after = D.prodProbe();
      const rings1 = after.planets[0].rings;
      const e1 = expected(121);
      // ② AI 解冻：守军越过 52 后 L2 喂经验升级与 L3 进攻波均恢复
      D.aiScenario({ planets: [{ id: 0, owner: 'red', garrison: 60 }] });
      const up0 = D.aiStepNow('red');
      const upFlights = up0.flights.filter(f => f.faction === 'red').length;
      D.step(DT, 200);                                    // 10s：抵达并逐秒转化经验
      const upgraded = D.aiProbe().planets[0];
      D.aiScenario({ planets: [{ id: 0, owner: 'red', level: 4, garrison: 60 }] });
      const atk = D.aiStepNow('red');
      const attackFlights = atk.flights.filter(f => f.faction === 'red').length;
      // ③ 网格化互撞与旧 O(n²) 等价性抽样
      const parity = D.collisionParity();
      return { caps, rings0Min: Math.min(...rings0), rings0Max: Math.max(...rings0),
        perRingOk: rings0.every((r, i) => r === e0[i]), ring4Count0: rings0.filter(r => r === 4).length,
        garrisonAfter: after.planets[0].garrison,
        rings1Max: Math.max(...rings1), afterOk: rings1.every((r, i) => r === e1[i]),
        ring4Count1: rings1.filter(r => r === 4).length,
        upFlights, upgraded, attackFlights, parity };
    });
    const ringOk = r.caps.slice(0, 5).join(',') === '15,21,27,32,38'
      && r.rings0Min === 0 && r.rings0Max === 4 && r.perRingOk && r.ring4Count0 === 25
      && r.garrisonAfter === 121 && r.rings1Max === 4 && r.afterOk && r.ring4Count1 === 26;
    const aiUnfrozen = r.upFlights >= 50 && r.upgraded.level >= 2
      && r.upgraded.maxHp >= 100 && r.attackFlights >= 4;
    const parityOk = r.parity.parity && r.parity.hits > 0 && r.parity.tested === 120;
    return {
      pass: staticOk && ready.ok && ringOk && aiUnfrozen && parityOk && errs.length === 0,
      expect: 'L1 容量 [15,21,27,32,38]；120 体 → 0×15+1×21+2×27+3×32+4×25（max ring 4），1s 后第 121 体落 ring4 计 26；AI 守军 60 越过 52 后 L2 喂经验真实升级、L3 产生进攻波；网格化互撞与旧 O(n²) 120 体混合场景逐帧一致',
      actual: { ready: ready.ok, staticOk, ringOk, aiUnfrozen, parityOk, ...r, errors: errs.slice(0, 4) },
    };
  } finally { await bc.close(); }
});

ft('FT-120', 'planetwar', 'PW-16 中立星球争夺血条：独立计数、不衰减、先满 50 占领（R17）', async (browser, ctx) => {
  const src = readSrc('jtjsym/jtjsym/wwwroot/js/planetwar.js');
  const staticOk = src.includes('p.contest[o.faction] = (p.contest[o.faction] || 0) + 1')
    && src.includes('CONTEST_WIN') && src.includes('function claimNeutralPlanet');
  const { ctx: bc, page, errs } = await fresh(browser);
  try {
    await open(page, ctx.base + '/planetwar', 900);
    const ready = await waitReady(page);
    const r = await page.evaluate(() => {
      const D = window.__planetwar, DT = 0.05;
      const normal = (faction, angle) => ({ faction, strong: false, angle });
      // ① A 体消耗 3 → bar.player=3；撤离后不衰减、星球 hp 恒满
      D.attackSetup(4, [normal('player', 0), normal('player', 0.7), normal('player', 1.4)], null);
      const s1 = D.step(DT, 20).planets[4];
      const s2 = D.step(DT, 60).planets[4];
      // ② A/B 同时接触各自独立计数
      D.attackSetup(4, [normal('player', 0), normal('player', 0.7), normal('player', 1.4),
        normal('red', 3.1), normal('red', 3.8)], null);
      const dual = D.step(DT, 20).planets[4];
      // ③ B 先计 2 格，A 先满 50 占领：B 条清零、胜者入驻、B 方攻城体转攻有主星
      const specs = [
        normal('red', 3.3), normal('red', 3.5),
        ...Array.from({ length: 50 }, (_, k) => normal('player', k * 0.05)),
        { faction: 'player', strong: true, angle: 2.7 },
        ...Array.from({ length: 20 }, (_, k) => ({ faction: 'red', strong: true, angle: 3.7 + k * 0.1 })),
      ];
      D.attackSetup(4, specs, null);
      const claimProbe = D.step(DT, 20);
      const claim = claimProbe.planets[4];
      const winnersDocked = claimProbe.orbs.filter(o => o.faction === 'player' && o.mode === 'garrison'
        && o.planetId === 4).length;
      const losersAttack = claimProbe.orbs.filter(o => o.faction === 'red' && o.mode === 'attack'
        && o.planetId === 4).length;
      return { a3: s1.contest, aKept: s2.contest, hpKept: s2.hp === s2.maxHp,
        dual: dual.contest, claim: { owner: claim.owner, hp: claim.hp, maxHp: claim.maxHp,
          contest: claim.contest, lastHitBy: claim.lastHitBy },
        winnersDocked, losersAttack, stateContest: D.state().planets[4].contest };
    });
    const countOk = r.a3?.player === 3 && r.aKept?.player === 3 && r.hpKept
      && r.dual?.player === 3 && r.dual?.red === 2;
    const claimOk = r.claim.owner === 'player' && r.claim.hp === r.claim.maxHp
      && r.claim.contest === null && r.stateContest === null
      && r.winnersDocked >= 1 && r.losersAttack === 20;
    return {
      pass: staticOk && ready.ok && countOk && claimOk && errs.length === 0,
      expect: 'A 消耗 3 → bar=3 且撤离不衰减、星 hp 恒满；A/B 独立计数 3/2；A 先满 50 占领、B 条清零、星 hp 满、胜者 dock、B 方 20 攻城体转攻有主星',
      actual: { ready: ready.ok, staticOk, countOk, claimOk, ...r, errors: errs.slice(0, 4) },
    };
  } finally { await bc.close(); }
});

ft('FT-121', 'planetwar', 'PW-17 喂经验连续化：驻停逐秒 1 滴、燃尽湮灭无弹跳、升级与转回血（D-141）', async (browser, ctx) => {
  const src = readSrc('jtjsym/jtjsym/wwwroot/js/planetwar.js');
  const staticOk = src.includes('function grantExp(p)') && src.includes("o.mode = 'feed'")
    && src.includes("o.mode === 'feed'") && !src.includes('p.exp += 1;\n      o.hp -= 1');
  const { ctx: bc, page, errs } = await fresh(browser);
  try {
    await open(page, ctx.base + '/planetwar', 900);
    const ready = await waitReady(page);
    const r = await page.evaluate(() => {
      const D = window.__planetwar, DT = 0.05, STEPS = 20;
      // ① 强体喂满血 L1 星：驻停 5 秒逐秒 exp+1、体 5→0、全程无 dock 跳变
      const init = D.flightSetup(4, [{ faction: 'player', strong: true }], 'player', 50);
      const id = init.orbs[0].id;
      let probe = init, arrival = null, minGap = Infinity, maxJump = 0, drift = 0;
      let prev = { x: init.orbs[0].x, y: init.orbs[0].y };
      const track = () => {
        const o = probe.orbs.find(x => x.id === id);
        if (!o) return null;
        const p = probe.planets[4];
        minGap = Math.min(minGap, Math.hypot(o.x - p.x, o.y - p.y) - (p.r + o.r));
        maxJump = Math.max(maxJump, Math.hypot(o.x - prev.x, o.y - prev.y));
        prev = { x: o.x, y: o.y };
        return o;
      };
      for (let k = 0; k < 120; k++) {
        probe = D.step(DT);
        const o = track();
        if (!o || o.mode === 'feed') { arrival = o ? { x: o.x, y: o.y } : null; break; }
      }
      const hpSeries = [], expSeries = [], modes = [];
      for (let s = 1; s <= 5; s++) {
        for (let k = 0; k < STEPS; k++) {
          probe = D.step(DT);
          const o = track();
          if (o && arrival && o.mode === 'feed') drift = Math.max(drift, Math.hypot(o.x - arrival.x, o.y - arrival.y));
        }
        const orb = probe.orbs.find(o => o.id === id);
        const dead = probe.lastDead.find(o => o.id === id);
        hpSeries.push(orb ? orb.hp : (dead ? dead.hp : null));
        expSeries.push(probe.planets[4].exp);
        modes.push(orb?.mode ?? null);
      }
      const docked = probe.orbs.some(o => o.id === id && o.mode === 'garrison');
      // ② 普通体 1 秒 1 经验湮灭
      D.flightSetup(4, [{ faction: 'player', strong: false }], 'player', 50);
      for (let k = 0; k < 120; k++) {
        const p = D.step(DT);
        if (p.orbs.some(o => o.mode === 'feed')) break;
      }
      const nBefore = D.attackProbe().planets[4].exp;
      const nProbe = D.step(DT, STEPS);
      const nAfter = nProbe.planets[4].exp;
      const nGone = nProbe.orbs.length === 0;
      // ③ 喂满 50 触发升级（+50 血上限回满）
      D.flightSetup(4, Array.from({ length: 10 }, (_, k) => ({ faction: 'player', strong: true, angle: k * 0.6 })),
        'player', 50);
      for (let k = 0; k < 400; k++) D.step(DT);
      const up = D.attackProbe().planets[4];
      // ④ 喂一半星球被打损 → 转 heal 态
      D.flightSetup(4, [{ faction: 'player', strong: true }], 'player', 50);
      for (let k = 0; k < 120; k++) {
        const p = D.step(DT);
        if (p.orbs.some(o => o.mode === 'feed')) break;
      }
      const fId = D.attackProbe().orbs[0].id;
      D.step(DT, STEPS * 2);
      const expMid = D.attackProbe().planets[4].exp;
      D.hurtPlanet(4, 45);
      const switched = D.step(DT);
      const turnHeal = switched.orbs.find(o => o.id === fId)?.mode === 'heal';
      return { arrived: !!arrival, minGap, maxJump, drift, hpSeries, expSeries, modes, docked,
        nBefore, nAfter, nGone, up: { level: up.level, maxHp: up.maxHp, hp: up.hp, exp: up.exp },
        expMid, turnHeal };
    });
    const stayOk = r.arrived && r.minGap >= -1 && r.maxJump <= 2 && r.drift <= 2 && !r.docked;
    const feedOk = JSON.stringify(r.hpSeries) === JSON.stringify([4, 3, 2, 1, 0])
      && JSON.stringify(r.expSeries) === JSON.stringify([1, 2, 3, 4, 5])
      && r.modes.slice(0, 4).every(m => m === 'feed') && r.modes[4] === null;
    const normalOk = r.nBefore === 0 && r.nAfter === 1 && r.nGone;
    const upgradeOk = r.up.level === 2 && r.up.maxHp === 100 && r.up.hp === 100;
    const switchOk = r.expMid === 2 && r.turnHeal;
    return {
      pass: staticOk && ready.ok && stayOk && feedOk && normalOk && upgradeOk && switchOk && errs.length === 0,
      expect: '强体驻停 5 秒 exp 1→2→3→4→5、体 4→3→2→1→0 湮灭无 dock 跳变（间隙≥-1、跳变与漂移≤2px）；普通体 1 秒 1 经验湮灭；50 经验升级 maxHp=100 回满；喂一半被打损转 heal',
      actual: { ready: ready.ok, staticOk, stayOk, feedOk, normalOk, upgradeOk, switchOk,
        ...r, errors: errs.slice(0, 4) },
    };
  } finally { await bc.close(); }
});

// D-142 / 《101》S3 + D-143 / 《103》S4 + D-145 / 《105》S4：驻停环容量前缀与恒满呈现（PW-18 / FT-122）
ft('FT-122', 'planetwar', 'PW-18 驻停环容量前缀与恒满呈现：铺满外扩、缩减回收、派兵 0.4s 摊匀（D-142 / D-143 / D-145）', async (browser, ctx) => {
  const src = readSrc('jtjsym/jtjsym/wwwroot/js/planetwar.js');
  const staticOk = src.includes('function reSlotGarrison(p)')
    && (src.match(/reSlotGarrison\(/g) || []).length === 9    // 1 处定义 + 8 处成员变更点
    && src.includes('o.orbitR = Math.hypot(o.x - p.x, o.y - p.y)')
    && src.includes('o.slotA += w;')
    && /\bRING_OFFSET\s*=\s*10\b/.test(src) && /\bRING_GAP\s*=\s*12\b/.test(src)
    && /\bORB_STEP\s*=\s*13\b/.test(src) && src.includes('function ringCap(p, ring)')
    && src.includes('o.angle += dA * Math.min(1, 8 * dt)')
    && src.includes('const head = p.garrison[0] ? p.garrison[0].angle : 0')
    && src.includes('ctx.globalAlpha = 0.75;')
    && src.includes('ctx.lineTo(o.x + dx / d * 6, o.y + dy / d * 6)');
  const { ctx: bc, page, errs } = await fresh(browser);
  try {
    await open(page, ctx.base + '/planetwar', 900);
    const ready = await waitReady(page);
    // 页面端复刻 L1(r22) caps [15,21,27] 与 L4(r43) caps [25,31]：按容量前缀展开期望环序
    const expect = await page.evaluate(() => {
      const expectedRings = (n, r) => {
        const out = [];
        for (let ring = 0; out.length < n; ring++) {
          const cap = Math.floor(Math.PI * 2 * (r + 10 + ring * 12) / 13);
          for (let s = 0; s < cap && out.length < n; s++) out.push(ring);
        }
        return out;
      };
      return { e15: expectedRings(15, 22), e7: expectedRings(7, 22),
        e25: expectedRings(25, 22), e22: expectedRings(22, 22), eL4: expectedRings(26, 43) };
    });
    const same = (a, b) => a.length === b.length && a.every((r, i) => r === b[i]);
    // ① 基线 15 体：L1 首环容量 15，全 ring0（视觉铺满，acc=-1000 冻结生产）
    await page.evaluate(() => __planetwar.prodSetup({
      planets: [{ id: 1, owner: 'player', garrison: 15, acc: -1000 }],
    }));
    const base = await page.evaluate(() => __planetwar.prodProbe().planets[1].rings);
    const baseOk = same(base, expect.e15) && Math.max(...base) === 0 && expect.e15.join(',') === Array(15).fill(0).join(',');
    // ② 核心：kill 8 剩 7 体，修复前外圈残兵保持 ring=1，修复后全 0
    const killed = await page.evaluate(() => __planetwar.killGarrison(1, 8));
    await new Promise(r => setTimeout(r, 300));
    const after = await page.evaluate(() => __planetwar.prodProbe().planets[1].rings);
    const coreOk = killed === 8 && same(after, expect.e7) && after.every(r => r === 0);
    // ③ 25 体 → 0×15+1×10；kill 3 剩 22 → 0×15+1×7
    await page.evaluate(() => __planetwar.prodSetup({
      planets: [{ id: 1, owner: 'player', garrison: 25, acc: -1000 }],
    }));
    const full25 = await page.evaluate(() => __planetwar.prodProbe().planets[1].rings);
    const killed2 = await page.evaluate(() => __planetwar.killGarrison(1, 3));
    const three = await page.evaluate(() => __planetwar.prodProbe().planets[1].rings);
    const threeOk = same(full25, expect.e25) && killed2 === 3 && same(three, expect.e22)
      && Math.max(...three) === 1 && three.slice(15).every(r => r === 1);
    // ④ 稳定性：间隔 250ms 连采 3 次，重排生效且稳定
    const samples = [];
    for (let i = 0; i < 3; i++) {
      if (i > 0) await new Promise(r => setTimeout(r, 250));
      samples.push(await page.evaluate(() => __planetwar.prodProbe().planets[1].rings));
    }
    const stableOk = samples.every(r => same(r, expect.e22));
    // ⑤ 容量随星球增长：L4(r43) 首环 25，26 体 → 0×25+1×1
    await page.evaluate(() => __planetwar.prodSetup({
      planets: [{ id: 1, owner: 'player', level: 4, garrison: 26, acc: -1000 }],
    }));
    const l4 = await page.evaluate(() => __planetwar.prodProbe().planets[1].rings);
    const l4Ok = same(l4, expect.eL4) && expect.eL4.join(',') === Array(25).fill(0).concat([1]).join(',');
    // ⑥ 判据 A（D-145 生产稳态）：8 体真实生产 6s → 14 体 + 0.1s 归位，相邻角 gap ∈ [14°, 38°]
    // ⑦ 判据 B（D-145 派兵收敛）：14 体 kill 7 → step 0.05×8（0.4s），gapMax ≤ 65° 且 gapMin ≥ 35°
    const ab = await page.evaluate(() => {
      const D = window.__planetwar, DT = 0.05;
      const gapsOf = id => {
        const pr = D.attackProbe(), p = pr.planets[id];
        const angs = pr.orbs.filter(o => o.planetId === id && o.mode === 'garrison')
          .map(o => Math.atan2(o.y - p.y, o.x - p.x)).sort((a, b) => a - b);
        const gaps = angs.map((a, i) => (angs[i + 1] - a) * 180 / Math.PI
          || (i === angs.length - 1 ? (angs[0] + 2 * Math.PI - a) * 180 / Math.PI : 360));
        return { n: angs.length, min: +Math.min(...gaps).toFixed(2), max: +Math.max(...gaps).toFixed(2),
          gaps: gaps.map(g => +g.toFixed(1)) };
      };
      D.prodSetup({ planets: [{ id: 1, owner: 'player', garrison: 8 }] });
      D.step(DT, 122);                                    // 6s 真实生产至 14 体 + 0.1s 归位（避开第 120 帧产体同帧瞬态）
      const A = gapsOf(1);
      D.prodSetup({ planets: [{ id: 1, owner: 'player', garrison: 14 }] });
      D.killGarrison(1, 7);
      D.step(DT, 8);
      const B = gapsOf(1);
      return { A, B };
    });
    const aOk = ab.A.n === 14 && ab.A.min >= 14 && ab.A.max <= 38;
    const bOk = ab.B.n === 7 && ab.B.max <= 65 && ab.B.min >= 35;
    return {
      pass: staticOk && ready.ok && baseOk && coreOk && threeOk && stableOk && l4Ok && aOk && bOk && errs.length === 0,
      expect: 'RING_OFFSET/RING_GAP/ORB_STEP/ringCap、8 处重排、8/s 归位、环首锚定与飞行体半透明短尾齐备；L1 15 体全 ring0；kill 8 剩 7 全 0；25→0×15+1×10、kill 3 剩 22→0×15+1×7；250ms 连采 3 次稳定；L4 26 体→0×25+1×1；判据 A 生产稳态 14 体（6s 生产 +0.1s 归位）gap∈[14°,38°]；判据 B 派兵 14→7 后 0.4s gapMax≤65° 且 gapMin≥35°',
      actual: { ready: ready.ok, staticOk, baseOk, coreOk, threeOk, stableOk, l4Ok, aOk, bOk,
        killed, killed2, base, after, full25, three, samples, l4, ab, expect, errors: errs.slice(0, 4) },
    };
  } finally { await bc.close(); }
});
