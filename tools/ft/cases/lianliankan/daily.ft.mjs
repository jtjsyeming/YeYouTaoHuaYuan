// H-014：每日一关同期号全球同盘。
// v2.7（H-023）起：320 个格位，其中 128~130 格铺了方块、24 种头像按对均分、另有 2~22 个黑块。
// 所以「各两张」不再成立，判据换成「每种脸偶数张且在 4~10 张之间」—— 成对闸的用户可见前提。
import { ft } from '../../runner/index.mjs';
import { fresh, open } from '../../runner/browser.mjs';
import { LLK_BOARD } from '../../fixtures/llk.mjs';

// ⚠ 必须按 `data-face` 过滤：黑块与空位都**不输出**该属性（razor 里是 `face > 0 ? … : null`）。
//   不过滤的话 `Number(null)` 会得到 0，于是 `kinds` 变成 25、`cells` 恒 320 ——
//   两条断言都变成"对着恒真值判真"，方块少了也看不出来。
const signature = page => page.evaluate(() => [...document.querySelectorAll('.llk-cell')]
  .map(c => c.getAttribute('data-face'))
  .filter(v => v !== null)
  .map(Number));

ft('FT-71', 'lianliankan', '每日一关_独立上下文_盘面相同且24种头像各4到10张', async (browser, ctx) => {
  const a = await fresh(browser);
  const b = await fresh(browser);
  try {
    await open(a.page, ctx.base + '/lianliankan', 900);
    await open(b.page, ctx.base + '/lianliankan', 900);
    const s1 = await signature(a.page);
    const s2 = await signature(b.page);
    const counts = {};
    s1.forEach(f => { counts[f] = (counts[f] || 0) + 1; });
    const kinds = Object.keys(counts).length;
    const allPairs = Object.values(counts).every(
      n => n % 2 === 0 && n >= LLK_BOARD.perFaceMin && n <= LLK_BOARD.perFaceMax);
    // 方块数不写死：它随月份变（鼠 194 … 鸡 134）。写死等于把今天的点阵钉进用例。
    const pass = s1.length > 0 && s1.length <= LLK_BOARD.cells && s1.length % 2 === 0
      && JSON.stringify(s1) === JSON.stringify(s2)
      && kinds === LLK_BOARD.kinds && allPairs
      && a.errs.length === 0 && b.errs.length === 0;
    return {
      pass,
      expect: '两个互不相关的浏览器上下文打开同一天的关卡，盘面逐格一致，24 种头像各 4~10 张且为偶数',
      actual: {
        blocksA: s1.length, blocksB: s2.length, identical: JSON.stringify(s1) === JSON.stringify(s2),
        headA: s1.slice(0, 12), headB: s2.slice(0, 12), kinds, allPairs,
        counts, errors: [...a.errs, ...b.errs].slice(0, 3),
      },
    };
  } finally { await a.ctx.close(); await b.ctx.close(); }
});
