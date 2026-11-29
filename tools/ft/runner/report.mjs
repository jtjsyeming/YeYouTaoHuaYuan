// 自研功能测试 · 结果汇总
// 规范 §7：每轮必报规模与逐条对账；这里只产出机器可读汇总，报告正文写在文档根。
export function summarize(results, base) {
  return {
    base,
    time: new Date().toISOString(),
    total: results.length,
    pass: results.filter(r => r.kind === 'pass').length,
    fail: results.filter(r => r.kind === 'fail' || r.kind === 'error').length,
    observe: results.filter(r => r.kind === 'observe').length,
    info: results.filter(r => r.kind === 'info').length,
  };
}

/** 逐 id 比对两轮结果，返回判定发生变化的条目（新增/删除不视为变化）。 */
export function diffKinds(prev, next) {
  const a = new Map(prev.map(r => [r.id, r.kind]));
  return next
    .filter(r => a.has(r.id) && a.get(r.id) !== r.kind)
    .map(r => ({ id: r.id, before: a.get(r.id), after: r.kind }));
}
