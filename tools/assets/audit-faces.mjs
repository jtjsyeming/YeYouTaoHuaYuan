#!/usr/bin/env node
/**
 * audit-faces.mjs —— sprite 逐格审计（**只读，绝不写任何文件**）。
 *
 * 它是 `resprite-faces.mjs` 的下场：不是改名，是**撤掉烘焙能力**（《64》v2.0 §4 批二 / C-125 / D-44）。
 *
 * 为什么原脚本必须下线
 * -------------------
 * `resprite-faces.mjs` 用"与格子众数色曼哈顿距离 < 24 视为底色"求内容包围盒。淡衣袖、淡描边与
 * 米纸底 `#F3ECE1` 的距离只有十几 ⇒ 被判成底色 ⇒ 包围盒比真实内容小 ⇒ 它**只重采样包围盒内**的
 * 像素，圈外的真实内容直接丢弃（代码里没有任何一行读 bbox 外）。另有三处放大伤害：
 *   · 锚点用"格中心"而不是"内容中心" ⇒ 剪出来的偏侧块被居中，头像整体平移；
 *   · `dw/dh` 无边界钳制 ⇒ 越界像素写进邻格 / 行下标环绕成横向条纹；
 *   · `--out` 默认等于 `--in`（原地覆盖）⇒ 第二次跑就是"在坏图上再坏一次"。
 * 结果：24 格里 17 格丢内容（墨量合计 −12.5%），7 格的 `y=64` 中横跨度掉到 21~51 —— 手机上是"半个人"。
 * 它的自检 `longs.every(v => v === box)` 是**恒真式**（拿自己刚算出的贴出尺寸验自己），拦不住任何东西。
 *
 * 更关键的一条实测（《64》§3.4）：「满格化」在这套美术上是**恒等变换**。
 * 24 格真实长边全部落在 118~128（占格 92%~100%），`k = 118/max(w,h) ∈ [0.922, 1.000]`：
 * **0 格需要放大**、22 格需要缩小，而缩小只能从邻格取样或裁掉贴边内容 —— 两条都不可接受。
 * 所以"把脚本修对再重跑"产出的图与源图**逐像素相同**（0 / 393216 差异）。烘焙这条路本身是死的。
 *
 * 于是这个脚本只做一件事：**量出来、报出来，不改图**。
 *
 * 判据纪律（与 `FT-99` 同源）
 * -------------------------
 *   · 底色阈值用 **8**（不是 24）：24 会把淡色内容也吸掉，这条事故就是这么来的；
 *   · 每格报 `bbox / ink / 中横跨度(y=64) / 四角`，`hspan` 比 `ink` 更能暴露"半个人"
 *     （`ink` 会被"放大 5%"与"丢内容"互相抵消骗过）；
 *   · `k_raw = 118 / max(w,h)`，`k_used = max(1, k_raw)` —— `k_used ≡ 1` 是常态，
 *     出现 `k_raw > 1`（真有脸小于满格）才说明**需要人工作图**，此时以 **exit 2** 提示，而不是自动改图。
 *
 * 用法
 * ----
 *   node tools/assets/audit-faces.mjs                     # 审计 wwwroot 里那张
 *   node tools/assets/audit-faces.mjs --in E:/tmp/x.png   # 审计别的候选图
 *   node tools/assets/audit-faces.mjs --json              # 只输出 JSON（给脚本/CI 用）
 *
 * 退出码：0 = 无需烘焙（全部 k_used = 1）；2 = 存在 k_raw > 1，需要人工作图；1 = 读不到 / 解不开 / 尺寸不对。
 * 依赖：零依赖（`zlib` 来自 node 标准库）。
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEFAULT_IN = path.join(REPO, 'jtjsym/jtjsym/wwwroot/Images/llk/faces.png');

const argv = process.argv.slice(2);
const argOf = (name, dflt) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : dflt;
};

const SRC = argOf('in', DEFAULT_IN);
const AS_JSON = argv.includes('--json');
const CELL = 128;                 // sheet 每格边长（768/6 = 512/4）
const COLS = 6;
const ROWS = 4;
const BG = [0xF3, 0xEC, 0xE1];    // 米纸底，与 .llk-cell / .llk-face-fb 同值
const THRESH = 8;                 // 内容判定阈值（**不是** 24）
const BOX = 118;                  // 《63》想要的"满格长边"；只用于算 k，不用于改图

// ── PNG 解码：colorType 0/2/3/6、bitDepth 8（覆盖本仓库所有 sprite）──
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
  if (!W || !H) throw new Error('不是可解的 PNG（缺 IHDR）');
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
  return { W, H, colorT, rgb };
}

/** 单格统计：bbox / ink / 中横跨度 / 四角是否落墨。与 `FT-99` 的 statCell 同一口径。 */
export function statCell(img, face) {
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
  if (ink === 0) return { face, x0: -1, y0: -1, w: 0, h: 0, ink: 0, hspan: 0, corners: 0 };
  let hx0 = -1, hx1 = -1;
  for (let x = 0; x < CELL; x++) if (d(x, 64) >= THRESH) { if (hx0 < 0) hx0 = x; hx1 = x; }
  const corners = [[0, 0], [CELL - 1, 0], [0, CELL - 1], [CELL - 1, CELL - 1]]
    .filter(([x, y]) => d(x, y) >= THRESH).length;
  return {
    face, x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1, ink,
    hspan: hx0 < 0 ? 0 : hx1 - hx0 + 1, corners,
  };
}

