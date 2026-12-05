// 台账 hash 回填（P-165 / 《67》§5.10）：`npm run ledger:fill`
//
// 要治的是这个真空：《更新记录》在仓库**外**（`1设计文档/1夜游桃花源/`，不进 git），
// 提交代码与回填台账之间有几秒到几分钟的窗口。窗口内跑 FT-78，`git status` 干净、
// 台账也确实还没抄 ⇒ FT-78 红得对，但红得没信息（误以为是台账写错了）。
//
// 本脚本只做一件事：把**顶部日期条目**下的 `（未提交）` 占位替换成当前 HEAD 短 hash。
// 设计上刻意保守 —— 只动占位符，不改已经写好的 hash：
//   · 顶部条目可能是别人的提交，自动改 hash 会把两条记录串成一条；
//   · 只替换占位，改错了也一眼能看出来（占位符本来就在说"这里还没填"）。
//
// 用法：
//   npm run ledger:fill            # 写入
//   npm run ledger:fill -- --dry   # 只看会改什么
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const DOC_ROOT = process.env.JTJSYM_DOCS
  ? path.resolve(process.env.JTJSYM_DOCS)
  : path.resolve(ROOT, '..', '1设计文档', '1夜游桃花源');
const LEDGER = path.join(DOC_ROOT, '1代码结构与更新记录', '更新记录.md');

const DRY = process.argv.includes('--dry');

const git = (...a) => execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8' }).trim();
const head = git('rev-parse', '--short', 'HEAD');
const headDate = git('log', '-1', '--format=%cd', '--date=short');

if (!fs.existsSync(LEDGER)) {
  console.error(`[ledger:fill] 找不到《更新记录》：${LEDGER}\n  可用 JTJSYM_DOCS 指定文档根。`);
  process.exit(2);
}

const lines = fs.readFileSync(LEDGER, 'utf8').split('\n');
// 找第一条 `## YYYY-MM-DD` 标题行，然后只扫到下一个同级标题之前。
const start = lines.findIndex(l => /^## \d{4}-\d{2}-\d{2}\s/.test(l));
if (start < 0) {
  console.error('[ledger:fill] 《更新记录》里没有任何 `## YYYY-MM-DD` 条目。');
  process.exit(2);
}
const topDate = /^## (\d{4}-\d{2}-\d{2})/.exec(lines[start])[1];
let end = lines.length;
for (let i = start + 1; i < lines.length; i++) {
  if (/^## /.test(lines[i])) { end = i; break; }
}

const placeholders = [];
for (let i = start; i < end; i++) {
  // **只改日期条目自己的标题行**（`## 2026-12-05　…`），不碰正文。
  // 正文里也会出现这四个字，而且是纯叙述（"不写（未提交）"这种历史说明），
  // FT-78 的注释里记过这个假红：11-17 第 60 行那句被当成真占位。标题行才是提交栏。
  if (!/^## \d{4}-\d{2}-\d{2}\s/.test(lines[i])) continue;
  if (lines[i].includes('（未提交）')) placeholders.push(i);
}

if (!placeholders.length) {
  const existing = /`([0-9a-f]{7,40})`/.exec(lines.slice(start, end).join('\n'))?.[1] ?? null;
  if (existing && !head.startsWith(existing) && !existing.startsWith(head)) {
    console.warn(
      `[ledger:fill] 顶部条目（${topDate}）已回填 \`${existing}\`，与 HEAD \`${head}\` 不一致。\n` +
        '  **不会自动改写已经写好的 hash**：可能是别人的提交、也可能是你还没提交。\n' +
        '  确认后请手工改，或先把该条目恢复成（未提交）再跑本脚本。',
    );
    process.exit(1);
  }
  console.log(`[ledger:fill] 顶部条目（${topDate}）已回填 ${existing ?? '(无 hash)'}，无需改动。HEAD=${head}`);
  process.exit(0);
}

// 只替换占位符，保留其余排版。两种形态都要认：
//   `## 2026-12-05　`（未提交）`　标题`  ← 占位被反引号包着（《更新记录》的现行排版）
//   `## 2026-12-05　（未提交）　标题`    ← 裸占位
// 先吃掉带反引号的那种，否则替换完会得到 ``hash``（双反引号），肉眼像 Markdown 空代码块。
const changed = lines.slice();
const fill = line =>
  line.replace(/`（未提交）`/g, '`' + head + '`').replace(/（未提交）/g, '`' + head + '`');
for (const i of placeholders) changed[i] = fill(changed[i]);

const diff = placeholders.map(i => ({
  line: i + 1,
  before: lines[i].trim().slice(0, 120),
  after: changed[i].trim().slice(0, 120),
}));

if (DRY) {
  console.log(`[ledger:fill] --dry：顶部条目（${topDate}，与 HEAD 提交日期 ${headDate} 对比）将改 ${diff.length} 行：`);
  for (const d of diff) console.log(`  L${d.line}\n    - ${d.before}\n    + ${d.after}`);
  process.exit(0);
}

fs.writeFileSync(LEDGER, changed.join('\n'), 'utf8');
console.log(`[ledger:fill] 顶部条目（${topDate}）已把 ${diff.length} 处「（未提交）」回填为 \`${head}\`。`);
for (const d of diff) console.log(`  L${d.line}  ${d.after}`);
