// H-027 / C-127：连连看霓虹 HUD 的结构契约（《66》方案 A 落地后的静态门禁）。
// 编号：FT-101
//
// 为什么需要一条静态用例：本批"只动颜色与伪元素"，e2e 的 LL-64 只能看见**渲染结果**，
// 看不见"四个伪元素挂在哪个元素上"这类结构事实。而 E3 的教训恰恰是结构性的：
// 括号挂 stage ⇒ 桌面离盘 229px；扫描线挂 wrap ⇒ 超大模式右侧 144px 没有线（与 P-170 同一机制）。
// 结构一旦被悄悄挪回去，e2e 只有在"恰好截到那一刻"时才看得出差别。
//
// ⚠ 必须剥注释：本文件要查的选择器名（.llk-board::after / prefers-reduced-motion）在实现文件的
//   注释里本来就出现过，不剥注释等于让注释替我满足判据（本仓库反复踩过的假绿）。
// ⚠ 判 `--c:` / `--r:` 时只查**样式块内**：标记里的 `style="--c:…"` 是 320 格位结构锚（LL-01 数它），
//   在标记里出现是**必须**的；样式块里出现定义才是事故（那会让 LL-01 数成 321）。

import { ft } from '../../runner/index.mjs';
import { readSrc } from '../../runner/static.mjs';

const RAZOR = 'jtjsym/jtjsym/Pages/MyPage/LianLianKan.razor';
const JS = 'jtjsym/jtjsym/wwwroot/js/llkline.js';
const SITE_CSS = 'jtjsym/jtjsym/wwwroot/css/site.css';

// P-188（《75》）：site.css 里允许出现 `.llk-` 类名的**唯一在册作用域**。
//   第 ⑧ 条原写 `/\.llk-/`，用**命名前缀**近似"HUD 归属"——C-131 的中文重连遮罩
//   （`.llk-reconnect-*`）是全站 UI、名字带 llk- 只是历史命名，却在 `2ddf871` 上把门禁判红。
//   新增一项必须写 why；不在册 = 外溢；在册的活性由第 ⑪ 条反向守。
const LLK_SITE_SCOPES = [
  { root: '#components-reconnect-modal', why: 'C-131 中文重连遮罩（全站 UI，非 HUD；类名 llk-reconnect-* 仅历史命名）' },
];

/** 剥掉 razor 的 @* *@ 注释、CSS 块注释、行注释（与 FT-100 同一套）。 */
const stripRazor = src => src
  .replace(/@\*[\s\S]*?\*@/g, '')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .split('\n')
  .map(l => l.replace(/\/\/.*$/, ''))
  .join('\n');

const count = (s, needle) => s.split(needle).length - 1;

/** 取文中某个 `@media (...)` 块的正文（配平花括号）。`fromEnd` = 从后往前找。找不到返回空串。 */
const blockOf = (s, header, fromEnd = false) => {
  const i = fromEnd ? s.lastIndexOf(header) : s.indexOf(header);
  if (i < 0) return '';
  const open = s.indexOf('{', i + header.length - 1);
  if (open < 0) return '';
  let depth = 0;
  for (let j = open; j < s.length; j++) {
    if (s[j] === '{') depth++;
    else if (s[j] === '}') { depth--; if (depth === 0) return s.slice(open + 1, j); }
  }
  return '';
};

/** 收集 css 中含 `.llk-` 的规则选择器（去重、空白归一），并分出「在册作用域内 / 外」。
 *  ⚠ 起点用 `}` / `{` / `;` 回溯，**不许按行**：site.css:79~80、82~83 的遮罩规则选择器跨两行
 *    且是逗号双选择器，按行取会把第二条选择器切掉半截（切掉的半截恰是 `#components-reconnect-modal`）。 */
const llkRules = css => {
  const sels = [];
  for (let i = css.indexOf('.llk-'); i >= 0; i = css.indexOf('.llk-', i + 1)) {
    const start = Math.max(css.lastIndexOf('}', i), css.lastIndexOf('{', i), css.lastIndexOf(';', i)) + 1;
    const brace = css.indexOf('{', i);
    if (brace < 0) continue;
    const sel = css.slice(start, brace).replace(/\s+/g, ' ').trim();
    if (sel && !sels.includes(sel)) sels.push(sel);
  }
  const scoped = sels.filter(s => LLK_SITE_SCOPES.some(x => s.includes(x.root)));
  return { sels, scoped, leaked: sels.filter(s => !LLK_SITE_SCOPES.some(x => s.includes(x.root))) };
};

