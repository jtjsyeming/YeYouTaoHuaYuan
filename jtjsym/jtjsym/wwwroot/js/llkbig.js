/**
 * llkbig.js —— 超大模式（《63》C-123）的居中助手。
 *
 * 为什么单独一个模块
 * -----------------
 * 它只在「大图标」开着时才有事可做，纯几何、无状态、不碰盘面；塞进 llkline.js（连线）
 * 或 llkshuffle.js（重排）都会让那两个"纯盘面"模块多背一条与它们无关的职责。
 *
 * 为什么不能只在 CSS 里做
 * ---------------------
 * 510 的盘放进 366 的滚动容器，浏览器默认把 scrollLeft 停在 0 —— 玩家第一眼只看得到左半边。
 * 想要"居中"必须读一次 scrollWidth/clientWidth 再写 scrollLeft，CSS 没有这个能力。
 *
 * ⚠ 调用时机是硬约束：Blazor 的 StateHasChanged() 只**排队**重画，调用它的当下 DOM 里
 *   还没有 .llk-big-wrap / 510px 的 stage，此时 center() 读到的是旧宽度、算出 0 偏移。
 *   页面侧的做法是 StateHasChanged() 之后 await 一次模块调用（跨进程往返本身就让出了一帧），
 *   而不是在同一个同步块里连着做。
 */

/**
 * 把横向滚动条居中，返回写入后的 scrollLeft（e2e 拿它当"居中生效"的直接判据）。
 * @param {string} sel 滚动容器的选择器（页面传 '.llk-big-wrap'）
 * @returns {number} 实际 scrollLeft；找不到容器时返回 -1（不是 0 —— 0 是"已居中"的合法值之一）
 */
export function center(sel) {
    const el = document.querySelector(sel);
    if (!el) return -1;
    const target = Math.max(0, (el.scrollWidth - el.clientWidth) / 2);
    el.scrollLeft = target;
    return el.scrollLeft;
}
