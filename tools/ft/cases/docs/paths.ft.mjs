// 文档根路径残留（原「迁移」组，C-90 迁入）
// 编号：FT-39 / FT-42
// 来源：2026-11-17 批 C 域迁移（C-84~C-91，《49》§3）。用例体逐字搬迁，只改两处：
//   group 由批次名改为所在域目录名（FT-66 要求）、BASE 常量改为 getBase()（--base 仍由根入口 setBase）。

import fs from 'node:fs';
import path from 'node:path';
import { ft } from '../../runner/index.mjs';
import { ROOT } from '../../runner/static.mjs';


ft('FT-39', 'docs', '工作区可执行资产是否仍指向已删除的文档旧根', async () => {
  const targets = ['README.md', '.github/workflows/tests.yml', 'tools/e2e/package.json',
    'tools/e2e/playwright.config.mjs', 'tools/e2e/tests/helpers.mjs', '.vscode/tasks.json'];
  const out = [];
  for (const rel of targets) {
    const p = path.join(ROOT, rel);
    if (!fs.existsSync(p)) continue;
    const s = fs.readFileSync(p, 'utf8');
    const refs = [...new Set([...s.matchAll(/1设计文档\/[^\s`"')\]]*/g)].map(m => m[0]))];
    const broken = refs.filter(r => !fs.existsSync(path.join(ROOT, r)));
    out.push({ file: rel, refs: refs.length, broken });
  }
  const totalBroken = out.reduce((n, o) => n + o.broken.length, 0);
  return {
    pass: totalBroken === 0,
    expect: 'README / CI / e2e 配置中出现的文档路径应仍能按工作区根解析（CI 与 e2e 本就不引用文档路径）',
    actual: { assets: out, totalBroken,
      note: '按文档所在目录（工作区根）解析；新文档根命中不算数，因为引用者没写新根' },
  };
});


ft('FT-42', 'docs', '定时任务执行历史中的报告目录仍写工作区旧根', async () => {
  const base = path.join(ROOT, '.workbuddy/memory/automations');
  const dirs = fs.existsSync(base) ? fs.readdirSync(base) : [];
  const hits = [];
  for (const d of dirs) {
    const p = path.join(base, d, 'memory.md');
    if (!fs.existsSync(p)) continue;
    const s = fs.readFileSync(p, 'utf8');
    const refs = [...new Set([...s.matchAll(/1设计文档\/[^\s`"')\]]*/g)].map(m => m[0]))];
    if (refs.length) hits.push({ automation: d, refs,
      oldRootResolvable: refs.some(r => fs.existsSync(path.join(ROOT, r))) });
  }
  return {
    pass: true, kind: 'info', expect: '仅登记事实，不判对错',
    actual: { automationCount: dirs.length, hits,
      note: '执行历史里的路径是当时事实，不应回改；但若定时任务据此决定报告落盘位置，会在工作区重建旧目录，造成报告分裂。本次未调用自动化接口核实其当前配置' },
  };
});
