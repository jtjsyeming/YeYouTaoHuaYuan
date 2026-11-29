// 电子木鱼四向装饰与改动清单（原「C-49」组，C-89 迁入）：九档方位对称 / 减少动效 / 静态落地核对
// 编号：FT-60 / FT-61 / FT-62
// 来源：2026-11-17 批 C 域迁移（C-84~C-91，《49》§3）。用例体逐字搬迁，只改两处：
//   group 由批次名改为所在域目录名（FT-66 要求）、BASE 常量改为 getBase()（--base 仍由根入口 setBase）。

import fs from 'node:fs';
import path from 'node:path';
import { ft, getBase } from '../../runner/index.mjs';
import { fishCountOf, fishStatus, fresh, open, sleep } from '../../runner/browser.mjs';
import { ROOT, existsDoc, readDoc, readSrc } from '../../runner/static.mjs';
import { FISH, fishPops } from './lib-muyu.mjs';


ft('FT-60', 'woodfish', 'C-49 九档视口四向装饰方位对称与横向零溢出（含按钮落点）', async browser => {
  const VPS = [[1920, 1080], [1366, 768], [1280, 800], [1080, 1920], [768, 1024],
    [667, 375], [375, 667], [320, 568], [844, 390]];
  const { ctx, page, errs } = await fresh(browser);
  await open(page, getBase() + '/counter', 1300);
  const rows = [];
  for (const [w, h] of VPS) {
    await page.setViewportSize({ width: w, height: h });
    await sleep(140);
    // 每档重进一次，确保 ShowImage 生效且 dvh 重算完整。
    // 不能用固定 sleep：冷缓存下首击后装饰 <img> 的就绪可能晚于计数/飘字（本轮实测 180ms 时 deco=0 / btnY=104，
    // 稍后变 4 / 130），固定窗口会造出假红。改为等 DOM 真正到齐。
    await open(page, getBase() + '/counter', 1000);
    let clickErr = null;
    try { await page.locator(FISH).click({ timeout: 6000 }); } catch (e) { clickErr = String(e.message).slice(0, 140); }
    let decoReady = true;
    try {
      await page.waitForFunction(() => document.querySelectorAll('img[src*="counter.gif"]').length === 4,
        null, { timeout: 4000 });
    } catch { decoReady = false; }
    // 在页面内一次 evaluate 轮询到稳定态：跨 waitForFunction → evaluate 的两次调用之间
    // Blazor 可能又推一帧把 FluentIcon 的 <img> 重绘，导致「等到 4 个、取样时 0 个」的假红。
    const m = await page.evaluate(async () => {
      const read = () => {
        const btn = document.querySelector('fluent-button.muyu-btn');
        if (!btn) return null;
        const b = btn.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
        const ds = [...document.querySelectorAll('img[src*="counter.gif"]')].map(i => {
          const r = i.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left, t: r.top };
        });
        const q = f => ds.filter(f);
        return { decoN: ds.length, cx: +cx.toFixed(1), cy: +cy.toFixed(1), ratio: +(cy / innerHeight).toFixed(3),
          btnBox: { left: +b.left.toFixed(1), top: +b.top.toFixed(1), right: +b.right.toFixed(1), bottom: +b.bottom.toFixed(1) },
          centers: ds.map(d => ({ x: +d.x.toFixed(1), y: +d.y.toFixed(1) })),
          stageMinH: (() => { const s = document.querySelector('.muyu-stage'); return s ? getComputedStyle(s).minHeight : null; })(),
          up: q(d => d.y < b.top).length, down: q(d => d.y > b.bottom).length,
          left: q(d => d.x < b.left).length, right: q(d => d.x > b.right).length,
          upDx: q(d => d.y < b.top).map(d => +(d.x - cx).toFixed(1)),
          downDx: q(d => d.y > b.bottom).map(d => +(d.x - cx).toFixed(1)),
          leftDy: q(d => d.x < b.left).map(d => +(d.y - cy).toFixed(1)),
          rightDy: q(d => d.x > b.right).map(d => +(d.y - cy).toFixed(1)),
          status: document.querySelector('p[role=status]')?.textContent?.trim() ?? null,
          pops: document.querySelectorAll('.gongde-pop').length,
          scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth,
          scrollH: document.documentElement.scrollHeight, innerH: innerHeight };
      };
      let r = read();
      for (let i = 0; i < 20 && (!r || r.decoN !== 4); i++) {
        await new Promise(res => setTimeout(res, 60));
        r = read();
      }
      return r;
    });
    rows.push({ vp: `${w}×${h}`, clickErr, decoReady, ...m });
  }
  await ctx.close();
  const bad = rows.filter(r => !r || r.up !== 1 || r.down !== 1 || r.left !== 1 || r.right !== 1
    || r.scrollW > r.clientW + 1
    || [...(r.upDx || []), ...(r.downDx || []), ...(r.leftDy || []), ...(r.rightDy || [])].some(v => Math.abs(v) > 2.5));
  return {
    pass: bad.length === 0,
    expect: '九档视口（含两档横屏、320px 窄屏）四向装饰各 1 枚、上下与按钮 x 中心对齐、左右与按钮 y 中心对齐（±2.5px）、无横向溢出',
    actual: { rows, badViewports: bad.map(r => r && r.vp), errors: errs.slice(0, 3),
      note: '独立取样，不复用 FISH-10 的三档落点；ratio 与纵向溢出只登记不判（横屏档允许已声明的滚动）' },
  };
});


