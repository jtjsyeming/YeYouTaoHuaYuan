// FT-102 不判守卫（P-161 / P-162 / 《67》v2.2 §5.12）
//
// 守"不判"的三个档位不许被当成垃圾桶：
//   ① `kind:'info'` 只允许包**事实**，不得出现非常量的 `pass` 表达式。
//      反例就是 P-161 之前的 FT-35 / FT-37：算出了 pass 却标 info ⇒ 屏幕上打 INFO、
//      退出码 0 —— 判据被算出来了，结论被丢掉。
//   ② `kind:'observe'` 必须带 `reason`：观察项的合法性来自"为什么这次不判"，没有理由的 observe
//      就是一条永不触发的闸。
//   ③ `kind:'skip'` 必须带 `reason`：原因码枚举（probe-inactive / doc-missing / env-missing /
//      browser-missing）让"连跑 3 轮同名 skip 计红"可执行；没原因码就没有聚合键。
//
// 切片锚点用 `ft('FT-` 到下一个同锚点，**不要用跨用例的固定长度正则**
// （FT-26 已经因为这件事被改过一次：按固定行距切会把相邻用例的源码吞进判据里）。
import { ft } from '../../runner/index.mjs';
import { readSrc, listTestFiles } from '../../runner/static.mjs';

/** 允许出现的原因码；新增必须同批登记，否则本用例红（防止原因码退化成自由文本）。 */
const REASONS = new Set(['probe-inactive', 'doc-missing', 'env-missing', 'browser-missing']);

ft('FT-102', 'meta', '不判三档：info 不得含非常量 pass，observe/skip 必须带原因码', async () => {
  const files = listTestFiles('cases', '.ft.mjs');
  const infoViolations = [];
  const observeNoReason = [];
  const skipNoReason = [];
  const unknownReason = [];
  let caseCount = 0;

  for (const rel of files) {
    const src = readSrc(`tools/ft/${rel}`);
    // ⚠ 行首锚定：用例源码里有 `src.indexOf("ft('FT-10'")` 这种**字符串字面量**，
    //   不用 ^ 会把它们当成新用例的起点（实测 caseCount 107，真实 104）。
    const anchors = [...src.matchAll(/^[ \t]*ft\('(FT-\d+)'/gm)];
    for (let i = 0; i < anchors.length; i++) {
      const start = anchors[i].index;
      const end = i + 1 < anchors.length ? anchors[i + 1].index : src.length;
      // 只剥整行注释与块注释；行尾注释不动，避免把 URL 字符串切坏。
      const body = src.slice(start, end)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .split(/\r?\n/).filter(l => !/^[ \t]*\/\//.test(l)).join('\n');
      const id = anchors[i][1];
      caseCount++;

      // 只看用例真正的**返回结果**：FT-26 这类"事实登记"用例在正文中用正则字面量
      // 写了 `/kind: 'observe'/`、`/pass: afterDom.../`，扫全文会把它自己误判成违规。
      const ri = body.lastIndexOf('return {');
      const result = ri >= 0 ? body.slice(ri) : body;

      const isInfo = /kind:\s*'info'/.test(result);
      const isObserve = /kind:\s*'observe'/.test(result);
      const isSkip = /kind:\s*'skip'/.test(result);
      // 原因码只认字面量字符串：`reason: someVar` 不可枚举，等于没有聚合键
      const reason = (/reason:\s*'([a-z][a-z0-9-]*)'/.exec(result) ?? [])[1] ?? null;

      if (isInfo) {
        // 第一个 pass: 的表达式；没有 pass 字段（纯事实登记）是合法的。
        const expr = (/pass:\s*([^,\n}]+)/.exec(result) ?? [])[1]?.trim() ?? null;
        const isConst = expr === null || expr === 'true' || expr === 'false';
        if (!isConst) infoViolations.push({ id, file: rel, passExpr: expr.slice(0, 80) });
      }
      if (isObserve && !reason) observeNoReason.push({ id, file: rel });
      if (isSkip) {
        if (!reason) skipNoReason.push({ id, file: rel });
        else if (!REASONS.has(reason)) unknownReason.push({ id, file: rel, reason });
      }
    }
  }

  const pass =
    caseCount > 0 &&
    infoViolations.length === 0 &&
    observeNoReason.length === 0 &&
    skipNoReason.length === 0 &&
    unknownReason.length === 0;

  return {
    pass,
    expect:
      'info 档只能是"纯事实登记"（无 pass 字段，或 pass 为常量 true/false）；' +
      'observe 必须带 reason（说明为什么这次不判）；skip 必须带枚举内原因码（probe-inactive / doc-missing / env-missing / browser-missing）',
    actual: {
      filesScanned: files.length,
      caseCount,
      infoViolations,
      observeNoReason,
      skipNoReason,
      unknownReason,
      allowedReasons: [...REASONS],
      note:
        'P-161 起 FT-06/15/35/37 已升级为闸（其 pass 表达式本来就成立，只是长期被 observe/info 吞掉）；' +
        'FT-23/28/31/33 保留 observe 并补了 reason（时序/渲染抖动，升级只会用随机的红换"看起来很严"）',
    },
  };
});
