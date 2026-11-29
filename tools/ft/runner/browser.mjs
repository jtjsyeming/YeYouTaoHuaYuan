// 自研功能测试 · 浏览器与页面辅助
// 规范 §3 R4：通用辅助一律放 runner/，用例文件不复制粘贴。
// 规范 §5 C3：等条件不等时长 —— 用 waitStable 轮询到稳定态，禁止固定 sleep 当判据。
import { getBase } from './index.mjs';

export const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function fresh(browser, viewport = { width: 1400, height: 1000 }, init) {
  const ctx = await browser.newContext({ viewport, baseURL: getBase() });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  return { ctx, page, errs };
}

export async function open(page, url, settle = 1400) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.waitForFunction(() => !!window.Blazor, null, { timeout: 15000 }).catch(() => {});
  await sleep(settle);
}

/** 在页面内轮询条件函数；返回 { ok, ms, value }，超时不抛异常，由用例自行判定。
 *  arg 用于把 Node 侧常量传进页面 —— 序列化后的函数拿不到外层闭包，写 `${i}` 会静默 ReferenceError。 */
export async function waitStable(page, predicate, { timeout = 8000, interval = 80, arg = null } = {}) {
  const t0 = Date.now();
  let value = null;
  while (Date.now() - t0 < timeout) {
    value = await page.evaluate(predicate, arg).catch(() => null);
    if (value) return { ok: true, ms: Date.now() - t0, value };
    await sleep(interval);
  }
  return { ok: false, ms: Date.now() - t0, value };
}

export const fishStatus = page =>
  page.evaluate(() => document.querySelector('p[role=status]')?.textContent?.trim() ?? null);

/** 木鱼状态行取数：只认行尾数字，不绑定文案（文案已改过两次）。 */
export const fishCountOf = s => {
  const m = /(\d+)\s*$/.exec((s ?? '').trim());
  return m ? Number(m[1]) : -1;
};

export const pageMetrics = page => page.evaluate(() => ({
  scrollW: document.documentElement.scrollWidth,
  clientW: document.documentElement.clientWidth,
  status: document.querySelector('p[role=status]')?.textContent?.trim() ?? null,
}));

/** 预置浏览器存储后打开目标页（不用 addInitScript，避免每次导航重跑覆盖运行期写入）。
 *  key 前缀 `session:` 表示写 sessionStorage，其余写 localStorage；值为 null 表示删键。 */
export async function openWithStorage(page, base, url, entries, settle = 900) {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.evaluate(items => {
    for (const [k, v] of Object.entries(items)) {
      const isSession = k.startsWith('session:');
      const store = isSession ? sessionStorage : localStorage;
      const key = isSession ? k.slice(8) : k;
      if (v === null) store.removeItem(key);
      else store.setItem(key, String(v));
    }
  }, entries);
  await open(page, base + url, settle);
}
