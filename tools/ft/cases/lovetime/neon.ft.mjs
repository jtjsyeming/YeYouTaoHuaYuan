// H-026 / C-126：爱情计时器霓虹科技舞台（方案 A）的静态门禁。
// 编号：FT-100
// 定位：本页的样式全部写在 LoveTime.razor 的 <style> 里、site.css 零改动，
//      这类"改样式不动逻辑"的重构最容易在后续小修里被悄悄改坏（少一段、少一个类、样式漂回 site.css），
//      而 e2e 的 LT-33 只能看见渲染结果，看不到"结构契约"本身。故这里守源码事实。
//
// ⚠ 剥注释是必需的：本文件要查的关键词（lt-stage / timer timer-display / prefers-reduced-motion）
//   在实现文件的注释里本身就出现过，不剥注释等于让注释替我满足判据（本仓库反复踩过的假绿）。

import { ft } from '../../runner/index.mjs';
import { readSrc } from '../../runner/static.mjs';

const RAZOR = 'jtjsym/jtjsym/Pages/MyPage/LoveTime.razor';
const SITE_CSS = 'jtjsym/jtjsym/wwwroot/css/site.css';

/** 剥掉 razor 的 @* *@ 注释、CSS 块注释、以及行注释（CSS 里 content: "// " 的行不受影响：判据不查它）。 */
const stripRazor = src => src
  .replace(/@\*[\s\S]*?\*@/g, '')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .split('\n')
  .map(l => l.replace(/\/\/.*$/, ''))
  .join('\n');

const count = (s, needle) => s.split(needle).length - 1;

ft('FT-100', 'lovetime', '霓虹舞台结构契约：3 个主行可解析、样式不外溢、间距锚点带前导空格（H-026 / C-126）', async () => {
  const src = stripRazor(readSrc(RAZOR));
  const css = stripRazor(readSrc(SITE_CSS));

  // ① 主行仍恰 3 个，且仍是「一个 div 里同时挂 timer 与 timer-display」
  const mainRows = count(src, 'class="timer timer-display"');

  // ② 主行三段拆开后，textContent 要能拼回原来的「N 天, H 小时, M 分钟, S 秒」。
  //    拼接点在 .lt-sep：它必须自带「前导空格 + 天 + 逗号 + 空格」，缺前导空格 parseTimer 仍能过（正则 \s*），
  //    但视觉上会贴到天数上；这里把"看起来对"也钉住。
  const sepAnchor = count(src, 'class="lt-sep"> 天, </span>');

  // ③ 数字段与钟段各 3 个
  const days = count(src, 'class="lt-days"');
  const clock = count(src, 'class="lt-clock"');

  // ④ 卡片化后每张卡都有扫描线与 HUD 括号（括号是 CSS 伪元素，判据只查扫描线这一处真实节点）
  const cards = count(src, 'class="lt-card"');
  const scans = count(src, 'class="lt-scan"');

  // ⑤ 窄屏断点必须仍在 razor 内（@@ 是 razor 的转义写法；这里查源码字面量，故写 @@media 的两段）
  const narrow = count(src, '@@media (max-width: 520px)');
  const reduced = count(src, 'prefers-reduced-motion');
  const stage = count(src, 'class="lt-stage"');

  // ⑥ 模型拆段但完整串仍要赋值（FT/其他引用零涟漪的前提）
  const hasClockRest = /ClockRest/.test(src);
  const elapsedAssigned = /info\.ElapsedTime\s*=/.test(src);
  const clockRestAssigned = /info\.ClockRest\s*=/.test(src);

  // ⑦ 样式不许外溢到 site.css：本方案的硬约定是"全部写在 razor 内"，site.css 里出现 lt- 前缀即回潮
  const leakedToSiteCss = /\.lt-/.test(css);

  const pass = mainRows === 3 && sepAnchor === 3 && days === 3 && clock === 3
    && cards === 3 && scans === 3 && narrow >= 1 && reduced >= 1 && stage === 1
    && hasClockRest && elapsedAssigned && clockRestAssigned && !leakedToSiteCss;

  return {
    pass,
    kind: 'pass',
    expect: '主行 3 个且 textContent 可解析、lt-days/lt-sep/lt-clock 各 3、3 张卡片各带扫描线、'
      + 'razor 内有 520 断点与 reduced-motion、ElapsedTime 与 ClockRest 都赋值、site.css 无 lt- 规则',
    actual: {
      mainRows, sepAnchor, days, clock, cards, scans, narrow, reduced, stage,
      hasClockRest, elapsedAssigned, clockRestAssigned, leakedToSiteCss,
    },
  };
});
