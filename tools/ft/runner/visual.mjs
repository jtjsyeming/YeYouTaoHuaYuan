// 自研功能测试 · 渲染可见性（像素级）验证
//
// 为什么必须有这个模块（D-33 / D-39 三轮漏测的根因）：
//   computed style、naturalWidth、data-* 取证字段全都只是**代理指标** —— 它们证明
//   "CSS 声明了图 / 浏览器拉到了字节"，证明不了"屏幕上真的画出了图案"。
//   手机端整盘黑块的三次反馈，FT 全绿而用户全黑，就是只查 DOM 不查屏幕的代价。
//   这里用 Playwright 截真实渲染结果，在页面内用 canvas 解码后采样格子中心像素 ——
//   "有没有图案"从此是一手证据，不再靠推断浏览器行为。
//
// 为什么不用 pngjs / sharp：项目只有 @playwright/test 一个依赖，浏览器原生
// Image + canvas 就能解码 PNG，零新增依赖、零安装步骤（Test/ 本身不入库）。
//
// 规范 §5 C13：涉及"看得见"的用例，像素证据优先于 computed style。
import { getBase } from './index.mjs';

/**
 * 截目标元素的真实渲染，按网格采样每格中心区域，统计颜色数。
 * 纯色块 => colors=1；有图案（sprite 或字牌）=> colors>=2。
 *
 * @param {Page} page
 * @param {string} selector 网格容器（如 '.llk-board'）
 * @param {{cols:number, rows:number, portion:number}} opts portion=采样边长占格子的比例
 * @returns {{width,height,cellW,cellH,colored,total,cells:[{c,r,colors,palette}]}}
 */
export async function sampleGrid(page, selector, { cols = 6, rows = 8, portion = 0.6 } = {}) {
  const buf = await page.locator(selector).screenshot({ animations: 'disabled' });
  const b64 = buf.toString('base64');
  return page.evaluate(async ({ b64, cols, rows, portion }) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const cv = document.createElement('canvas');
    cv.width = img.width;
    cv.height = img.height;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const cw = img.width / cols;
    const ch = img.height / rows;
    const side = Math.max(4, Math.floor(Math.min(cw, ch) * portion));
    const cells = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = Math.floor(c * cw + (cw - side) / 2);
        const y = Math.floor(r * ch + (ch - side) / 2);
        const d = g.getImageData(x, y, side, side).data;
        const pal = new Set();
        for (let i = 0; i < d.length; i += 4) pal.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]);
        cells.push({ c, r, colors: pal.size, palette: [...pal].slice(0, 6) });
      }
    }
    return {
      width: img.width, height: img.height,
      cellW: +cw.toFixed(1), cellH: +ch.toFixed(1),
      colored: cells.filter(x => x.colors >= 2).length,
      total: cells.length, cells,
    };
  }, { b64, cols, rows, portion });
}

/** 打开 Chromium 的强制暗化（Auto Dark）。这是本机唯一能程序化近似的真机启发式暗化。 */
export async function setAutoDark(page, enabled = true) {
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setAutoDarkModeOverride', { enabled });
  return client;
}

/**
 * 官方暗化探针：普通颜色被绘制层反转、computed 读不到；系统色 canvas 读得到。
 * 判据来自 Chrome Auto Dark 文档（见《50》v2.0 §2.2）——backgroundColor !== white。
 */
export async function autoDarkProbe(page) {
  return page.evaluate(async () => {
    const d = document.createElement('div');
    d.style.background = 'canvas';
    d.style.colorScheme = 'light';
    d.style.position = 'fixed';
    d.style.left = '-9999px';
    document.body.appendChild(d);
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const bg = getComputedStyle(d).backgroundColor;
    d.remove();
    return { bg, active: bg !== 'rgb(255, 255, 255)' };
  });
}

/** 移动端 context：真机尺寸 + DPR + 触摸，避免"桌面宽屏绿、手机黑块"继续漏网。 */
export async function mobileContext(browser, { width = 390, height = 844, dpr = 2 } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: dpr,
    isMobile: true,
    hasTouch: true,
    baseURL: getBase(),
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  return { ctx, page, errs };
}
