// 样式域静态巡检（原「H / H-004」组，C-91 迁入）
// 编号：FT-34
// 来源：2026-11-17 批 C 域迁移（C-84~C-91，《49》§3）。用例体逐字搬迁，只改两处：
//   group 由批次名改为所在域目录名（FT-66 要求）、BASE 常量改为 getBase()（--base 仍由根入口 setBase）。

import { ft } from '../../runner/index.mjs';
import { fresh, open } from '../../runner/browser.mjs';
import { readSrc } from '../../runner/static.mjs';


ft('FT-34', 'meta', 'H-004/005/010 样式域清理：选择器清零、编码、全局色规则与文本色抽查', async browser => {
  const css = readSrc('jtjsym/jtjsym/wwwroot/css/site.css');
  const counter = readSrc('jtjsym/jtjsym/Pages/MyPage/Counter.razor');
  const specs = ['nav_fish', 'code_nf', 'smoke', 'd15_home_fluent']
    .map(n => readSrc(`tools/e2e/tests/${n}.spec.mjs`)).join('\n');
  const editor = readSrc('.editorconfig');
  const facts = {
    btnPrimaryInCounter: (counter.match(/\.btn-primary/g) || []).length,
    btnPrimaryInSiteCss: (css.match(/\.btn-primary/g) || []).length,
    btnPrimaryInSpecs: (specs.match(/\.btn-primary/g) || []).length,
    muyuBtnInCounter: (counter.match(/\.muyu-btn/g) || []).length,
    muyuBtnClassInMarkup: /class="muyu-btn"/.test(counter),
    muyuBtnActivePresent: /\.muyu-btn:active/.test(counter),
    globalDivColorRule: /div\s*\{[^}]*color\s*:/.test(css),
    garbledLines: css.split('\n').filter(l => /[\u00c0-\u00ff]{3,}/.test(l)).length,
    editorconfigInlineHash: editor.split('\n').filter(l => /^\s*[\w.*]+\s*=\s*[^#]*#/.test(l)).length,
  };
  const colors = [];
  for (const route of ['/', '/counter', '/loveTime', '/game_2048', '/tetris', '/minesweeper', '/lianliankan', '/coding_place']) {
    const { ctx, page } = await fresh(browser);
    await open(page, route, 700);
    colors.push(await page.evaluate(() => {
      const body = getComputedStyle(document.body).color;
      const nodes = [...document.querySelectorAll('body *')]
        .filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()));
      const uniq = [...new Set(nodes.slice(0, 120).map(e => getComputedStyle(e).color))];
      return { route: location.pathname, bodyColor: body, textNodes: nodes.length, distinctColors: uniq.length,
        sample: uniq.slice(0, 6) };
    }));
    await ctx.close();
  }
  const clean = facts.btnPrimaryInCounter === 0 && facts.btnPrimaryInSiteCss === 0
    && facts.btnPrimaryInSpecs === 0 && facts.muyuBtnInCounter >= 2 && facts.muyuBtnClassInMarkup && facts.muyuBtnActivePresent
    && !facts.globalDivColorRule && facts.garbledLines === 0 && facts.editorconfigInlineHash === 0;
  return {
    pass: clean,
    expect: '.btn-primary 全仓清零且 :active 改名到位；site.css 无乱码注释、无全局 div{color}；.editorconfig 无非法行内 # 注释',
    actual: { facts, colors, note: '无改前基线，颜色只做分布抽查（6 路由），不做逐节点 diff' },
  };
});
