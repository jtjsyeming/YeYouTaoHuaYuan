// FT-99（D-44 / C-125 / LL-63）：sprite **内容完整性**守卫。
//
// 为什么需要它：现有三道闸全都拦不住"图被毁"
//   · `LL-60` 只验文件尺寸 768×512（改坏了尺寸不变）；
//   · `FT-90` 只看格心是否采到 ≥2 种颜色（"左半有墨、右半是底"的格子格心照样能采到两种）；
//   · 已下线的 `resprite-faces.mjs` 自检 `longs.every(v => v === box)` 是**恒真式**（拿自己算的贴出尺寸验自己）。
// 于是 C-122 把 24 格里 17 格裁成"半个人"也能一路全绿地并进 CI。
//
// 判据纪律（《64》v2.0 §4 批三）：
//   ① 阈值用 **8**（真实内容），不是 24（24 会把淡衣袖/淡描边一起吸成底色 —— 事故的起点）；
//   ② `ink` 只作辅助：它会被"放大 5%"与"丢内容"互相抵消骗过（坏件里 6 格 ink 反而更高）；
//      **`hspan`（y=64 那一行的内容跨度）才是"半个人"的指纹**（坏件 7 格掉到 21~51）；
//   ③ 基线 `(x0,y0,w,h,ink,hspan)` **逐项严格相等** —— 不动"颜色是否相等"，只动"几何与墨量是否与登记值一致"，
//      因此不受重采样插值抖动影响（IoU / 墨量比这类判据连好件都会误判，「试过，被抖动淹没」）；
//   ④ 基线是**美术资产的一部分**：换图必须与图同批改这张表；
//   ⑤ 先 `map` 再 `filter` —— `cells.filter(...).map((c,i) => i+1)` 里的 `i` 是新数组下标，
//      报出来的 face 号会全错（红检时踩过：12 格只报 7 格，且 1~7 恰好连续，很像"只有前 7 张坏"）。
//
// 允许 `LLK_SPRITE` 指向别的文件（红检/绿检用）。它只能让用例更容易红，不能把坏图变绿：
// 基线比对与尺寸闸都照常执行。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ft } from '../../runner/index.mjs';
import { ROOT } from '../../runner/static.mjs';

const SPRITE = 'jtjsym/jtjsym/wwwroot/Images/llk/faces.png';
const CELL = 128, COLS = 6, ROWS = 4;
const BG = [0xF3, 0xEC, 0xE1];   // 米纸底，与 .llk-cell 的 background-color 同值
const THRESH = 8;                // 见判据纪律 ①

// 逐格 [x0, y0, 宽, 高, ink, 中横跨度] —— 来源 git `13102e6`（C-60 上线版，此后只有 C-122 动过它）。
// 与 `tools/assets/audit-faces.mjs` 的输出逐项同值（同一口径，两处都能复算）。
const BASELINE = [
  [21, 8, 83, 120, 7004, 73], [13, 5, 98, 123, 8430, 82], [15, 7, 112, 121, 7630, 73], [24, 10, 80, 118, 7223, 70],
  [21, 3, 89, 125, 7031, 74], [24, 5, 90, 123, 6676, 83], [26, 0, 88, 128, 6815, 68], [18, 0, 95, 126, 7724, 93],
  [11, 0, 117, 128, 7144, 78], [0, 0, 113, 128, 7447, 77], [8, 0, 117, 128, 10572, 105], [32, 0, 71, 128, 5701, 55],
  [27, 0, 96, 128, 7813, 70], [23, 0, 88, 128, 7150, 87], [16, 0, 83, 127, 7012, 70], [14, 0, 100, 118, 7130, 76],
  [15, 0, 113, 128, 8886, 107], [0, 0, 117, 128, 8361, 101], [26, 0, 102, 125, 6760, 68], [1, 2, 117, 126, 6741, 73],
  [25, 6, 97, 122, 7272, 80], [23, 4, 97, 124, 7593, 89], [13, 0, 115, 128, 8289, 100], [0, 0, 103, 128, 6736, 101],
];

/** 调色板/真彩 PNG 解码（colorType 0/2/3/6、bitDepth 8）。与 `audit-faces.mjs` 同源，刻意不复用它的代码 ——
 *  审计工具与守卫各自独立，谁被改坏都不会互相掩护。 */