// ── 主流程 ──────────────────────────────────────────────────────────────
let buf;
try { buf = fs.readFileSync(SRC); } catch (e) {
  console.error(`读不到 ${SRC}：${e.message}`);
  process.exit(1);
}
let img;
try { img = decode(buf); } catch (e) {
  console.error(`解不开 ${SRC}：${e.message}`);
  process.exit(1);
}

const sizeOk = img.W === COLS * CELL && img.H === ROWS * CELL;
const cells = sizeOk ? Array.from({ length: 24 }, (_, i) => statCell(img, i + 1)) : [];
const rows = cells.map(c => {
  const long = Math.max(c.w, c.h);
  const kRaw = long > 0 ? Number((BOX / long).toFixed(3)) : 0;
  return { ...c, long, k_raw: kRaw, k_used: Math.max(1, kRaw) };
});
const needBake = rows.filter(r => r.k_raw > 1).map(r => r.face);
const tooNarrow = rows.filter(r => r.hspan < 55).map(r => `${r.face}(${r.hspan})`);
const totalInk = rows.reduce((n, r) => n + r.ink, 0);

const result = {
  file: path.relative(REPO, SRC).replace(/\\/g, '/'),
  bytes: buf.length,
  size: `${img.W}×${img.H}`,
  colorType: img.colorT,
  sizeOk,
  threshold: THRESH,
  totalInk,
  needBake,
  tooNarrow,
  cells: rows,
};

if (AS_JSON) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`# ${result.file}  ${result.size}  ${result.bytes} B  colorType ${result.colorType}`);
  console.log(`# 阈值 ${THRESH}（**不是** 24）· 满格长边 ${BOX} · 墨量合计 ${totalInk}`);
  console.log('face  x0  y0    w    h   ink  hspan  长边  k_raw  k_used  四角');
  for (const r of rows) {
    console.log(
      `${String(r.face).padStart(4)}${String(r.x0).padStart(4)}${String(r.y0).padStart(4)}`
      + `${String(r.w).padStart(5)}${String(r.h).padStart(5)}${String(r.ink).padStart(6)}`
      + `${String(r.hspan).padStart(6)}${String(r.long).padStart(6)}`
      + `${r.k_raw.toFixed(3).padStart(7)}${r.k_used.toFixed(3).padStart(8)}`
      + `${String(r.corners).padStart(6)}`,
    );
  }
  console.log('');
  if (!sizeOk) console.log(`✗ 尺寸不是 ${COLS * CELL}×${ROWS * CELL} —— CSS 的 600% 400% 会立刻错位`);
  if (tooNarrow.length) console.log(`✗ 中横跨度 < 55 的格：${tooNarrow.join(' ')}（这是"半个人"的指纹）`);
  console.log(needBake.length
    ? `✗ 有 ${needBake.length} 格 k_raw > 1（${needBake.join(', ')}）—— 真需要"更大"只能人工作图或改格宽，本工具不改图`
    : '✓ 24 格无需烘焙：全部 k_used = 1（"满格化"是恒等变换，见文件头注释）');
}

process.exitCode = !sizeOk ? 1 : needBake.length ? 2 : 0;
