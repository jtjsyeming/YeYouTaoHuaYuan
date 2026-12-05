// 自研功能测试 · 连续锁载体（P-160 / P-162 / 《67》v2.2 §3.5）
//
// 为什么必须有这个文件：方案的"连续 2 轮 pending 就算卡住""同名 reason 连续 3 轮 skip 就红"
// 依赖"上一轮结果"，而 2026-12-05 之前**仓库里没有任何东西会自动写它** ——
// `functiontest.mjs` 只在 `--json` 时落盘，默认一个字节都不写 ⇒ "上一轮"永远是手工存的历史文件
// ⇒ 两条连续锁 100% 不触发，正是本方案要治的"机制被满足、被度量的东西没有"。
//
// 落点：`os.tmpdir()`。**不是 `tools/ft/results/`**（那里已有 29 个手工文件、且"每轮一个新文件"
// 会持续堆），也**不是字面 `E:/tmp/ft-last-run.json`**（在 Linux 上是相对路径，会在工作目录里
// 建一个叫 `E:` 的目录 —— 与 v2.2 §F4 同一个坑）。
//
// ⚠ **CI 口径**：GitHub runner 每轮都是新机器 ⇒ 这个文件不存在 ⇒ 连续计数从 0 起，
//   连续锁自动退化为"仅本机常驻跑批有效"。**CI 上做不出连续红检是预期行为**，不是缺陷。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const LAST_RUN = path.join(os.tmpdir(), 'ft-last-run.json');

/**
 * 阈值语义：**"允许 N 轮，第 N+1 轮判卡住"**（streak > N 才红）。
 *   pending：允许连续在途 2 轮 —— 在途超过两轮说明卡住了，不是在途。
 *   skip   ：允许同名 reason 连续 3 轮 —— 环境问题宽容一些；三轮还在说"这台机器验不了"，
 *            这套用例在该机器上已经形同不存在。
 */
export const PENDING_STREAK_MAX = 2;
export const SKIP_STREAK_MAX = 3;

export function readLastRun(file = LAST_RUN) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    return j && typeof j === 'object' ? j : null;
  } catch {
    return null; // 不存在 / 坏档 ⇒ 视为首轮（不红、也不假装有历史）
  }
}

export function writeLastRun(payload, file = LAST_RUN) {
  try {
    fs.writeFileSync(file, JSON.stringify(payload, null, 2), 'utf8');
    return true;
  } catch {
    return false; // 写不进去不许让跑批变红：连续锁退化为"本轮不计数"
  }
}

/**
 * 累计连续轮数并给出越界条目。
 *
 * 键的设计：pending 按 `id` 聚（同一 id 在途）；skip 按 `id + reason` 聚
 * （同一 id 换了原因说明情况变了，不该继续累加）。
 * 本轮**未出现**的键直接丢弃 —— 连续被中断，计数归零。
 */
export function accumulate(lastRun, results) {
  const prev = lastRun?.streaks ?? {};
  const next = {};
  const violations = [];
  for (const r of results) {
    let key = null;
    let max = 0;
    if (r.kind === 'pending') {
      key = `${r.id}@pending`;
      max = PENDING_STREAK_MAX;
    } else if (r.kind === 'skip') {
      key = `${r.id}@skip:${r.reason ?? 'unknown'}`;
      max = SKIP_STREAK_MAX;
    }
    if (!key) continue;
    const n = (Number(prev[key]) || 0) + 1;
    next[key] = n;
    if (n > max) {
      violations.push({ id: r.id, kind: r.kind, reason: r.reason ?? null, streak: n, max });
    }
  }
  return { streaks: next, violations };
}
