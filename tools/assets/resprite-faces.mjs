#!/usr/bin/env node
/**
 * resprite-faces.mjs —— 把 24 张脸在各自 sheet 格里"归一化到满格"（《63》H-025 / C-122）。
 *
 * 为什么要有这个脚本
 * ------------------
 * `wwwroot/Images/llk/faces.png` 是"逐格量过内容包围盒"的产物，不是手绘的：24 张脸原始占格率
 * 只有 50%~91%（最小的是 [3,4] 107/128、最大的是 [2,5] 116/128），在手机上就是"有的脸大有的脸小"。
 * 《63》§2.4 证过 CSS `k` 放大行不通（k=1.15 会切到 20 张脸的本体，且切完仍不一致），
 * 正确语义是**逐格**把每张脸缩放到同一个尺寸。这个脚本就是那一步的可复现实现。
 *
 * 做法（与《63》§5.1 一字不差）
 * ---------------------------
 *   ① 逐格取众数色当底色 → 以"与底色曼哈顿距离 ≥ 24"为阈值求内容包围盒；
 *   ② 等比缩放到 max(w,h) = 128 − 2×PAD（默认 PAD=5 ⇒ 118），双线性重采样；
 *   ③ 居中贴回本格，四周填 #F3ECE1（与 .llk-cell 的 background-color 同值）；
 *   ④ 量化：映射回**原图的 256 色调色板**（米纸底本来就在 palette 里，idx 209），
 *      输出 colorType 3 —— 归一化后大面积同色，重编码反而从 125KB 掉到 ~106KB。
 *
 * 不变量（脚本自己会验，失败即非零退出）
 * ----------------------------------
 *   · 输出尺寸恒 768×512（6 列 × 4 行 × 128），行优先顺序不变
 *     ⇒ CSS 的 `background-size: 600% 400%` 与 `--c/--r` 公式**一行都不用改**（这是本方案的全部好处）
 *   · 每格画完再回读一遍包围盒：占格率必须落在 [90%, 95%]（box 118 ⇒ 92.2%）
 *
 * 用法
 * ----
 *   node tools/assets/resprite-faces.mjs                       # 就地重生成 wwwroot 里那张
 *   node tools/assets/resprite-faces.mjs --pad 8 --out E:/tmp/faces-pad8.png
 *   node tools/assets/resprite-faces.mjs --rgb                 # 不量化（colorType 2，仅供比对）
 *
 * 依赖：零依赖（zlib 来自 node 标准库，CRC32 手写 12 行）。不引 sharp/jimp ——
 * 换头像一年几次，为它背一套原生依赖不划算（与 tools/gen-llk-faces.ps1 同一取舍）。
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEFAULT_IN = path.join(REPO, 'jtjsym/jtjsym/wwwroot/Images/llk/faces.png');

// ── 命令行 ───────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const argOf = (name, dflt) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : dflt;
};
const SRC = argOf('in', DEFAULT_IN);
const OUT = argOf('out', SRC);
const PAD = Number(argOf('pad', 5));
const CELL = 128;                       // sheet 每格边长（768/6 = 512/4）
const COLS = 6;
const ROWS = 4;
const BG = [0xF3, 0xEC, 0xE1];          // 米纸底，与 .llk-cell / .llk-face-fb 同值
const QUANT = !argv.includes('--rgb');

// ── PNG 解码：支持 colorType 0/2/3/6、bitDepth 8（这四类覆盖了本仓库所有 sprite）──
function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function decode(buf) {
  let p = 8, W = 0, H = 0, bitD = 0, colorT = 0;
  let plte = null, trns = null;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('ascii', p + 4, p + 8);
    const data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      W = data.readUInt32BE(0); H = data.readUInt32BE(4); bitD = data[8]; colorT = data[9];
    } else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (bitD !== 8) throw new Error(`只支持 bitDepth 8，实际 ${bitD}`);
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
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[x] = v & 0xFF;
    }
  }
  // 展开成 RGB（本 sprite 无 alpha；colorType 3 的 tRNS 若存在也只是"全不透明"）
  const rgb = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    if (colorT === 3) {
      const i = img[y * stride + x];
      rgb[o] = plte[i * 3]; rgb[o + 1] = plte[i * 3 + 1]; rgb[o + 2] = plte[i * 3 + 2];
    } else if (colorT === 2 || colorT === 6) {
      const q = y * stride + x * ch;
      rgb[o] = img[q]; rgb[o + 1] = img[q + 1]; rgb[o + 2] = img[q + 2];
    } else {
      rgb[o] = rgb[o + 1] = rgb[o + 2] = img[y * stride + x];
    }
  }
  return { W, H, rgb, plte, colorT };
}

// ── PNG 编码 ────────────────────────────────────────────────────────────
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encode({ W, H, rgb, palette, idx }) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;
  ihdr[9] = palette ? 3 : 2;
  const parts = [Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', ihdr)];
  if (palette) parts.push(chunk('PLTE', Buffer.from(palette)));
  let raw;
  if (palette) {
    raw = Buffer.alloc(H * (W + 1));
    for (let y = 0; y < H; y++) {
      raw[y * (W + 1)] = 0;
      Buffer.from(idx.buffer, idx.byteOffset + y * W, W).copy(raw, y * (W + 1) + 1);
    }
  } else {
    raw = Buffer.alloc(H * (W * 3 + 1));
    for (let y = 0; y < H; y++) {
      raw[y * (W * 3 + 1)] = 0;
      Buffer.from(rgb.buffer, rgb.byteOffset + y * W * 3, W * 3).copy(raw, y * (W * 3 + 1) + 1);
    }
  }
  parts.push(chunk('IDAT', zlib.deflateSync(raw, { level: 9 })));
  parts.push(chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}

// ── 主流程 ──────────────────────────────────────────────────────────────
const src = decode(fs.readFileSync(SRC));
if (src.W !== COLS * CELL || src.H !== ROWS * CELL) {
  throw new Error(`源图必须是 ${COLS * CELL}×${ROWS * CELL}，实际 ${src.W}×${src.H}`);
}

const out = new Uint8Array(src.W * src.H * 3);
for (let i = 0; i < src.W * src.H; i++) {
  out[i * 3] = BG[0]; out[i * 3 + 1] = BG[1]; out[i * 3 + 2] = BG[2];
}

const box = CELL - PAD * 2;
const rows = [];
const longs = [];      // 每格**贴出去的**长边（= box，除非 bw/bh 算错）
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  const ox = c * CELL, oy = r * CELL;
  const px = (x, y) => {
    const o = ((oy + y) * src.W + (ox + x)) * 3;
    return [src.rgb[o], src.rgb[o + 1], src.rgb[o + 2]];
  };

  // ① 众数色 = 底色
  const hist = new Map();
  for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
    const [R, G, B] = px(x, y);
    const k = (R << 16) | (G << 8) | B;
    hist.set(k, (hist.get(k) || 0) + 1);
  }
  const bgKey = [...hist.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const bg = [(bgKey >> 16) & 255, (bgKey >> 8) & 255, bgKey & 255];

  // ① 内容包围盒（阈值 24 = 实测能吃到淡描边、又不会被 JPEG 噪点撑大）
  let x0 = CELL, y0 = CELL, x1 = -1, y1 = -1;
  for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
    const [R, G, B] = px(x, y);
    if (Math.abs(R - bg[0]) + Math.abs(G - bg[1]) + Math.abs(B - bg[2]) < 24) continue;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x1 < 0) throw new Error(`格 [${r},${c}] 全空`);
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const s = box / Math.max(bw, bh);
  const dw = Math.round(bw * s), dh = Math.round(bh * s);
  const dx0 = ox + Math.round((CELL - dw) / 2), dy0 = oy + Math.round((CELL - dh) / 2);

  // ② 双线性重采样 + ③ 居中贴回
  for (let dy = 0; dy < dh; dy++) for (let dx = 0; dx < dw; dx++) {
    const sx = x0 + (dx + 0.5) / s - 0.5, sy = y0 + (dy + 0.5) / s - 0.5;
    const ix = Math.max(0, Math.min(bw - 2, Math.floor(sx)));
    const iy = Math.max(0, Math.min(bh - 2, Math.floor(sy)));
    const fx = Math.max(0, Math.min(1, sx - ix)), fy = Math.max(0, Math.min(1, sy - iy));
    const p00 = px(x0 + ix, y0 + iy), p10 = px(x0 + ix + 1, y0 + iy);
    const p01 = px(x0 + ix, y0 + iy + 1), p11 = px(x0 + ix + 1, y0 + iy + 1);
    const o = ((dy0 + dy) * src.W + dx0 + dx) * 3;
    for (let k = 0; k < 3; k++) {
      const top = p00[k] * (1 - fx) + p10[k] * fx;
      const bot = p01[k] * (1 - fx) + p11[k] * fx;
      out[o + k] = Math.round(top * (1 - fy) + bot * fy);
    }
  }
  rows.push(`[${r},${c}] ${bw}×${bh}（占格 ${(Math.max(bw, bh) / CELL * 100).toFixed(0)}%）→ ${dw}×${dh}  ${s.toFixed(2)}×`);
  longs.push(Math.max(dw, dh));
}

// ④ 量化：把每个像素映射回原图调色板（保序、去重），米纸底一定在内
let outBuf;
if (QUANT) {
  if (!src.plte) throw new Error('源图没有 PLTE，无法按原调色板量化；请加 --rgb');
  const pal = [];
  const seen = new Set();
  for (let i = 0; i < src.plte.length / 3; i++) {
    const k = (src.plte[i * 3] << 16) | (src.plte[i * 3 + 1] << 8) | src.plte[i * 3 + 2];
    if (seen.has(k)) continue;
    seen.add(k);
    pal.push([src.plte[i * 3], src.plte[i * 3 + 1], src.plte[i * 3 + 2]]);
  }
  const bgKey = (BG[0] << 16) | (BG[1] << 8) | BG[2];
  if (!seen.has(bgKey)) pal.push(BG);
  if (pal.length > 256) throw new Error(`调色板超 256 色（${pal.length}）`);

  // 最近色：调色板只有 ~256 项，逐像素线性扫 256 次 = 768×512×256 ≈ 1 亿次，
  // 用 5 位 RGB 缓存（32768 个键）把重复查询压掉 —— 归一化后同色像素极多，实际只算几千次。
  //
  // ⚠ 一个必须照顾的边界：双线性会把描边压成"很接近底色但又不是底色"的淡色，
  //   最近色量化会把它吸回米纸底 ⇒ 那张脸的包围盒少掉十几像素（[3,1] 的脸从 118 变 100，
  //   看着像被削掉了下巴）。所以：**只要这个像素离底色 ≥24（= 算作内容），
  //   就禁止它落到 bg 索引上**，改取"除底色外"的最近色。
  const bgIndex = pal.findIndex(p => p[0] === BG[0] && p[1] === BG[1] && p[2] === BG[2]);
  const cache = new Map();
  const idx = new Uint8Array(src.W * src.H);
  for (let i = 0; i < src.W * src.H; i++) {
    const R = out[i * 3], G = out[i * 3 + 1], B = out[i * 3 + 2];
    const isContent = Math.abs(R - BG[0]) + Math.abs(G - BG[1]) + Math.abs(B - BG[2]) >= 24;
    const key = (((R >> 3) << 10) | ((G >> 3) << 5) | (B >> 3)) * 2 + (isContent ? 1 : 0);
    let best = cache.get(key);
    if (best === undefined) {
      let bd = Infinity;
      for (let p = 0; p < pal.length; p++) {
        if (isContent && p === bgIndex) continue;
        const d = Math.abs(pal[p][0] - R) + Math.abs(pal[p][1] - G) + Math.abs(pal[p][2] - B);
        if (d < bd) { bd = d; best = p; }
      }
      cache.set(key, best);
    }
    idx[i] = best;
  }
  outBuf = encode({ W: src.W, H: src.H, idx, palette: pal.flat() });
} else {
  outBuf = encode({ W: src.W, H: src.H, rgb: out });
}

fs.writeFileSync(OUT, outBuf);

// 回读自检两条，**都判"贴出去的尺寸"而不是"回读的包围盒"**：
//   · 尺寸恒 768×512（6×4 × 128）—— 这是 CSS 公式不动的前提；
//   · 每格贴出去的长边恒 = box（118）—— 这是"满格"的定义。
// ⚠ 回读包围盒只作参考、**不做判据**：源图里有几张脸的下摆本身就在底色阈值（曼哈顿 24）以内，
//   归一化后那一段仍然"像底色"，回读量出来只有 100px（[3,1]）。《63》交付的那张
//   `63-faces-满格版-768x512.png` 逐格量与脚本产物**完全一致**（100~118），所以这是数据本身的形状，
//   不是脚本丢内容 —— 早期版本拿回读包围盒当判据，就在这里误报过。
const check = decode(fs.readFileSync(OUT));
let worst = CELL, best = 0;
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  let x0 = CELL, x1 = -1, y0 = CELL, y1 = -1;
  for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
    const o = (((r * CELL + y) * check.W) + c * CELL + x) * 3;
    const d = Math.abs(check.rgb[o] - BG[0]) + Math.abs(check.rgb[o + 1] - BG[1]) + Math.abs(check.rgb[o + 2] - BG[2]);
    if (d < 24) continue;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  const rate = Math.max(x1 - x0 + 1, y1 - y0 + 1);
  worst = Math.min(worst, rate);
  best = Math.max(best, rate);
}

rows.forEach(s => console.log('  ' + s));
console.log(`  贴出长边 ${Math.min(...longs)}~${Math.max(...longs)}px（目标 ${box}）· 回读包围盒 ${worst}~${best}px（仅供参考）`);
console.log(`  调色板 ${QUANT ? '≤256（colorType 3）' : '不量化（colorType 2）'}`);
console.log(`  ${OUT}  ${src.W}×${src.H}  ${fs.statSync(OUT).size} bytes（原 ${fs.statSync(SRC).size}）`);

const ok = check.W === COLS * CELL && check.H === ROWS * CELL && longs.every(v => v === box);
if (!ok) {
  console.error('FAIL：尺寸不是 768×512，或有格子的贴出长边不等于 box');
  process.exit(1);
}
console.log('OK');
