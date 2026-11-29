// 2048 域内共用读 DOM / 造存档 / 独立实现（原 `Test/functiontest.mjs` 顶层 helper，C-84 迁入）
// 只给 cases/game2048/ 用：`readState` 的选择器（`.game-container .tile`）、`grid` 的 v:1 存档形状、
// `sim` 的标准 2048 规则都是这个域的事实，放进 runner/ 会把域知识塞进机制层（规范 §3）。

import { sleep, open } from '../../runner/browser.mjs';

export const KEY = 'jtjsym.g2048.session';
export const BEST = 'jtjsym.g2048.best';

export const readState = page => page.evaluate(() => ({
  tiles: [...document.querySelectorAll('.game-container .tile')].map(t => t.textContent.trim()),
  score: ([...document.querySelectorAll('p')].map(p => p.textContent.trim()).find(t => t.startsWith('分数')) || null),
  best: document.querySelector('p.best-score')?.textContent.trim() || null,
  over: !!document.querySelector('.game-over'),
  disabled: [...document.querySelectorAll('.controls fluent-button')].map(b => b.disabled),
  classes: [...document.querySelectorAll('.game-container .tile')].map(t => t.className),
}));
export const readStore = page => page.evaluate(([k, b]) => ({ session: sessionStorage.getItem(k), best: localStorage.getItem(b) }), [KEY, BEST]);
export const scoreOf = s => parseInt(/(-?\d+)/.exec(s.score || '')?.[1] ?? 'NaN', 10);
export const bestOf = s => parseInt(/(-?\d+)/.exec(s.best || '')?.[1] ?? 'NaN', 10);
export const nonEmpty = s => s.tiles.filter(Boolean).length;
export const grid = (arr, score = 0) => ({ v: 1, cells: arr, score });

export async function seedAndReload(page, payload) {
  await open(page, '/game_2048', 900);
  await page.evaluate(([k, v]) => sessionStorage.setItem(k, v),
    [KEY, typeof payload === 'string' ? payload : JSON.stringify(payload)]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.Blazor, null, { timeout: 15000 }).catch(() => {});
  await sleep(1100);
}
export const clickDir = async (page, dir, wait = 300) => {
  const sel = { up: '⬆️', left: '⬅️', down: '⬇️', right: '➡️' }[dir];
  await page.locator(`.controls fluent-button:has-text("${sel}")`).click();
  await sleep(wait);
};


export function moveLine(line) {
  const v = line.filter(x => x !== 0), o = [];
  let i = 0, gain = 0;
  while (i < v.length) {
    if (i + 1 < v.length && v[i] === v[i + 1]) { o.push(v[i] * 2); gain += v[i] * 2; i += 2; }
    else { o.push(v[i]); i++; }
  }
  while (o.length < 4) o.push(0);
  return { out: o, gain };
}
export function sim(b, dir) {
  let gain = 0;
  const apply = lines => lines.map(l => { const r = moveLine(l); gain += r.gain; return r.out; });
  if (dir === 'left') return { board: apply(b), gain };
  if (dir === 'right') return { board: apply(b.map(r => [...r].reverse())).map(r => r.reverse()), gain };
  if (dir === 'up') {
    const c = [0, 1, 2, 3].map(k => b.map(r => r[k])), m = apply(c);
    return { board: b.map((r, i) => r.map((_, k) => m[k][i])), gain };
  }
  const c = [0, 1, 2, 3].map(k => b.map(r => r[k]).reverse()), m = apply(c);
  return { board: b.map((r, i) => r.map((_, k) => m[k][3 - i])), gain };
}
export const boardOf = s => {
  const f = s.tiles.map(t => parseInt(t, 10) || 0);
  return [0, 1, 2, 3].map(r => f.slice(r * 4, r * 4 + 4));
};


export const capOf = cells => cells.reduce((s, v) => v >= 2 ? s + v * (Math.log2(v) - 1) : s, 0);
export const sigOf = s => s.tiles.map(t => parseInt(t, 10) || 0).join(',');
export const archOf = st => { try { return st.session ? JSON.parse(st.session) : null; } catch { return null; } };
export const firstEffectiveDir = b => ['left', 'down', 'right', 'up']
  .find(d => JSON.stringify(sim(b, d).board) !== JSON.stringify(b)) || null;