ft('FT-61', 'woodfish', 'C-48 减少动效偏好与无障碍：0.35s 淡出仍自删、aria-hidden 不打断计数播报', async browser => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, baseURL: getBase(), reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await open(page, getBase() + '/counter', 1300);
  await page.locator(FISH).click();
  await sleep(90);
  const pops = await fishPops(page);
  const status = await fishStatus(page);
  await sleep(700);
  const after = (await fishPops(page)).length;
  const css = readSrc('jtjsym/jtjsym/wwwroot/css/site.css');
  const hasReduceRule = /@media\s*\(prefers-reduced-motion:\s*reduce\)/.test(css) && /animation-duration:\s*\.35s/.test(css);
  const globalColor = /\.gongde-pop[\s\S]{0,240}color:\s*#9A6B00/i.test(css);
  await ctx.close();
  return {
    pass: pops.length === 1 && pops[0].duration === '0.35s' && pops[0].aria === 'true'
      && pops[0].text === '功德+1' && fishCountOf(status) === 1 && after === 0
      && hasReduceRule && globalColor && errs.length === 0,
    expect: 'reducedMotion:reduce 下动画缩到 0.35s 且仍触发 animationend 自删；飘字 aria-hidden、计数由 p[role=status] 正常播报；CSS 兜底与暖金棕色在 site.css 全局',
    actual: { pops, status, after, hasReduceRule, globalColor, errors: errs.slice(0, 3),
      note: '用 Playwright context 原生 reducedMotion，不复用执行记录里的手工 emulateMedia' },
  };
});


ft('FT-62', 'woodfish', 'C-48/C-49 改动清单静态落地 + FISH-02 数量常量双份一致性', async () => {
  const js = readSrc('jtjsym/jtjsym/wwwroot/js/woodfish.js');
  const css = readSrc('jtjsym/jtjsym/wwwroot/css/site.css');
  const razor = readSrc('jtjsym/jtjsym/Pages/MyPage/Counter.razor');
  const fish = readSrc('tools/e2e/tests/nav_fish.spec.mjs');
  const smoke = readSrc('tools/e2e/tests/smoke.spec.mjs');
  const pkg = JSON.parse(readSrc('tools/e2e/package.json'));
  // P-158：CI 只 clone 代码仓，文档根不在（`1设计文档/` 不入库）⇒ 这三份读不到。
  // 它们只喂下面 `facts`（本来就"只登记不判"），所以缺席时留空并在 actual 里显式标记，
  // 不把这条用例变成"只有作者机器能过"的闸。判据侧（checks）一个字都不依赖文档。
  const hasDocs = existsDoc('1代码结构与更新记录/更新记录.md');
  const doc = hasDocs ? readDoc('2过程设计文件/202611/29-开发文档-电子木鱼功德飘字与按钮布局-v2.0.md') : '';
  const status = hasDocs ? readDoc('1代码结构与更新记录/夜游桃花源网站技术栈与代码结构现状.md') : '';
  const log = hasDocs ? readDoc('1代码结构与更新记录/更新记录.md') : '';
  const checks = {
    '1 woodfish.js 新建 + register/unregister/spawn': /export function register/.test(js) && /export function unregister/.test(js) && /function spawn/.test(js),
    '2 site.css 全局 .gongde-pop + keyframes': /\.gongde-pop\s*\{/.test(css) && /@keyframes gongde-rise/.test(css),
    '3 Counter.razor IAsyncDisposable + 生命周期': /@implements IAsyncDisposable/.test(razor) && /OnAfterRenderAsync/.test(razor) && /DisposeAsync/.test(razor),
    '4 muyu-stage 包裹 + touch-action': /class="muyu-stage"/.test(razor) && /touch-action:\s*manipulation/.test(razor),
    '5 四向装饰 muyu-row + 26px 对齐': /class="muyu-row"/.test(razor) && /height:\s*26px/.test(razor),
    '6 FISH-08/09/10 追加在 nav_fish': /FISH-08/.test(fish) && /FISH-09/.test(fish) && /FISH-10/.test(fish),
    '7 不新建 d29 spec': !fs.existsSync(path.join(ROOT, 'tools/e2e/tests/d29_gongde.spec.mjs')),
    'FISH-02 两处数量常量均为 4': /deco\.n === 4/.test(fish) && /===\s*4/.test(smoke),
    'test:pr 白名单含 FISH-': /FISH-/.test(pkg.scripts['test:pr'] || ''),
  };
  const missing = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
  const facts = {
    docSaysC40: /C-40/.test(doc), docSaysV129: /v1\.28 → v1\.29|v1\.29/.test(doc),
    actualVersion: (/> 版本：(v[\d.]+)/.exec(status) || [])[1] ?? null,
    logHasC48: /C-48/.test(log.slice(0, 4000)), logHasC49: /C-49/.test(log.slice(0, 4000)),
    logHashBackfilled: /`[0-9a-f]{7}`/.test(log.slice(0, 1200)),
    docStatusLine: (doc.split('\n').find(l => /状态：/.test(l)) || '').trim().slice(0, 80),
  };
  return {
    pass: missing.length === 0,
    expect: '《29》v2.0 §4 的 6 项必改 + §5.1「不新建 d29 spec」全部落地；README 警示的 FISH-02 数量常量在 nav_fish/smoke 两处一致；新用例编号自动进 PR 子集',
    actual: { checks, missing, facts, docMissing: !hasDocs,
      note: 'facts 只登记不判：《29》v2.0 §7 写 C-40 / v1.28→v1.29，实际落地为 C-48/C-49 / v1.30（中间《28》批次已占 C-40~C-47），属检视文档编号过时' },
  };
});
