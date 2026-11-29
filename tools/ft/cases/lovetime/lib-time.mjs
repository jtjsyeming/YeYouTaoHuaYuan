// 爱情计时器域内共用：日历逐级扣减的**独立实现**（原 `Test/functiontest.mjs:123-148`，C-87 迁入）
// 刻意不抄页面 CalendarElapsed：FT-13 / FT-17 的价值就在"两套实现互相对账"，合并成一式即失效。

export const daysInMonth = (y, m) => new Date(y, m, 0).getDate();
export function addYears(d, n) {
  const y = d.getFullYear() + n, m = d.getMonth() + 1;
  return new Date(y, m - 1, Math.min(d.getDate(), daysInMonth(y, m)), 0, 0, 0);
}
export function addMonths(d, n) {
  const t = d.getFullYear() * 12 + d.getMonth() + n, y = Math.floor(t / 12), m = t % 12 + 1;
  return new Date(y, m - 1, Math.min(d.getDate(), daysInMonth(y, m)), 0, 0, 0);
}
export function calendarElapsed(anchor, now) {
  if (now < anchor) return [0, 0, 0];
  let y = now.getFullYear() - anchor.getFullYear(), t = addYears(anchor, y);
  if (t > now) { y--; t = addYears(anchor, y); }
  let m = (now.getFullYear() - t.getFullYear()) * 12 + now.getMonth() - t.getMonth();
  let t2 = addMonths(t, m);
  if (t2 > now) { m--; t2 = addMonths(t, m); }
  return [y, m, Math.floor((now - t2) / 86400000)];
}
export function formatCalendar([y, m, d]) {
  if (y === 0 && m === 0 && d === 0) return '不到 1 天';
  const parts = [];
  if (y > 0) parts.push(`${y} 年${m === 0 && d === 0 ? '整' : ''}`);
  if (m > 0) parts.push(`${m} 个月`);
  if (d > 0) parts.push(`${d} 天`);
  return parts.join(' ');
}
