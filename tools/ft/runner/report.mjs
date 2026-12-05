// 自研功能测试 · 结果汇总
// 规范 §7：每轮必报规模与逐条对账；这里只产出机器可读汇总，报告正文写在文档根。
//
// P-160（《67》v2.2 §3.4）：五态 + 三个"不判"的留痕桶。
// 设计要点：**判据本体一个字符不改** —— FT-53 / FT-78 的 `pass` 表达式仍然描述"可引用基线"
// 这个终态，这里只加一层"什么时候有资格判"（相位）与"连续几轮不判就算卡住"（连续锁）。
// 所以把 `productDirty` 改坏仍然能复红，相位化不会削弱任何一条闸。

/**
 * 允许返回 `pending` 的态判据。
 *
 * 白名单越短越好：**一条判据如果长期不进白名单也能稳定绿，它就不需要相位。**
 * 《61》原本写 4 条（FT-53/55/66/78），按 2026-12-05 实测收窄到 2 条：
 *   - FT-53 `productDirty: []` ⇒ PASS —— 必须留：它守"产品文件脏不脏"，而改功能时**必然脏**，
 *     离开相位它会在 90% 的实施时间里稳定红。
 *   - FT-78 台账与 HEAD 同步 —— 必须留：文档根不在 git 内，提交后回填前有几秒到几分钟的真空。
 *   - FT-55 `trackedCount: 62`、FT-66 `unexpectedEmpty: []` 移出：`tools/ft/` 已入库，
 *     它们再红就是"测试资产被移出仓库 / 目录被拆空"，那是真错误，该直接红。
 */
export const STATE_GATES = new Set(['FT-53', 'FT-78']);

export function summarize(results, base) {
  const of = k => results.filter(r => r.kind === k);
  const skips = of('skip');
  const skipByReason = {};
  for (const r of skips) {
    const key = r.reason || 'unknown';
    skipByReason[key] = (skipByReason[key] || 0) + 1;
  }
  const observes = of('observe');
  return {
    base,
    time: new Date().toISOString(),
    total: results.length,
    pass: of('pass').length,
    fail: of('fail').length + of('error').length,
    // 不判的四种留痕（P-159 起 observe 必须带 reason，P-162 起 skip 必须带 reason）
    pending: of('pending').length,
    pendingIds: of('pending').map(r => r.id),
    skip: skips.length,
    skipByReason,
    observe: observes.length,
    obsvFail: observes.filter(r => !r.pass).length, // 观察到了"不成立"，但按设计不判
    info: of('info').length,
    // P-163：显式降级（文件读不到 ⇒ 少验一部分）的条数。CI 上 >0 应判红，work 相位只计数。
    degraded: results.filter(r => r.degraded).length,
  };
}

/** 逐 id 比对两轮结果，返回判定发生变化的条目（新增/删除不视为变化）。 */
export function diffKinds(prev, next) {
  const a = new Map(prev.map(r => [r.id, r.kind]));
  return next
    .filter(r => a.has(r.id) && a.get(r.id) !== r.kind)
    .map(r => ({ id: r.id, before: a.get(r.id), after: r.kind }));
}
