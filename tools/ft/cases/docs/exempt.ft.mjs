// FT-103 豁免活性守卫（P-163 / 《67》v2.2 §3.7）
//
// 守两类"已经腐烂但仍然在放行"的东西：
//   ① 空域豁免清单里的**死项** —— 清单说有目录是空的、实际它有 .ft.mjs。
//      死项不会误红，只会**误绿**：哪天那个目录真被搬空，没人会叫。
//   ② **一个事实两条闸** —— `tools/ft/` 是否被 git 跟踪，曾被 FT-55 与 FT-66 各判一遍。
//      重复判据的坏处不是浪费，是"改一处忘了另一处"，最后得到两句互相矛盾的结论。
//
// 红检：把 `cases/game2048/*.ft.mjs` 临时移走 ⇒ 本用例必须红（意外空域）；
//       给清单加一项已有用例的目录 ⇒ 本用例必须红（死项）；
//       把 FT-66 的 tracked 断言加回去 ⇒ 本用例也必须红（事实去重）。
import fs from 'node:fs';
import path from 'node:path';
import { ft } from '../../runner/index.mjs';
import { TEST_ROOT, readSrc, listTestFiles } from '../../runner/static.mjs';

ft('FT-103', 'docs', '豁免活性：空域清单无死项，且「tools/ft 已入库」只有一个判据', async () => {
  const planPath = path.join(TEST_ROOT, 'cases', '.empty-domains.json');
  let plan = [];
  let planError = null;
  try {
    plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));
  } catch (e) {
    planError = String(e && e.message ? e.message : e).slice(0, 200);
  }
  const domainsDir = path.join(TEST_ROOT, 'cases');
  const domains = fs.existsSync(domainsDir)
    ? fs.readdirSync(domainsDir, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name)
    : [];

  // ① 双向一致性：清单→目录（下面 rows 的 dead/ghost）与 目录→清单（unexpectedEmpty）。
  //    《67》验收 C1：移走 cases/game2048/*.ft.mjs ⇒ 本用例必须红。
  const exemptDirs = new Set(plan.map(e => e.dir));
  const emptyDomains = domains.filter(d => listTestFiles(path.join('cases', d), '.ft.mjs').length === 0);
  const unexpectedEmpty = emptyDomains.filter(d => !exemptDirs.has(d));

  // 清单每条都要"三个字段齐 + 目录真实存在 + 现在真的是空的"
  const rows = plan.map(e => {
    const exists = domains.includes(e.dir);
    const count = exists ? listTestFiles(path.join('cases', e.dir), '.ft.mjs').length : -1;
    return {
      dir: e.dir,
      hasReason: typeof e.reason === 'string' && e.reason.trim().length >= 8,
      hasPlan: typeof e.plan === 'string' && e.plan.trim().length >= 8,
      exists,
      ftFiles: count,
      // 死项 = 目录存在但已经有用例 ⇒ "允许为空"这个豁免早就不需要了
      dead: exists && count > 0,
      // 幽灵项 = 清单指向一个不存在的目录
      ghost: !exists,
    };
  });
  const dead = rows.filter(r => r.dead).map(r => r.dir);
  const ghost = rows.filter(r => r.ghost).map(r => r.dir);
  const weak = rows.filter(r => !r.hasReason || !r.hasPlan).map(r => r.dir);

  // ② 事实去重：`ls-files tools/ft/` 在 cases/ 下只允许出现 1 次（FT-55 那一处）。
  //    数的是**源码里的调用**，不是注释里提到的字面量 —— 注释里说"这条只由 FT-55 判"是好事。
  const caseFiles = listTestFiles('cases', '.ft.mjs');
  const trackedCalls = [];
  for (const rel of caseFiles) {
    const src = readSrc(path.join('tools/ft', rel));
    const n = (src.match(/gitOut\(\s*'ls-files'\s*,\s*'tools\/ft\/'/g) || []).length;
    if (n > 0) trackedCalls.push({ file: rel, count: n });
  }
  const trackedCallTotal = trackedCalls.reduce((a, b) => a + b.count, 0);

  // P-191 / 方案 92 S2：calendar 幽灵项删除后清单为空数组（10 个功能域均已非空），
  // 原来的 `plan.length > 0` 隐含「永远存在空域」的过期假设，与空数组形态冲突；
  // 双向一致性仍由下面 unexpectedEmpty.length === 0 与 dead/ghost 三项守住。
  const pass =
    !planError && Array.isArray(plan) &&
    dead.length === 0 && ghost.length === 0 && weak.length === 0 &&
    unexpectedEmpty.length === 0 &&
    trackedCallTotal === 1;

  return {
    pass,
    expect:
      '空域豁免清单每条都要有 reason 与 plan、目录真实存在、**当前确实是空的**（有 .ft.mjs 即死项）；' +
      '反过来任何空域都必须在清单里（否则是意外空域）；' +
      '且「tools/ft 是否被 git 跟踪」这个事实全仓只有一处判据（多一处就是两句可能互相矛盾的真话）',
    actual: {
      planFile: 'tools/ft/cases/.empty-domains.json',
      planError,
      rows,
      dead,
      ghost,
      weak,
      emptyDomains,
      unexpectedEmpty,
      trackedCalls,
      trackedCallTotal,
      note:
        '死项（dead）不会误红、只会误绿：目录真被搬空时没人叫。意外空域（unexpectedEmpty）是同一件事的反面，' +
        '两条都由本用例判，FT-66 不再重复。幽灵项（ghost）会让清单与结构脱钩。' +
        'trackedCallTotal 期望恰好 1（FT-55）；P-163 之前是 2（FT-55 + FT-66）',
    },
  };
});
