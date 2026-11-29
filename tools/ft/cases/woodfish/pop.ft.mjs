// 电子木鱼功德飘字（原「第 7 轮 C-48」组，C-89 迁入）：键盘回退 / 零往返 / 生命周期 / 预渲染与 404 降级
// 编号：FT-56 / FT-57 / FT-58 / FT-59
// 来源：2026-11-17 批 C 域迁移（C-84~C-91，《49》§3）。用例体逐字搬迁，只改两处：
//   group 由批次名改为所在域目录名（FT-66 要求）、BASE 常量改为 getBase()（--base 仍由根入口 setBase）。

import { ft, getBase } from '../../runner/index.mjs';
import { fishCountOf, fishStatus, fresh, open, sleep } from '../../runner/browser.mjs';
import { FISH, fishPops } from './lib-muyu.mjs';


ft('FT-56', 'woodfish', 'C-48 键盘激活回退：detail=0 的飘字必须落在按钮盒中心而非视口左上角', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  await open(page, getBase() + '/counter', 1300);
  const center = await page.locator(FISH).evaluate(el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const btn = page.locator(FISH);
  await btn.focus();
  await page.keyboard.press('Enter');
  await sleep(90);
  const afterEnter = await fishPops(page);
  // 合成一个 detail=0 / clientX=clientY=0 的 click，直接压回退分支的边界
  await page.evaluate(sel => document.querySelector(sel).dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, detail: 0, clientX: 0, clientY: 0 })), FISH);
  await sleep(90);
  const afterSynthetic = await fishPops(page);
  const near = p => p && Number.isFinite(p.left) && Number.isFinite(p.top)
    && Math.abs(p.left - center.x) <= 20 && Math.abs(p.top - center.y) <= 20
    && p.left > 40 && p.top > 40;
  const a = afterEnter.at(-1), b = afterSynthetic.at(-1);
  const status = await fishStatus(page);
  await ctx.close();
  return {
    pass: afterEnter.length === 1 && afterSynthetic.length === 2 && near(a) && near(b)
      && a.text === '功德+1' && a.aria === 'true' && b.aria === 'true',
    expect: 'Enter 与合成 detail=0 点击各产生 1 个飘字，落点须贴按钮中心（±20px 抖动容差），不得是 (0,0)；aria-hidden 均为 true',
    actual: { center, afterEnter, afterSynthetic, status, errors: errs.slice(0, 3),
      note: '《29》v2.0 §5.2 明确「键盘分支建议放 Test/functiontest.mjs 或手工验证」——本条即该槽位的实现；e2e 的 Playwright click 恒 detail=1，永远走不到回退分支' },
  };
});


