// 路由 / 标题 / 备案 / 横向溢出（跨全站）
// C-83 起从根入口 `functiontest.mjs` 迁至 `cases/meta/`（group 由批次名 `本轮`/`R`/`H`/`静态`/`全站`
// 统一改为 `meta`）。这些用例测的不是任何一局游戏，而是**工程本身**：
// 路由与备案、源码静态事实、CI 覆盖、台账与提交的同步、套件自己还在不在。
// 放在 9 个功能域里任何一个都会给读代码的人错误暗示，故独立成第 10 个域（详见《49》§3.2）。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ft, CASES, DISCOVERED, getBase } from '../../runner/index.mjs';
import { fresh, open, sleep } from '../../runner/browser.mjs';
import { existsSrc, existsDoc, readSrc, readDoc, ROOT, TEST_ROOT, DOC_ROOT, gitOut, listTestFiles } from '../../runner/static.mjs';


ft('FT-14', 'meta', '320px 全部路由横向溢出', async browser => {
  const { ctx, page, errs } = await fresh(browser, { width: 320, height: 568 });
  const rows = [];
  for (const p of ['/', '/counter', '/loveTime', '/game_2048', '/tetris', '/minesweeper', '/llkcalendar', '/lianliankan', '/coding_place', '/planetwar']) {
    await open(page, p, 800);
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    rows.push({ path: p, ...m, overflow: m.sw > m.cw });
  }
  await ctx.close();
  return { pass: rows.every(r => !r.overflow), expect: '全部路由在 320px 下无横向溢出（含 H-018 的 /llkcalendar）', actual: { rows, errors: errs.slice(0, 3) } };
});


ft('FT-15', 'meta', '路由 / 标题 / 备案链接 / 控制台异常', async browser => {
  const { ctx, page, errs } = await fresh(browser);
  const rows = [];
  for (const p of ['/', '/counter', '/loveTime', '/game_2048', '/tetris', '/minesweeper', '/llkcalendar', '/lianliankan', '/coding_place', '/planetwar', '/abc123']) {
    const resp = await page.goto(p, { waitUntil: 'domcontentloaded' });
    await sleep(420);
    rows.push({ path: p, status: resp?.status(), title: await page.title(), h1: (await page.textContent('h1').catch(() => ''))?.trim().slice(0, 24) });
  }
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await sleep(500);
  const footer = await page.evaluate(() => {
    const a = [...document.querySelectorAll('a')].find(x => (x.textContent || '').includes('ICP'));
    return a ? { href: a.getAttribute('href'), text: a.textContent.trim() } : null;
  });
  await ctx.close();
  const bad = rows.filter(r => r.status !== 200 || !r.title);
  return {
    pass: bad.length === 0 && errs.length === 0,
    expect: '9 条路径全 200 且标题非空；控制台无未处理异常',
    actual: { rows, footer, errors: errs.slice(0, 5) },
    // P-161：原 `kind:'observe'` 升级为闸。判的是 HTTP 状态码与标题非空，是确定性事实，
    // 不受抖动影响；它长期 observe 意味着"9 条路由能不能打开"这件事从来没进过退出码。
  };
});
