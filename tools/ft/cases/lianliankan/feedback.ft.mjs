// C-66（D-30）点错有反馈；C-67（H-015）每局三次提示。
// 判据来源：2026-11-14 交互探针（反馈单行带角色名、提示 3→2→1→0 且高亮一对）。
import { ft } from '../../runner/index.mjs';
import { fresh, openWithStorage, waitStable } from '../../runner/browser.mjs';
import { LLK_SEEN } from '../../fixtures/llk.mjs';

// ⚠ v2.7（H-023）起必须按 `data-face` 过滤：320 个格位里只有 134~216 格有方块，
//   其余是空位与黑块 —— **都没有 data-face**，也不可点（空位带 `.is-gone`，点它 30s 超时）。
//   过滤前 `.slice(0,12)` 取到的第 0 格就是空位，FT-72 首跑就是这么超时的。
const firstFaces = page => page.evaluate(() => [...document.querySelectorAll('.llk-cell[data-face]')]
  .slice(0, 24)
  .map(c => ({ i: Number(c.getAttribute('data-idx')), f: c.getAttribute('data-face') })));

ft('FT-72', 'lianliankan', '点错不同图案_反馈槽_只出一行且带角色名', async (browser, ctx) => {
  const { ctx: bctx, page, errs } = await fresh(browser);
  try {
    await openWithStorage(page, ctx.base, '/lianliankan', LLK_SEEN, 900);
    const faces = await firstFaces(page);
    const other = faces.find(x => x.f !== faces[0].f);
    if (!other) return { pass: false, expect: '点两张不同图案应给出一行反馈', actual: { reason: '前 24 个有方块的格未找到不同图案', faces } };
    const i1 = faces[0].i;
    const i2 = other.i;
    await page.locator(`[data-idx="${i1}"]`).click();
    await waitStable(page, () => document.querySelectorAll('.is-selected').length === 1 ? true : null,
      { timeout: 6000, interval: 50 });
    await page.locator(`[data-idx="${i2}"]`).click();
    const fb = await waitStable(page, () => {
      const r = [...document.querySelectorAll('[role=status]')].map(x => x.textContent.trim());
      return r.length === 1 && /图案不同/.test(r[0]) ? r[0] : null;
    }, { timeout: 8000, interval: 50 });
    const after = await page.evaluate(() => ({
      tips: document.querySelectorAll('.session-tip').length,
      shake: document.querySelectorAll('.is-shake').length,
      selected: document.querySelectorAll('.is-selected').length,
    }));
    const pass = fb.ok && /≠/.test(fb.value || '') && after.tips === 1
      && after.shake > 0 && errs.length === 0;
    return {
      pass,
      expect: '点两张不同图案后，提示槽只出现一行「图案不同：A ≠ B」，抖动同生同灭，不静默挪走选中',
      actual: { clicked: [i1, i2], faceA: faces[0].f, faceB: other.f, feedback: fb.value,
        feedbackMs: fb.ms, after, errors: errs.slice(0, 3) },
    };
  } finally { await bctx.close(); }
});

ft('FT-73', 'lianliankan', '提示按钮_每局三次_用尽后禁用并高亮一对', async (browser, ctx) => {
  const { ctx: bctx, page, errs } = await fresh(browser);
  try {
    await openWithStorage(page, ctx.base, '/lianliankan', LLK_SEEN, 900);
    const seq = [];
    for (let k = 0; k < 3; k++) {
      const btn = page.locator('.llk-hint-btn');
      if (!await btn.isEnabled()) break;
      const expected = 2 - k;
      await btn.click();
      // 无效锚点反例：轮询「提示 [0-2]」会在第 2 击后立刻命中上一击留下的「提示 2」。
      // 必须锚定「本次点击后应当出现的新值」，用带参 waitForFunction 等它。
      let waited = true;
      try {
        await page.waitForFunction(e =>
          document.querySelector('.llk-hint-btn')?.textContent.trim() === '提示 ' + e,
        expected, { timeout: 8000, polling: 50 });
      } catch { waited = false; }
      const text = await page.evaluate(() =>
        document.querySelector('.llk-hint-btn')?.textContent.trim() ?? null);
      seq.push({ click: k + 1, expected: '提示 ' + expected, text, waited,
        disabled: await btn.isDisabled() });
    }
    const final = await page.evaluate(() => ({
      text: document.querySelector('.llk-hint-btn')?.textContent.trim() ?? null,
      disabled: document.querySelector('.llk-hint-btn')?.disabled ?? null,
      hintCells: document.querySelectorAll('.is-hint').length,
    }));
    const pass = seq.length === 3 && seq.every(x => x.waited)
      && seq.map(x => x.text).join(',') === '提示 2,提示 1,提示 0'
      && final.disabled === true && final.hintCells === 2 && errs.length === 0;
    return {
      pass,
      expect: '提示次数从 3 递减到 0，第三次后按钮禁用，且每次恰好高亮一对可连的格',
      actual: { seq, final, errors: errs.slice(0, 3) },
    };
  } finally { await bctx.close(); }
});
