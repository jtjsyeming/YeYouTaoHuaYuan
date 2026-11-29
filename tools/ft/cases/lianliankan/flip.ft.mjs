// C-80（H-017）重排是「打乱重排」：贴角死局档恢复后 FLIP 让恰好 2 格从旧位滑到新位。
// 三条反证判据：① 只认 script 动画（成片的 is-gone 格各自带两条 CSSTransition，数 transform 会恒绿）；
// ② 恰好 2 格（写 ≥2 时「只有一个方块在飞」照样绿）；③ 两段位移互为相反数（一次互换 = 互为 from/to）。
// 窗口 600ms 且恢复段 reload 后立刻启动 —— 绝不能 sleep 掉窗口，用页面内一次 evaluate 轮询稳定态。
import { ft } from '../../runner/index.mjs';
import { fresh, waitStable } from '../../runner/browser.mjs';
import { LLK_SEEN, LLK_SESSION, llkCellsWith, llkSessionPayload } from '../../fixtures/llk.mjs';

// v2.7（H-023）：20 行 × 16 列，行主序下标用 `r * 16 + c`。
// 贴角 2×2 交错在 320 格盘上仍是死局：多出来的空位只在盘外，而这两对的四条边都被同层格堵死。
const idx = (r, c) => r * 16 + c;

// waitStable 把空数组 [] 当真值 ⇒ 必须先把「抓到 2 格」写进谓词，否则 13ms 就返回空串假红。
const flipWhenTwo = () => {
  const detail = (() => {
    const isScript = a =>
      typeof Animation !== 'undefined' && a instanceof Animation &&
      !(typeof CSSTransition !== 'undefined' && a instanceof CSSTransition) &&
      !(typeof CSSAnimation !== 'undefined' && a instanceof CSSAnimation);
    const hasTransform = a =>
      isScript(a) && (a.effect?.getKeyframes?.() ?? []).some(k => 'transform' in k);
    return [...document.querySelectorAll('.llk-cell')]
      .filter(el => el.getAnimations().some(hasTransform))
      .map(el => {
        const a = el.getAnimations().find(hasTransform);
        const first = (a.effect?.getKeyframes?.() ?? [])[0]?.transform ?? '';
        const m = /translate\(([-\d.]+)(?:px)?,\s*([-\d.]+)(?:px)?\)/.exec(first);
        return {
          idx: Number(el.dataset.idx),
          dx: m ? Number(m[1]) : null,
          dy: m ? Number(m[2]) : null,
          fly: el.classList.contains('is-shuffle-fly'),
          // P-078 / C-82：顺手读渲染值，把 `.is-shuffle-fly { z-index: 2 }` 也纳入守卫。
          // 同一批格、同一个 600ms 窗口 —— 独立开一条 FT-90 只会把这份探针复制第二份
          //（《47》的教训：同一问题两套判据是缺陷温床），且要多付一次导航 + 窗口约 3s。
          z: getComputedStyle(el).zIndex,
        };
      })
      .sort((a, b) => a.idx - b.idx);
  })();
  return detail.length >= 2 ? detail : null;
};

ft('FT-88', 'lianliankan', '重排打乱_恰好两格飞行且位移互为相反数', async (browser, ctx) => {
  const { ctx: bctx, page, errs } = await fresh(browser);
  try {
    // 先走一遍规则遮罩写 rulesSeen，否则注入档 reload 后遮罩又弹出来
    await page.goto(ctx.base + '/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => localStorage.setItem('jtjsym.llk.rulesSeen', '1'));
    const cells = llkCellsWith([
      [idx(0, 0), 1], [idx(0, 1), 2], [idx(1, 0), 2], [idx(1, 1), 1],
    ]);
    await page.evaluate(([k, v]) => sessionStorage.setItem(k, v),
      [LLK_SESSION, llkSessionPayload(cells, 5)]);
    // 不能用 openWithStorage：它内含 900ms settle，会把 600ms 动画窗口整个睡过去
    await page.goto(ctx.base + '/lianliankan', { waitUntil: 'domcontentloaded' });

    const flip = await waitStable(page, flipWhenTwo,
      { timeout: 5000, interval: 10 });
    const flying = flip.value ?? [];
    const exactlyTwo = flying.length === 2;
    const allFly = flying.every(f => f.fly);
    const nonzero = flying.every(f => f.dx !== null && (f.dx !== 0 || f.dy !== 0));
    // 飞行格必须压在别的格上面：DOM 先后决定同层绘制顺序，往"索引更大"的方向飞会被目标格吃掉一段。
    const zOk = exactlyTwo && flying.every(f => f.z === '2');
    const opposite = exactlyTwo
      && Math.abs(flying[0].dx + flying[1].dx) <= 1
      && Math.abs(flying[0].dy + flying[1].dy) <= 1;

    const pass = flip.ok && exactlyTwo && allFly && nonzero && opposite && zOk && errs.length === 0;
    return {
      pass,
      expect: '死局重排时两张牌从各自旧位置滑向对方新位置，正好两格在动、方向相反、飞行中 z-index=2（不被目标格遮挡），不是原地闪一下',
      actual: { flying, flipMs: flip.ms, exactlyTwo, allFly, nonzero, opposite, zOk, errors: errs.slice(0, 3) },
    };
  } finally { await bctx.close(); }
});
