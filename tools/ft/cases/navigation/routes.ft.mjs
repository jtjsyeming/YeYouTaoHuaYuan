// 路由可达性与布局矩阵（原「H / 迁移 / 本轮」组，C-91 迁入）
// 编号：FT-35 / FT-41 / FT-49
// 来源：2026-11-17 批 C 域迁移（C-84~C-91，《49》§3）。用例体逐字搬迁，只改两处：
//   group 由批次名改为所在域目录名（FT-66 要求）、BASE 常量改为 getBase()（--base 仍由根入口 setBase）。

import { ft, getBase } from '../../runner/index.mjs';
import { fresh, open, sleep } from '../../runner/browser.mjs';
import { readSrc } from '../../runner/static.mjs';
import { TETRIS } from '../../fixtures/layout.mjs';


ft('FT-35', 'navigation', 'H-009 参考答案折叠区：默认收起、答案特征、预渲染 HTML 是否已含答案', async browser => {
  const html = await (await fetch(getBase() + '/coding_place')).text();
  const { ctx, page, errs } = await fresh(browser);
  await open(page, '/coding_place', 800);
  const dom = await page.evaluate(() => {
    const d = document.querySelector('details.code-answer');
    const pre = d?.querySelector('.code-answer-pre');
    return { exists: !!d, openDefault: d?.open ?? null,
      summary: d?.querySelector('summary')?.textContent.trim() ?? null,
      answerLength: pre?.textContent.length ?? 0,
      hasInclude: /#include/.test(pre?.textContent || ''), hasStructTask: /struct\s+Task/.test(pre?.textContent || ''),
      htmlInputs: document.querySelectorAll('input,textarea').length };
  });
  const code = readSrc('jtjsym/jtjsym/Pages/MyPage/CodingPlace.razor');
  const readonlyFields = (code.match(/private readonly string/g) || []).length;
  await ctx.close();
  return {
    pass: dom.exists && dom.openDefault === false && dom.hasInclude && readonlyFields >= 2,
    expect: '折叠区默认收起、summary 存在、答案含 #include；题面与答案两个 C# 字段声明为 readonly',
    actual: { dom, readonlyFields, answerInPrerenderedHtml: /#include/.test(html),
      note: '答案文本在预渲染 HTML 与 DOM 中已存在，折叠只是视觉收起；查看源代码/F12 可绕过（技术要点，不判缺陷）',
      errors: errs.slice(0, 3) },
    // P-161：原 `kind:'info'` 升级为闸。它算出了 pass 却把结论丢进 info 档，
    // 屏幕上打 INFO、退出码 0 —— 这是"跑了不算"的典型。判据读的是 DOM 语义与源码文本，确定性。
  };
});


ft('FT-41', 'navigation', '文档迁出不影响站点运行时：七路由可达且无控制台异常', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  const bad = [];
  page.on('response', r => { if (r.status() >= 400) bad.push({ url: r.url(), status: r.status() }); });
  const routes = ['/', '/counter', '/loveTime', '/game_2048', '/tetris', '/minesweeper', '/lianliankan', '/coding_place'];
  const rows = [];
  for (const r of routes) {
    const resp = await page.goto(getBase() + r, { waitUntil: 'domcontentloaded' });
    await sleep(450);
    rows.push({ route: r, status: resp ? resp.status() : 0,
      hasBlazor: await page.evaluate(() => !!window.Blazor).catch(() => false),
      title: (await page.title().catch(() => '')) || null });
  }
  await ctx.close();
  return {
    pass: rows.every(x => x.status === 200 && x.hasBlazor) && errs.length === 0,
    expect: '文档是纯资产，与 wwwroot/路由无耦合：七页均 200、Blazor 建连、无控制台异常',
    actual: { rows, httpErrors: bad.slice(0, 6), httpErrorCount: bad.length, errors: errs.slice(0, 5) },
  };
});


ft('FT-49', 'navigation', 'P-023 布局边界矩阵：10 档视口纵横溢出与 12px 格子地板', async browser => {
  const vps = [
    { width: 768, height: 1024 }, { width: 700, height: 1000 },
    { width: 700, height: 800 }, { width: 700, height: 700 },
    { width: 700, height: 600 }, { width: 768, height: 500 },
    { width: 740, height: 360 }, { width: 667, height: 375 },
    { width: 844, height: 390 }, { width: 1400, height: 900 },
  ];
  const rows = [];
  for (const vp of vps) {
    const { ctx, page, errs } = await fresh(browser, vp);
    await open(page, '/tetris', 800);
    await page.waitForSelector('.game-canvas', { timeout: 8000 }).catch(() => {});
    const m = await page.evaluate(() => {
      const cell = document.querySelector('.grid-cell');
      const cv = document.querySelector('.game-canvas');
      return {
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
        scrollH: document.documentElement.scrollHeight, innerH: innerHeight,
        cellSize: cell ? getComputedStyle(cell).width : null,
        canvasWidth: cv ? Math.round(cv.getBoundingClientRect().width) : null,
      };
    });
    rows.push({ vp: `${vp.width}×${vp.height}`, ...m, errors: errs.slice(0, 2) });
    await ctx.close();
  }
  const hOver = rows.filter(r => r.scrollH > r.innerH + 1);
  const wOver = rows.filter(r => r.scrollW > r.clientW + 1);
  // 判据变更（第 9 轮）：《28》§1.2 / §9 只登记了 700×600 的 12px 地板滚动；
  // C-52 / D-23 增加「最高分」一行后侧栏 +30px，《31》v2.0 实测另有 3 档进入滚动区。
  // 旧口径「除一档外零溢出」把旧实现的实现细节当回归；改为「溢出只允许出现在这 4 档，且不得超过登记上界」，
  // 仍保留看守力：多一档、或任一档溢出变大，立刻判红。
  // P-071：上界搬到 tools/ft/fixtures/layout.mjs 的 TETRIS.overflowCaps，判据逻辑一字未动。
  const ACCEPTED = TETRIS.overflowCaps;
  const unexpected = rows.filter(r => {
    const over = r.scrollH - r.innerH;
    if (over <= 1) return false;
    const cap = ACCEPTED[r.vp];
    return cap === undefined || over > cap + 1;
  });
  return {
    pass: wOver.length === 0 && unexpected.length === 0,
    expect: '10 档横向零溢出；纵向溢出只出现在 C-52 后已登记的 4 档，且各档不超过登记上界',
    actual: { rows, horizontalOverflow: wOver.map(r => r.vp),
      verticalOverflow: hOver.map(r => `${r.vp}: ${r.scrollH}/${r.innerH}`),
      acceptedCaps: ACCEPTED, unexpected: unexpected.map(r => `${r.vp}: ${r.scrollH}/${r.innerH}`),
      acceptedFloorCase: hOver.some(r => r.vp === '700×600'),
      note: '独立取样（不复用 FT-25 六档 / D14-10 四档）；判据变更见第 9 轮报告 §3' },
  };
});
