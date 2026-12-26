// 文档迁出后的引用与互引（原「迁移」组，C-90 迁入）
// 编号：FT-38 / FT-43
// 来源：2026-11-17 批 C 域迁移（C-84~C-91，《49》§3）。用例体逐字搬迁，只改两处：
//   group 由批次名改为所在域目录名（FT-66 要求）、BASE 常量改为 getBase()（--base 仍由根入口 setBase）。

import fs from 'node:fs';
import path from 'node:path';
import { ft } from '../../runner/index.mjs';
import { docRootExists, docRootMissing, DOC_ROOT, ROOT, readSrc } from '../../runner/static.mjs';


// ═══════════════ 迁移专项：2026-11-08 设计文档迁出工作区 ═══════════════
// 本组用例由「文档整体移出仓库」这一变更驱动，独立实现，不复用既有 e2e 断言。
// 关注点：可执行资产中的旧路径是否失效、历史报告可读性、站点运行时是否解耦、归档目录可写性。

ft('FT-38', 'docs', '自研 FT 自身的静态文档引用在文档迁出后是否仍可解析', async () => {
  if (!docRootExists) return docRootMissing();
  const src = readSrc('tools/ft/functiontest.mjs');
  const re = /(?:read|readSrc)\(\s*'((?:jtjsym|tools|Test|README|\.github|1设计文档)[^']*)'\s*\)/g;
  const refs = [...new Set([...src.matchAll(re)].map(m => m[1]))];
  const missing = refs.filter(p => !fs.existsSync(path.join(ROOT, p)));
  const legacy = [...src.matchAll(/path\.join\(ROOT,\s*'([^']*1设计文档[^']*)'\)/g)].map(m => m[1]);
  return {
    pass: missing.length === 0 && legacy.length === 0 && fs.existsSync(DOC_ROOT),
    expect: '所有静态 read()/readSrc() 路径应能在工作区内解析；不得再以 ROOT 拼接已迁出的旧文档根；新文档根必须存在',
    actual: { docRoot: DOC_ROOT, docRootExists: fs.existsSync(DOC_ROOT),
      staticRefs: refs.length, missing, legacyRootJoins: legacy,
      note: '迁移前 FT-16 在 readFileSync 旧路径上抛 ENOENT，被判为 error；FT-26 因 existsSync 兜底静默降级为事实失真' },
  };
});


// FT-43（P-036 / C-77）：**"出现次数"类静态守卫必须带"这条命中到底指什么"的分类**。
// 旧写法只报 legacyRefs 一个数字：64 → 67 → 77 逐次增长，而没有一处是缺陷回退 ——
// 增长全来自"讨论这件事的文档自己"（每举一次旧路径例子就 +1）。这类数字只会单调上涨。
// 判据改成**四分类 + 只判现行台账**：
//   OK_BASE   —— 按 GitHub 根（ROOT/..）能打开：这是"文档根在哪"的正确写法，不能改；
//   REAL_DEBT —— 按 GitHub 根打不开、去掉一层 `1设计文档/` 后按文档根能打开：真欠账；
//   TEMPLATE  —— 两边都打不开（`YYYY-MM-DD-<主题>` 之类占位符）：永远解析不到，不能计入欠账；
//   ELLIPSIS  —— 含 `…`（`1设计文档/…`）：省略写法，不能改。
// `ledgerRealDebt`（现行台账 + 现行规范）是判据；`historyRealDebt`（历史报告/执行记录）只登记当余额，永不判红。
ft('FT-43', 'docs', '新文档根内部仍以旧相对路径互引的规模', async () => {
  const BASE_ROOT = path.resolve(ROOT, '..');   // GitHub 根：`1设计文档/` 就是在这一层解析的
  const classify = ref => {
    if (ref.includes('…')) return 'ELLIPSIS';
    const raw = ref.replace(/[（(【《「，。；：、！？]+$/u, '').replace(/\/+$/, '');
    if (fs.existsSync(path.join(BASE_ROOT, raw))) return 'OK_BASE';
    // 去掉一层 `1设计文档/` 后落到文档根能打开 ⇒ 这条按 GitHub 根是错的，按文档根才是本意
    if (fs.existsSync(path.join(DOC_ROOT, raw.replace(/^1设计文档\//, '')))) return 'REAL_DEBT';
    return 'TEMPLATE';
  };

  let files = 0;
  const counts = { OK_BASE: 0, REAL_DEBT: 0, TEMPLATE: 0, ELLIPSIS: 0 };
  const ledgerHits = [];      // 现行台账 / 现行规范里的真欠账（判据）
  const historyHits = [];     // 历史证据里的真欠账（只登记）
  const samples = [];
  const isLedger = rel =>
    rel.startsWith('1代码结构与更新记录' + path.sep) || rel === path.join('3测试报告', '测试代码规范.md');

  const walk = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.md')) {
        const rel = path.relative(DOC_ROOT, p);
        const text = fs.readFileSync(p, 'utf8');
        const refs = [...text.matchAll(/1设计文档\/[^\s`"')\]]*/g)].map(m => m[0]);
        if (!refs.length) continue;
        files++;
        for (const r of refs) {
          const kind = classify(r);
          counts[kind]++;
          if (kind !== 'REAL_DEBT') continue;
          const hit = { file: rel, ref: r };
          (isLedger(rel) ? ledgerHits : historyHits).push(hit);
          if (samples.length < 12) samples.push({ ...hit, kind });
        }
      }
    }
  };
  if (fs.existsSync(DOC_ROOT)) walk(DOC_ROOT);

  const total = counts.OK_BASE + counts.REAL_DEBT + counts.TEMPLATE + counts.ELLIPSIS;
  return {
    pass: ledgerHits.length === 0,      // 判据只有这一条；历史档余额永不判红
    kind: 'pass',
    expect: '现行台账（1代码结构与更新记录/）与现行规范（3测试报告/测试代码规范.md）内不得有"按 GitHub 根打不开、去掉一层前缀才打得开"的旧相对引用；历史报告/执行记录里的存量只登记',
    actual: {
      filesWithLegacyRefs: files,
      total,
      counts,
      ledgerRealDebt: ledgerHits.length,
      ledgerHits,
      historyRealDebt: historyHits.length,
      historyHits,
      samples,
      note: 'TEMPLATE 类（占位符）永远解析不到 ⇒ 任何"全部清零"的判据都恒红；OK_BASE 按 GitHub 根能解析 ⇒ 不能改',
    },
  };
});
