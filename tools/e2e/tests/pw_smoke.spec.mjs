// H-032-4 / 《83》S6：星球争夺战 e2e 冒烟（对齐 d15/d17 风格）
// 起站 → 进页 → canvas 可见 → 圈选派兵 → 无 console error；另覆盖皮肤定款与胜负横幅。
import { test } from '@playwright/test';
import { check, open, sleep, trackErrors } from './helpers.mjs';

const ready = page => page.waitForFunction(() => !!window.__planetwar && !!window.__planetwar.state(),
  null, { timeout: 15000 }).then(() => true).catch(() => false);

async function worldToPage(page, wx, wy) {
  return page.evaluate(([x, y]) => {
    const r = document.getElementById('pw-canvas').getBoundingClientRect();
    return { x: r.left + x * r.width / 1600, y: r.top + y * r.height / 1000 };
  }, [wx, wy]);
}

test.describe('PW 星球争夺战', () => {
  test('PW-01 进页与 canvas 可见', async ({ page }) => {
    const errs = trackErrors(page);
    await open(page, '/planetwar', 1200);
    const ok = await ready(page);
    const m = await page.evaluate(() => {
      const cv = document.getElementById('pw-canvas');
      const r = cv?.getBoundingClientRect();
      const d = cv?.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      let nonBg = 0;
      for (let i = 0; i < d.length; i += 400) if (d[i] !== 11 || d[i + 1] !== 16 || d[i + 2] !== 32) nonBg++;
      return { w: r ? Math.round(r.width) : 0, h: r ? Math.round(r.height) : 0, nonBg,
        h1: document.querySelector('h1')?.textContent.trim(),
        nav: [...document.querySelectorAll('nav a.fluent-nav-link')].some(a => a.textContent.includes('星球争夺战')),
        hud: [...document.querySelectorAll('[data-pw-hud]')].map(e => e.textContent.trim()),
        planets: window.__planetwar?.state().planets.length ?? 0 };
    });
    check('PW-01', ok && m.w > 0 && m.h > 0 && m.nonBg > 50 && m.planets === 9
      && m.h1 === '星球争夺战' && m.nav && m.hud.every(v => v !== '—') && errs.length === 0,
      `canvas=${m.w}×${m.h} 非背景采样=${m.nonBg} 星球=${m.planets} HUD=${m.hud.join('/')} 导航=${m.nav} 错误=${errs.length}`);
  });

  test('PW-02 圈选派兵冒烟', async ({ page }) => {
    const errs = trackErrors(page);
    await open(page, '/planetwar', 1000);
    const ok = await ready(page);
    const a = await worldToPage(page, 700, 0), b = await worldToPage(page, 900, 200);
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up();
    const s1 = await page.evaluate(() => window.__planetwar.state());
    const t = await worldToPage(page, 800, 500);
    await page.mouse.click(t.x, t.y);
    const s2 = await page.evaluate(() => window.__planetwar.state());
    check('PW-02', ok && s1.selected > 0 && s2.selected === 0 && s2.flightCount > 0 && errs.length === 0,
      `选中=${s1.selected} → 派兵后选中=${s2.selected} 飞行体=${s2.flightCount} 错误=${errs.length}`);
  });

  test('PW-03 L4 皮肤定款与易主不换肤', async ({ page }) => {
    const errs = trackErrors(page);
    await open(page, '/planetwar', 1000);
    const ok = await ready(page);
    const r = await page.evaluate(() => {
      const D = window.__planetwar;
      const l4 = D.feedToL4(1, 'player');
      const fall = D.planetFall(1, 'red');
      return { l4, fall, count: D.skinCount };
    });
    check('PW-03', ok && r.l4.level === 4 && r.l4.skin >= 0 && r.l4.skin < r.count
      && r.fall.owner === null && r.fall.skin === r.l4.skin && errs.length === 0,
      `L4 skin=${r.l4.skin}/${r.count} 转中立后 owner=${r.fall.owner} skin=${r.fall.skin} 错误=${errs.length}`);
  });

  test('PW-04 胜负横幅与重开局', async ({ page }) => {
    const errs = trackErrors(page);
    await open(page, '/planetwar', 1000);
    const ok = await ready(page);
    await page.evaluate(() => { window.__planetwar.feedToL4(1, 'player'); window.__planetwar.forceWinner('player'); });
    await page.locator('.pw-overlay').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
    const banner = await page.locator('.pw-overlay-title').textContent().catch(() => '');
    await page.locator('.pw-overlay-btn').click();
    await sleep(400);
    const after = await page.evaluate(() => window.__planetwar.state());
    check('PW-04', ok && banner.includes('玩家统一银河') && after.winner === null
      && after.planets.every(p => p.level === 1 && p.skin === -1) && errs.length === 0,
      `横幅="${banner}" 重开后 winner=${after.winner} 全L1=${after.planets.every(p => p.level === 1)} 错误=${errs.length}`);
  });

  test('PW-05 星球自转在真实页面生效（R16）', async ({ page }) => {
    const errs = trackErrors(page);
    await open(page, '/planetwar', 1000);
    const ok = await ready(page);
    const first = await page.evaluate(() => window.__planetwar.state().planets.map(p => p.rot));
    await sleep(350);
    const second = await page.evaluate(() => window.__planetwar.state().planets.map(p => p.rot));
    const moved = first.length === 9 && first.every((v, i) => v !== second[i]);
    check('PW-05', ok && moved && errs.length === 0,
      `rot 采样变化=${moved} 首帧=${first[0]?.toFixed(4)} 次帧=${second[0]?.toFixed(4)} 错误=${errs.length}`);
  });

  test('PW-06 触顶后生产恢复与守军采样（D-138）', async ({ page }) => {
    const errs = trackErrors(page);
    await open(page, '/planetwar', 1000);
    const ok = await ready(page);
    const r = await page.evaluate(() => {
      const D = window.__planetwar;
      const setup = D.prodSetup({
        planets: [{ id: 0, owner: 'red', acc: 3 }, { id: 1, owner: 'player', acc: 3 }, { id: 4, owner: 'blue', acc: 3 }],
        totalOrbs: 1000,
      });
      const before = setup.orbCount;
      const dropped = D.dropFillerOrbs(1);
      return { caps: setup.caps, before, dropped: dropped.orbCount,
        garrisonBefore: setup.planets.map(p => p.garrison) };
    });
    await sleep(1500);
    const after = await page.evaluate(() => {
      const p = window.__planetwar.prodProbe();
      return { orbCount: p.orbCount, prodCount: p.prodCount,
        garrisons: p.planets.map(x => x.garrison) };
    });
    check('PW-06', ok && r.caps.MAX_ORBS === 1000 && r.before === 1000 && r.dropped === 999
      && after.orbCount === 1000 && after.prodCount > 0 && errs.length === 0,
      `硬上限=${r.caps.MAX_ORBS} 触顶=${r.before}→消耗1体=${r.dropped}→1.5s恢复=${after.orbCount} 产出=${after.prodCount} 守军=${after.garrisons.join('/')} 错误=${errs.length}`);
  });

  test('PW-07 中立星球争夺血条在真实页面生效（R17）', async ({ page }) => {
    const errs = trackErrors(page);
    await open(page, '/planetwar', 1000);
    const ok = await ready(page);
    const before = await page.evaluate(() => {
      window.__planetwar.attackSetup(4, [
        { faction: 'player', strong: false, angle: 0 },
        { faction: 'player', strong: false, angle: 0.7 },
        { faction: 'player', strong: false, angle: 1.4 },
      ], null);
      return window.__planetwar.state().planets[4];
    });
    await sleep(1600);
    const after = await page.evaluate(() => window.__planetwar.state().planets[4]);
    check('PW-07', ok && before.owner === null && before.contest?.player === 0
      && after.owner === null && after.contest?.player >= 3
      && after.hp === after.maxHp && errs.length === 0,
      `中立星争夺条 player=${before.contest?.player}→${after.contest?.player} owner=${after.owner} hp=${after.hp}/${after.maxHp} 错误=${errs.length}`);
  });
});
