// 第 9 轮基线：两份台账与 HEAD 是否同步；顺带登记测试资产规模口径。
//
// P-175（《67》v2.2 §3.4）：从二态升成**三态**，去掉原来那个"30 分钟窗口"的魔法数。
//
// 为什么去掉时间窗：原设计"提交距今 < 30min ∧ 顶部条目是今天 ⇒ pending"方向反了 ——
// 它让"提交后忘了回填"的**真漏记**在 30 分钟内一直是 pending（绿），而日常跑批大多发生在
// 提交后几分钟内 ⇒ 真正的漏记被稳定掩盖。改用**日期配对**，两个可判事实决定一切，零魔法数。
//
//   | 台账顶部日期 < HEAD 提交日期 | 真漏记 ⇒ fail            |
//   | 台账顶部日期 ≥ HEAD 提交日期 | 看 hash：含 ⇒ pass；不含 ⇒ pending(ledger-lag) |
//
// `pending` 只对 STATE_GATES 里的 id 合法（runner/report.mjs），FT-78 在白名单内。
import { ft } from '../../runner/index.mjs';
import { docRootExists, docRootMissing, readDoc, gitOut } from '../../runner/static.mjs';

ft('FT-78', 'docs', '台账_版本与HEAD_一致且无未提交占位', async (browser, ctx) => {
  // P-190 / 方案 92 S1：本地文档根缺席期间本闸转 degraded（本地无可校验对象），
  // 台账一致性由资料库侧人工维护承担；若未来恢复本地镜像（JTJSYM_DOCS 指向同步副本），
  // 守卫自动让位，本用例恢复日期配对 + HEAD hash + 三段式全量校验。
  if (!docRootExists) return docRootMissing();
  const status = readDoc('1代码结构与更新记录/夜游桃花源网站技术栈与代码结构现状.md');
  const log = readDoc('1代码结构与更新记录/更新记录.md');
  const head = gitOut('rev-parse', '--short', 'HEAD');
  const headDate = gitOut('log', '-1', '--format=%cd', '--date=short');
  // P-189 / 《80》§2.1：《现状》已按 2026-12-23 用户约定不含版本注记（标题与 §1 之间不放版本注记），
  // 版本行不再参与判定，降级为 actual 里的只登记字段（与 ftCountInDoc 同款口径）。
  // 台账一致性由**日期配对 + HEAD hash + 三段式形态**三道既有判据承担。
  const version = /版本：(v\d+\.\d+)/.exec(status)?.[1] ?? null;
  // 只扫「日期条目的标题行」——commit 栏就在那里。旧写法 slice(6,60) 按行号切，
  // 文档一变长就把历史条目的正文扫进来：11-17 第 60 行那句「不写（未提交）」的说明
  // 被当成真占位，hashOk 却已是 true，自相矛盾的假红。标题行才是稳定锚：
  // 实测全部 27 条目标题都已回填、零个（未提交），正文里提这四个字的都是历史叙述。
  const entries = log.split('\n').filter(l => /^## \d{4}-\d{2}-\d{2}\s/.test(l));
  // P-184 / 《77》§2.2：顶部 12 条三段式内容校验（日期 + hash 或合法占位 + 非空简介）。
  // 只判形态，不判简介写得好不好（那是人审，不是机械闸）；行号取文件物理行，方便一眼定位。
  const ENTRY_SHAPE = /^## (\d{4}-\d{2}-\d{2})\s+(\S{7,40})\s+(.{2,})$/;
  const badEntry = log.split('\n')
    .map((text, line) => ({ text, line: line + 1 }))
    .filter(x => /^## \d{4}-\d{2}-\d{2}\s/.test(x.text))
    .slice(0, 12)
    .find(x => !ENTRY_SHAPE.test(x.text)) ?? null;
  const top = entries.slice(0, 12).join('\n');
  const hashOk = !!head && top.includes(head);
  const pending = (top.match(/（未提交）/g) || []).length;
  // 顶部条目的日期（`## 2026-12-05　...`）。取第一条即可：新条目永远加在顶部。
  const ledgerTopDate = (/^## (\d{4}-\d{2}-\d{2})/.exec(entries[0] ?? '') ?? [])[1] ?? null;
  // C-84：正则要认加粗 —— 文档里是 `自研 FT 套件（**89 条**`，旧写法 `（(\d+) 条` 永远取不到，
  // 字段长期为 null 的守卫等于没有守卫（FT-55 那边用的是同一处文本，已带 `\*\*`）。
  const ftCountInDoc = /自研 FT 套件（\*{0,2}(\d+) 条/.exec(status)?.[1] ?? null;

  // 形态判据（恒可判）：四要素，不成立就是真错误，没有相位可讲。
  // P-189 / 《80》§2.1：version 已移出（只登记不判），三段式形态仍由 badEntry 分支守着。
  const shapeOk = pending === 0 && head.length >= 7 && !!headDate && !!ledgerTopDate;
  let state;
  if (badEntry) state = 'fail';
  else if (!shapeOk) state = 'fail';
  else if (ledgerTopDate < headDate) state = 'fail';        // 台账停在更早那天 ⇒ 这次提交真的没记
  else state = hashOk ? 'pass' : 'pending';                 // 同一天/更新但没 hash ⇒ 在途（刚提交，还没轮到抄）

  return {
    pass: state === 'pass',
    kind: state === 'pass' ? undefined : state,
    reason: badEntry ? 'ledger-shape' : state === 'pending' ? 'ledger-lag' : state === 'fail' ? 'ledger-missing' : undefined,
    expect:
      '《更新记录》顶部条目已回填当前 HEAD 的 hash、没有「（未提交）」占位；' +
      '若顶部条目日期等于 HEAD 提交日期但尚无 hash，则视为**在途**（pending/ledger-lag），不算漏记',
    actual: {
      version, head, headCommitDate: headDate, ledgerTopDate, ledgerState: state,
      hashOk, pendingCount: pending, ftCountInDoc,
      badEntry: badEntry ? { line: badEntry.line, content: badEntry.text.slice(0, 120) } : null,
      note:
        'ledgerState: pass=已同步 / pending=提交与回填之间的在途窗口（不是缺陷）/ fail=台账日期早于 HEAD，真的漏记。' +
        'version 与 ftCountInDoc 只登记不判：版本注记已按用户约定退役，用例条数属历史口径，均用于发现文档不同步',
    },
  };
});