function decode(buf) {
  let p = 8, W = 0, H = 0, colorT = 0, plte = null;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('ascii', p + 4, p + 8);
    const d = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { W = d.readUInt32BE(0); H = d.readUInt32BE(4); colorT = d[9]; }
    else if (type === 'PLTE') plte = d;
    else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (!W || !H) throw new Error('缺 IHDR');
  const ch = colorT === 6 ? 4 : colorT === 2 ? 3 : 1;
  const stride = W * ch;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const img = Buffer.alloc(H * stride);
  for (let y = 0; y < H; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, y * (stride + 1) + 1 + stride);
    const cur = img.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? img.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? cur[x - ch] : 0, b = prev[x], c = x >= ch ? prev[x - ch] : 0;
      let v = line[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[x] = v & 0xff;
    }
  }
  const rgb = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3, q = y * stride + x * ch;
    if (colorT === 3) { const i = img[y * stride + x]; rgb[o] = plte[i * 3]; rgb[o + 1] = plte[i * 3 + 1]; rgb[o + 2] = plte[i * 3 + 2]; }
    else if (colorT === 2 || colorT === 6) { rgb[o] = img[q]; rgb[o + 1] = img[q + 1]; rgb[o + 2] = img[q + 2]; }
    else { rgb[o] = rgb[o + 1] = rgb[o + 2] = img[q]; }
  }
  return { W, H, rgb };
}

const statCell = (img, face) => {
  const r = Math.floor((face - 1) / COLS), c = (face - 1) % COLS;
  const ox = c * CELL, oy = r * CELL;
  const d = (x, y) => {
    const o = ((oy + y) * img.W + ox + x) * 3;
    return Math.abs(img.rgb[o] - BG[0]) + Math.abs(img.rgb[o + 1] - BG[1]) + Math.abs(img.rgb[o + 2] - BG[2]);
  };
  let x0 = CELL, y0 = CELL, x1 = -1, y1 = -1, ink = 0;
  for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
    if (d(x, y) < THRESH) continue;
    ink++;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (ink === 0) return { x0: -1, y0: -1, w: 0, h: 0, ink: 0, hspan: 0, corners: 0 };
  let hx0 = -1, hx1 = -1;
  for (let x = 0; x < CELL; x++) if (d(x, 64) >= THRESH) { if (hx0 < 0) hx0 = x; hx1 = x; }
  const corners = [[0, 0], [CELL - 1, 0], [0, CELL - 1], [CELL - 1, CELL - 1]]
    .filter(([x, y]) => d(x, y) >= THRESH).length;
  return { x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1, ink, hspan: hx0 < 0 ? 0 : hx1 - hx0 + 1, corners };
};

ft('FT-99', 'lianliankan', 'Sprite内容完整性_24格逐格对齐基线（D-44 / C-125 / LL-63）', async () => {
  const file = process.env.LLK_SPRITE ? path.resolve(process.env.LLK_SPRITE) : path.join(ROOT, SPRITE);
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  let buf = null;
  try { buf = fs.readFileSync(file); } catch { /* 缺件走下面的 isPng=false 分支 */ }
  const isPng = !!buf && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  let img = { W: -1, H: -1, rgb: null };
  if (isPng) { try { img = decode(buf); } catch { /* 解不开等同尺寸不符 */ } }
  const sizeOk = img.W === COLS * CELL && img.H === ROWS * CELL;

  const cells = sizeOk ? BASELINE.map((_, i) => statCell(img, i + 1)) : [];
  // 判据纪律 ⑤：先 map 再 filter，face 号跟着数据走。
  const bad = cells
    .map((c, i) => ({ face: i + 1, c, b: BASELINE[i] }))
    .filter(({ c, b }) => ['x0', 'y0', 'w', 'h', 'ink', 'hspan'].some((k, j) => c[k] !== b[j]))
    .map(({ face, c, b }) => `face${face}：期望 ${b.join(',')} 实测 ${[c.x0, c.y0, c.w, c.h, c.ink, c.hspan].join(',')}`);
  const notFull = cells
    .map((c, i) => ({ f: i + 1, long: Math.max(c.w, c.h) }))
    .filter(o => o.long < 118 || o.long > 128).map(o => `${o.f}(${o.long})`);
  const tooNarrow = cells
    .map((c, i) => ({ f: i + 1, hspan: c.hspan }))
    .filter(o => o.hspan < 55).map(o => `${o.f}(${o.hspan})`);
  const cornerInk = cells.reduce((n, c) => n + c.corners, 0);

  const pass = isPng && sizeOk && bad.length === 0
    && notFull.length === 0 && tooNarrow.length === 0 && cornerInk <= 2;
  return {
    pass,
    expect: 'sprite 24 格逐格与基线一致（锚点/尺寸/墨量/中横跨度），每格长边 118~128、中横跨度 ≥55、四角基本留白',
    actual: {
      file: rel, bytes: buf ? buf.length : 0, size: `${img.W}×${img.H}`,
      mismatch: bad.length, notFull, tooNarrow, cornerInk, first: bad.slice(0, 6),
    },
  };
});