ft('FT-57', 'woodfish', 'C-48 视觉零往返：同一 tick 连点 20 次应产生 20 个飘字并在动画结束后清零', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  await open(page, getBase() + '/counter', 1300);
  const peak = await page.evaluate(sel => {
    const el = document.querySelector(sel), r = el.getBoundingClientRect();
    for (let i = 0; i < 20; i++) el.dispatchEvent(new MouseEvent('click', {
      bubbles: true, cancelable: true, detail: 1,
      clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
    return [...document.querySelectorAll('.gongde-pop')].map(e => ({ left: e.style.left, top: e.style.top, text: e.textContent }));
  }, FISH);
  await sleep(1700);
  const after = await fishPops(page);
  const distinctLeft = new Set(peak.map(p => p.left)).size;
  const serverCount = await fishStatus(page);
  await ctx.close();
  return {
    pass: peak.length === 20 && after.length === 0 && distinctLeft >= 10 && errs.filter(e => e.startsWith('pageerror')).length === 0,
    expect: '客户端委托在同一 tick 建满 20 个节点（不依赖 SignalR 往返、不合并、不重复绑定）；±14px 抖动使落点分散；1.7s 后 animationend 全部自删',
    actual: { peak: peak.length, after: after.length, distinctLeft, sample: peak.slice(0, 3),
      serverCount, errors: errs.slice(0, 3),
      note: 'serverCount 只登记不判：20 个上行 click 在 Blazor Server 里可能被批量合并，正是「视觉本地 / 计数服务端」解耦的体现' },
  };
});


ft('FT-58', 'woodfish', 'C-48 生命周期：组件 <style> 消失后飘字仍自删；重复 register 不会一次点击出两个', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  await open(page, getBase() + '/counter', 1300);
  await page.locator(FISH).click();
  await sleep(80);
  const before = await fishPops(page);
  // 模拟「组件被销毁、组件内 <style> 被摘掉」：只留 body 上的飘字节点
  const removed = await page.evaluate(() => {
    let n = 0;
    for (const s of [...document.querySelectorAll('style')]) {
      if (s.textContent && s.textContent.includes('muyu-stage')) { s.remove(); n++; }
    }
    return n;
  });
  const styled = await fishPops(page);
  await sleep(1650);
  const afterAnim = await fishPops(page);
  // 同一 document 内重复 register，验证幂等护栏
  const reReg = await page.evaluate(async () => {
    try { const m = await import('/js/woodfish.js'); m.register(); m.register(); return 'ok'; }
    catch (e) { return String(e).slice(0, 120); }
  });
  await page.locator(FISH).click({ position: { x: 24, y: 24 } }).catch(() => {});
  await sleep(80);
  const afterReReg = await fishPops(page);
  // 整页导航回来，确认新 document 只绑一次
  await open(page, getBase() + '/tetris', 700);
  await open(page, getBase() + '/counter', 1200);
  await page.locator(FISH).click();
  await sleep(80);
  const afterNav = await fishPops(page);
  await ctx.close();
  return {
    pass: before.length === 1 && removed >= 1 && styled.length === 1
      && styled[0].position === 'fixed' && styled[0].duration === '1.1s'
      && afterAnim.length === 0 && reReg === 'ok' && afterReReg.length === 1 && afterNav.length === 1
      && errs.filter(e => e.startsWith('pageerror')).length === 0,
    expect: 'CSS 必须来自全局 site.css：摘掉组件 <style> 后飘字仍是 fixed/1.1s 且能自删；register 幂等（重复调用与跨页重建都只出 1 个飘字）',
    actual: { before: before.length, removedStyleTags: removed, styled, afterAnim: afterAnim.length,
      reReg, afterReReg: afterReReg.length, afterNav: afterNav.length, errors: errs.slice(0, 4),
      note: '对应《29》§6「切页残留孤儿节点」与 §2.2「幂等 register」两项风险，实施方执行记录只做了描述性验证' },
  };
});


ft('FT-59', 'woodfish', 'C-48 预渲染无飘字、模块只 import 一次、404 时降级为纯计数', async browser => {
  const preHtml = await (await fetch(getBase() + '/counter')).text();
  const prerenderPops = (preHtml.match(/class="gongde-pop"/g) || []).length;
  const { ctx, page, errs } = await fresh(browser);
  const imports = [];
  page.on('request', r => { if (/\/js\/woodfish\.js/.test(r.url())) imports.push(r.url()); });
  await open(page, getBase() + '/counter', 1300);
  await page.locator(FISH).click();
  await sleep(100);
  const normalPops = (await fishPops(page)).length;
  await ctx.close();

  const bad = await browser.newContext({ viewport: { width: 1280, height: 800 }, baseURL: getBase() });
  const badPage = await bad.newPage();
  const badErrs = [];
  badPage.on('pageerror', e => badErrs.push(e.message));
  await badPage.route('**/js/woodfish.js', r => r.fulfill({ status: 404, body: 'not found' }));
  await open(badPage, getBase() + '/counter', 1300);
  await badPage.locator(FISH).click();
  await sleep(350);
  const degraded = { status: await fishStatus(badPage), pops: (await fishPops(badPage)).length, pageErrors: badErrs.length };
  await bad.close();
  return {
    pass: prerenderPops === 0 && imports.length === 1 && normalPops === 1
      && fishCountOf(degraded.status) === 1 && degraded.pops === 0 && degraded.pageErrors === 0,
    expect: 'ServerPrerendered 首屏 HTML 不应含飘字；firstRender 只 import 一次模块；woodfish.js 404 时 Blazor 不崩、计数照常、无飘字',
    actual: { prerenderPops, importCount: imports.length, imports, normalPops, degraded,
      note: '不复用 FISH-09 ③ 的 404 判据：本条额外统计模块请求次数，用于证伪「预渲染双执行 / 重复绑定」' },
  };
});
