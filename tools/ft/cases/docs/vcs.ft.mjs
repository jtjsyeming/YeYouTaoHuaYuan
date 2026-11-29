// 文档根的版本控制归属（原「迁移」组，C-90 迁入）
// 编号：FT-45
// 来源：2026-11-17 批 C 域迁移（C-84~C-91，《49》§3）。用例体逐字搬迁，只改两处：
//   group 由批次名改为所在域目录名（FT-66 要求）、BASE 常量改为 getBase()（--base 仍由根入口 setBase）。

import fs from 'node:fs';
import path from 'node:path';
import { ft } from '../../runner/index.mjs';
import { DOC_ROOT, ROOT } from '../../runner/static.mjs';


ft('FT-45', 'docs', '迁出后的文档根是否仍处于版本控制之下', async () => {
  const findGit = d => {
    let cur = path.resolve(d);
    for (;;) {
      if (fs.existsSync(path.join(cur, '.git'))) return cur;
      const p = path.dirname(cur);
      if (p === cur) return null;
      cur = p;
    }
  };
  let mdCount = 0;
  const walk = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== '.git') walk(p); }
      else if (e.name.endsWith('.md')) mdCount++;
    }
  };
  if (fs.existsSync(DOC_ROOT)) walk(DOC_ROOT);
  const docGit = findGit(DOC_ROOT), wsGit = findGit(ROOT);
  // 判据改写（2026-11-08 13:25 用户明确「P-038 由我自己控制」）：文档根不进工程 git 是
  // **设计接受的现状**，不是缺陷、不是待办。继续让本用例判红只会制造长期假红并误导台账，
  // 故降级为仅登记事实的 info 项。**这不是现象消失**：docGitRoot 仍为 null。
  return {
    pass: true, kind: 'info',
    expect: '仅登记事实，不判对错：文档根是否纳入版本控制由用户本人决定（P-038 设计接受）',
    actual: { docRoot: DOC_ROOT, docGitRoot: docGit, workspaceGitRoot: wsGit,
      mdFilesOutsideGit: docGit ? 0 : mdCount, mdCount,
      ownerDecision: '用户本人控制（2026-11-08 13:25）', designAccepted: true,
      note: '工作区仓库的提交历史仍保有迁移前的文档内容；新位置由用户自行管理。判据由门禁降为 info，属口径对齐而非修复' },
  };
});
