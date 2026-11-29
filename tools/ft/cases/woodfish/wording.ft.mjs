// C-50 专项：状态行文案改「本次功德：」后的取数解耦与计数语义
// 不复用 tools/e2e 的 FISH-xx 判据；静态事实 + 运行时行为双路取证。
import fs from 'node:fs';
import path from 'node:path';
import { ft } from '../../runner/index.mjs';
import { fresh, open, waitStable, fishStatus, fishCountOf } from '../../runner/browser.mjs';
import { readSrc, ROOT } from '../../runner/static.mjs';
import { WORDING_SAMPLES } from '../../fixtures/archives.mjs';

ft('FT-64', 'woodfish', '状态行文案_改为本次功德后_计数仍准确', async (browser, ctx) => {
  // Arrange：静态事实
  const razor = readSrc('jtjsym/jtjsym/Pages/MyPage/Counter.razor');
  const helpers = readSrc('tools/e2e/tests/helpers.mjs');
  const specDir = path.join(ROOT, 'tools/e2e/tests');
  const specs = fs.readdirSync(specDir)
    .filter(f => f.endsWith('.spec.mjs'))
    .map(f => ({ f, src: fs.readFileSync(path.join(specDir, f), 'utf8') }));
  const legacy = specs.filter(s => /次数:/.test(s.src)).map(s => s.f);
  const labelHits = specs.reduce((n, s) => n + (s.src.match(/本次功德/g) || []).length, 0);
  const samples = WORDING_SAMPLES.map(([text, expected]) => ({ text, expected, got: fishCountOf(text) }));
  const staticOk = razor.includes('本次功德：@knockCount')
    && !/次数:\s*@knockCount/.test(razor)
    && /export function fishCount/.test(helpers)
    && legacy.length === 0
    && samples.every(s => s.got === s.expected);

  // Act：运行时（等条件，不用固定 sleep 判「是否出现」）
  const { ctx: bctx, page, errs } = await fresh(browser);
  let runtime = {};
  try {
    await open(page, ctx.base + '/counter', 900);
    const first = await fishStatus(page);
    await page.locator('fluent-button.muyu-btn').click();
    const one = await waitStable(page, () => {
      const t = document.querySelector('p[role=status]')?.textContent?.trim() || '';
      return /(?<!\d)1$/.test(t) ? t : null;
    }, { timeout: 8000 });
    for (let i = 0; i < 11; i++) await page.locator('fluent-button.muyu-btn').click();
    const twelve = await waitStable(page, () => {
      const t = document.querySelector('p[role=status]')?.textContent?.trim() || '';
      const n = Number((/(\d+)\s*$/.exec(t) || [])[1] ?? -1);
      return n >= 12 ? t : null;
    }, { timeout: 12000 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.Blazor, null, { timeout: 15000 }).catch(() => {});
    const reset = await waitStable(page, () => {
      const t = document.querySelector('p[role=status]')?.textContent?.trim() || '';
      return /^本次功德：0$/.test(t) ? t : null;
    }, { timeout: 8000 });
    runtime = {
      first, afterOne: one.value, afterTwelve: twelve.value, afterReload: reset.value,
      oneOk: one.ok && fishCountOf(one.value) === 1,
      twelveOk: twelve.ok && fishCountOf(twelve.value) === 12,
      reloadOk: reset.ok && /^本次功德：0$/.test(reset.value || ''),
      waitMs: { one: one.ms, twelve: twelve.ms, reset: reset.ms },
      errors: errs.slice(0, 3),
    };
  } finally { await bctx.close(); }

  const pass = staticOk && runtime.oneOk && runtime.twelveOk && runtime.reloadOk && runtime.errors.length === 0;
  return {
    pass,
    expect: '文案改成「本次功德：」后，取数只看行尾数字；点击计数、刷新归零与旧文案兼容都不受影响',
    actual: {
      razorHasNewLabel: razor.includes('本次功德：@knockCount'),
      helperHasFishCount: /export function fishCount/.test(helpers),
      legacyLabelSpecs: legacy, labelHits, samples, staticOk, runtime,
      note: 'labelHits 只登记不判：标签断言留在 FISH-01 前缀与 FISH-07 整串锚定两处，注释里也会出现',
    },
  };
});
