// 测试报告可读性与归档命名（原「迁移」组，C-90 迁入）
// 编号：FT-40 / FT-44
// 来源：2026-11-17 批 C 域迁移（C-84~C-91，《49》§3）。用例体逐字搬迁，只改两处：
//   group 由批次名改为所在域目录名（FT-66 要求）、BASE 常量改为 getBase()（--base 仍由根入口 setBase）。

import fs from 'node:fs';
import path from 'node:path';
import { ft } from '../../runner/index.mjs';
import { docRootExists, docRootMissing, DOC_ROOT, listReports } from '../../runner/static.mjs';


ft('FT-40', 'docs', '文档迁出后历史测试报告是否完整可读且总结表规格未损', async () => {
  if (!docRootExists) return docRootMissing();
  const dirs = ['1代码结构与更新记录', '2过程设计文件', '3测试报告', '9测试用例固定执行历史'];
  const present = dirs.filter(d => fs.existsSync(path.join(DOC_ROOT, d)));
  // 规范 §5 C9：报告路径统一取自 runner/static.mjs，含按月归档子目录（2026-11-08 起）
  const reportFiles = listReports();
  const desc = a => a.every((v, i) => i === 0 || a[i - 1] >= v);
  const tables = reportFiles.map(({ rel, full }) => {
    const s = fs.readFileSync(full, 'utf8');
    const rows = s.split('\n').filter(l => /^\| [PH]-\d+ /.test(l));
    const seg = { P: [], H: [] };
    for (const r of rows) {
      const c = r.split('|')[1].trim();
      seg[c[0]].push(parseInt(c.slice(2), 10));
    }
    return { file: rel, rows: rows.length,
      // 逐行切分要**放过 Markdown 的转义竖线** `\|`：那是把 `|` 写进单元格的**正确**写法，
      // 朴素 split('|') 会在转义竖线上多切一刀 ⇒ 合规的三列表被判成 4 格（P-149 那行就是这么红的）。
      // 取编号的 `r.split('|')[1]` 不用动：转义竖线永远出现在编号之后。
      badCols: rows.filter(r => r.split(/(?<!\\)\|/).length !== 5).length,
      pDesc: desc(seg.P), hDesc: desc(seg.H), pCount: seg.P.length, hCount: seg.H.length };
  });
  return {
    pass: present.length === 4 && tables.length >= 3
      && tables.every(t => t.badCols === 0 && t.pDesc && t.hDesc && t.rows > 0),
    expect: '四个子目录齐全；归档目录内历史报告总结表均严格三列、P/H 段内编号降序',
    actual: { subdirs: present, tables },
  };
});


ft('FT-44', 'docs', '测试报告归档目录可写，且按年月日命名不与历史冲突', async () => {
  if (!docRootExists) return docRootMissing();
  const dir = path.join(DOC_ROOT, '3测试报告');
  let writable = false, probeOk = false, existing = [];
  try { fs.accessSync(dir, fs.constants.W_OK); writable = true; } catch { /* no access */ }
  try {
    const probe = path.join(dir, '.__ft_write_probe__');
    fs.writeFileSync(probe, 'ft', 'utf8'); fs.unlinkSync(probe); probeOk = true;
  } catch { /* read-only */ }
  // 规范 §5 C9：existing 必须包含按月归档子目录里的历史报告，否则同日多轮命名守卫会失真
  const reportFiles = listReports();
  existing = reportFiles.map(x => x.rel);
  const d = new Date();
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayName = `${day}.md`;
  const todayAlreadyExists = reportFiles.some(x => x.name === todayName);

  // P-042 / C-77：同日多轮用 `YYYY-MM-DD-N.md`（N 从 2 起）——**追认现实，不是新发明**：
  // 3测试报告/202611/ 里本来就有 2026-11-08-2 ~ -5 四个后缀报告。
  // 旧写法只把 todayAlreadyExists 塞进 actual 当摆设（全仓无第二消费点），等于没守。
  let nextName = todayName;
  if (todayAlreadyExists) {
    let n = 2;
    while (reportFiles.some(x => x.name === `${day}-${n}.md`)) n++;
    nextName = `${day}-${n}.md`;
  }
  const nameOk =
    /^\d{4}-\d{2}-\d{2}(-\d+)?\.md$/.test(nextName) &&              // 形状合法
    !reportFiles.some(x => x.name === nextName) &&                   // 不撞已有文件
    (!todayAlreadyExists || /-\d+\.md$/.test(nextName));             // 同日第 N 轮必须带后缀
  const suffixedInHistory = reportFiles.filter(x => /-\d+\.md$/.test(x.name)).map(x => x.name);

  return {
    pass: writable && probeOk && existing.length >= 3 && nameOk,
    expect: '3测试报告/（含按月归档子目录）在新文档根下真实可写；本轮命名不与历史冲突（同日已有当天报告时必须退到 YYYY-MM-DD-N.md）',
    actual: { dir, writable, probeOk, todayName, todayAlreadyExists, nextName, nameOk,
      suffixedInHistory, existing,
      archiveDirs: [...new Set(existing.filter(x => x.includes('/')).map(x => x.split('/')[0]))] },
  };
});
