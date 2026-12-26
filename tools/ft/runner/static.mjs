// 自研功能测试 · 静态事实读取（路径 / git）
// 规范 §5 C9：路径统一从这里取，禁止硬编码旧相对路径；读不到要显式降级并记录。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TEST_ROOT = path.resolve(HERE, '..');
// P-158：FT 从 `Test/` 移入 `tools/ft/` ⇒ 仓库根要多上溯一层（原来是仓库根的直接子目录）。
export const ROOT = path.resolve(TEST_ROOT, '..', '..');

/** 文档根在仓库外；允许 JTJSYM_DOCS 覆盖，便于换机复跑。 */
export const DOC_ROOT = process.env.JTJSYM_DOCS
  ? path.resolve(process.env.JTJSYM_DOCS)
  : path.resolve(ROOT, '..', '1设计文档', '1夜游桃花源');

/** P-190 / 方案 92 S1：文档根缺席的事实由 runner 统一导出，与报告字段 docRootExists 同口径。 */
export const docRootExists = fs.existsSync(DOC_ROOT);

/** P-190 / 方案 92 S1：文档根缺席时的统一降级载荷（work/precommit 不计红，ci 计红）。
 *  守卫只在「根不存在」时短路；根存在（哪怕内容残缺）仍走用例既有全量校验，不掩盖文档内容错误。 */
export const docRootMissing = () => ({
  pass: false,
  kind: 'degraded',
  degraded: true,
  reason: 'doc-root-missing',
  expect: '文档根存在 ⇒ 执行用例既有全量校验；根缺席 ⇒ 显式降级登记（doc-root-missing），work/precommit 不计红、ci 计红',
  actual: { docRootExists: false, docRoot: DOC_ROOT },
});

export const readSrc = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
export const readDoc = p => fs.readFileSync(path.join(DOC_ROOT, p), 'utf8');
export const existsSrc = p => fs.existsSync(path.join(ROOT, p));
export const existsDoc = p => fs.existsSync(path.join(DOC_ROOT, p));
export const existsTest = p => fs.existsSync(path.join(TEST_ROOT, p));

export const gitOut = (...args) => {
  try {
    return execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return ''; }
};

/** 列出全部测试报告（含按月归档子目录），返回 [{ name, rel, full }]。
 *  2026-11-08 20:09 起历史报告迁入 3测试报告/202611/，静态用例不能再只扫根目录。 */
export function listReports() {
  const root = path.join(DOC_ROOT, '3测试报告');
  const out = [];
  const walk = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (/^\d{4}-\d{2}-\d{2}(-\d+)?\.md$/.test(e.name)) {
        out.push({ name: e.name, rel: path.relative(root, full).replace(/\\/g, '/'), full });
      }
    }
  };
  if (fs.existsSync(root)) walk(root);
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

/** 递归列出 test 相对路径下的文件（跳过不存在目录，返回空数组而非抛错）。 */
export function listTestFiles(rel, suffix = '') {
  const dir = path.join(TEST_ROOT, rel);
  if (!fs.existsSync(dir)) return [];
  const out = [];
  const walk = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (!suffix || e.name.endsWith(suffix)) out.push(path.relative(TEST_ROOT, p).replace(/\\/g, '/'));
    }
  };
  walk(dir);
  return out.sort();
}