ft('FT-101', 'lianliankan', '霓虹HUD结构契约：令牌挂容器与标题、四伪元素挂板、结构锚未被污染（H-027 / C-127）', async () => {
  const src = stripRazor(readSrc(RAZOR));
  const js = readSrc(JS);
  const css = stripRazor(readSrc(SITE_CSS));

  // 只取样式块（标记里也有很多我们要判的关键词，混在一起判会真假难分）
  const styleStart = src.indexOf('<style>');
  const styleEnd = src.indexOf('</style>');
  const style = styleStart >= 0 && styleEnd > styleStart ? src.slice(styleStart, styleEnd) : '';

  // ① 令牌挂「容器 + 标题」这一对（E2）：只挂容器，h1 是兄弟节点、继承不到
  const tokenPair = /\.llk-container,\s*\n\s*\.llk-title\s*\{/.test(style);
  const hasToken = /--nk-bg\s*:/.test(style) && /--nk-cyan\s*:/.test(style);
  // 不许写 :root —— 组件样式块是全局的（《34》§4.3），会漏到 2048 / 扫雷
  const rootLeak = /:root/.test(style);

  // ② 四个伪元素，各自必须挂在对的元素上（E1 + E3）
  const pPanel = count(style, '.llk-container::before');
  const pGrid = count(style, '.llk-container::after');
  const pBracket = count(style, '.llk-board::before');
  const pScan = count(style, '.llk-board::after');
  // 挂错层的痕迹：stage 与 wrap 上都不许出现伪元素规则
  const onStage = count(style, '.llk-board-stage::before') + count(style, '.llk-board-stage::after');
  const onWrap = count(style, '.llk-board-wrap::before') + count(style, '.llk-board-wrap::after');

  // ③ 整页深色只在本页生效（E6）
  const pageBg = count(style, 'body:has(.llk-container)');

  // ④ 扫描线必须能被 reduced-motion 关掉（常驻动画的兜底）。
  //   ⚠ 文件里有**两个** prefers-reduced-motion 块（原有那个关抖动/呼吸，在前）——
  //     必须从后往前找，否则拿到的是前一个，判据恒 false 而"看起来"写得对。
  const reduced = blockOf(style, 'prefers-reduced-motion: reduce', true);
  const reducedScan = count(reduced, '.llk-board::after') >= 1 && /display:\s*none/.test(reduced);

  // ⑤ 结构锚未被污染：样式块内**不许**出现列/行变量的定义（定义会让 LL-01 数成 321）
  const colDef = (style.match(/(^|[;{}\s])--c\s*:/gm) || []).length;
  const rowDef = (style.match(/(^|[;{}\s])--r\s*:/gm) || []).length;

  // ⑥ 桌面收口四条（E4 + F6）：后三条的触发条件必须与棋盘三档**逐字相同**，否则
  //   "面板按宽给、棋盘按高给"，在 1366×768 这类机器上会出现盘 384、面板 736 的错配。
  //   判法：那三个门槛字符串各出现 **2 次**（棋盘三档一次 + 面板分档一次）——
  //   少一次说明面板那条的门槛被改宽/改窄了，多一次说明有人又加了一档没配对。
  const mqPair = ['960px) and (min-height: 860px', '1040px) and (min-height: 940px', '1440px) and (min-height: 1040px']
    .filter(h => count(style, h) === 2).length;
  // 基础档那条**只有宽度门槛**（它要覆盖的就是"宽够高不够"的机器），必须恰 1 条
  const mqPanelBase = count(style, '@media (min-width: 960px) {');
  const panelMax = ['520px', '628px', '692px', '756px'].filter(v => style.includes(`max-width: ${v}`)).length;

  // ⑦ llkline.js：双色，且常量镜像（ROWS/COLS）与线宽没被动
  const jsStroke = /const STROKE = '#22d3ee';/.test(js);
  const jsHint = /const STROKE_HINT = '#f472b6';/.test(js);
  const jsRows = /const ROWS = 20;/.test(js) && /const COLS = 16;/.test(js);
  const jsWidth = /const WIDTH = 2;/.test(js) && /const DASH = 6;/.test(js);
  const jsOverride = /if \(isHint\) line\.setAttribute\('stroke', STROKE_HINT\);/.test(js);

  // ⑧ 样式不外溢到 site.css（本方案的硬约定：全写在 razor 内）
  //   P-188：锚从"命名前缀"换成"语义作用域"——含 `.llk-` 的规则必须落在 LLK_SITE_SCOPES 内。
  //   键语义**保持原义**（true = 有外溢），故比较方向是 `> 0`：写成 `=== 0` 会把它翻成
  //   "无外溢"，而 pass 里仍是 `!leakToSite`，两者相乘 ⇒ pass 恒 false（实测 EXIT=1）。
  const cssRules = llkRules(css);
  const leakToSite = cssRules.leaked.length > 0;
  // ⑨ 放大镜禁 var fallback（H-029）：与格子的写法同构。
  //   ⚠ 只在**样式块内**找：注释里也出现过同一串，stripRazor 已剥掉。
  //   ⚠ **全量匹配行**逐行判，不能只取第一条 —— 万一将来在放大镜之前多出一条同样用
  //     `--mc` 的 background-position，"取第一条"会锚错对象、放走真正的违规行。
  const magLines = style.split('\n').filter(l => l.includes('background-position') && l.includes('--mc'));
  const magNoFallback = magLines.length > 0
    && magLines.every(l => !/var\(--mc\s*,/.test(l) && !/var\(--mr\s*,/.test(l));

  // ⑩ 放大镜双层背景（H-030）：必须与格子同构——sprite + var(--fb, none) 两层、
  //   两组 size / position（第二层 0 0）。真机（华为内核夜间模式）把单层写法的
  //   background-color 改写成深棕且 sprite 层不画；双层是格子上实证正常的唯一在体结构。
  //   取第一条 .llk-mag 规则（基础档，含背景声明）；取不到块 = 判红（防"删掉即通过"）。
  //   ⚠ match() 返回**数组**，includes 检查的是元素不是子串 —— 必须 [0] 取出字符串（实测踩过）。
  const magBlock = (style.match(/\.llk-mag\s*\{[^}]*\}/) || [''])[0];
  const magTwoLayer = magBlock.includes("url('/Images/llk/faces.png')")
    && /var\(--fb,\s*none\)/.test(magBlock)
    && /,\s*0 0\s*;/.test(magBlock);

  // ⑪ 登记表活性（P-188 反向）：在册作用域必须在 site.css 里**真的**命中含 `.llk-` 的规则。
  //   作用域整段删掉或改名 ⇒ 命中 0 ⇒ 判红（否则登记表会退化成永久豁免，与 RESERVED_EMPTY 死项同类）。
  //   ⚠ 只守"0 条"：删到只剩 1 条仍绿（实测），要保条数需另立编号。
  const scopeLive = cssRules.scoped.length >= 1;


  const pass = tokenPair && hasToken && !rootLeak
    && pPanel >= 1 && pGrid >= 1 && pBracket >= 1 && pScan >= 1
    && onStage === 0 && onWrap === 0
    && pageBg === 1 && reducedScan
    && colDef === 0 && rowDef === 0
    && mqPair === 3 && mqPanelBase === 1 && panelMax === 4
    && jsStroke && jsHint && jsRows && jsWidth && jsOverride && !leakToSite && scopeLive && magNoFallback
    && magTwoLayer;

  return {
    pass,
    kind: pass ? 'pass' : 'fail',
    expect: '令牌挂「容器+标题」且无 :root、四伪元素挂 container/board（stage 与 wrap 上零）、'
      + 'body:has 整页深色恰 1 条、reduced-motion 关扫描线、样式块内无列/行变量定义、'
      + '桌面收口四条（520/628/692/756）且后三条门槛与棋盘档逐字相同、llkline 双色且 ROWS/COLS/WIDTH/DASH 不变、site.css 含 .llk- 的规则全部落在在册作用域（重连遮罩）内且该作用域仍命中（P-188）、放大镜 background-position 不带 var fallback（H-029）、放大镜双层背景与格子同构（H-030）',
    actual: {
      tokenPair, hasToken, rootLeak,
      pPanel, pGrid, pBracket, pScan, onStage, onWrap, pageBg, reducedScan,
      colDef, rowDef, mqPair, mqPanelBase, panelMax,
      jsStroke, jsHint, jsRows, jsWidth, jsOverride, leakToSite, magNoFallback,
      llkLeaked: cssRules.leaked, llkScoped: cssRules.scoped.length, scopeLive,
      magLineCount: magLines.length, magTwoLayer,
    },
  };
});
