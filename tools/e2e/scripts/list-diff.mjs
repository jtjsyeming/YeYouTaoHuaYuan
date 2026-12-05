// 收集口径对账：默认档 / PW_RELEASE=1 档 / 差值（P-164 / 《67》§3.3）。
//
// 为什么要有这条命令：`release.manual.mjs` 是靠 testMatch 门控收集的，所以"发布清单有没有
// 被漏收集 / 多收集"在默认 `--list` 里完全看不见 —— 少 4 条与多 4 条都只体现为一个数字。
// 把差值和一个可数的事实（`release.manual.mjs` 里 `test(` 的个数）绑在一起，才可复算。
//
// 用法：npm run test:list:diff
// 退出码：0 = 差值对得上；1 = 对不上（人数与清单不同步，或收集门控坏了）。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const E2E = path.resolve(HERE, '..');
const CLI = path.join(E2E, 'node_modules', 'playwright', 'cli.js');

/** 跑一次 `--list`，返回 "Total: N tests in M files" 里的 N。 */
const listTotal = env => {
  const r = spawnSync(process.execPath, [CLI, 'test', '--list'], {
    cwd: E2E,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  const m = /Total:\s*(\d+)\s+tests?\s+in\s+(\d+)\s+files?/.exec(out);
  if (!m) {
    console.error('[list:diff] 解析 --list 失败，原始输出尾部：\n' + out.split('\n').slice(-8).join('\n'));
    process.exit(2);
  }
  return { tests: Number(m[1]), files: Number(m[2]) };
};

const main = listTotal({ PW_RELEASE: '' });
const release = listTotal({ PW_RELEASE: '1' });

// 发布清单里 `test(` 的真实个数（不是 `test.skip(`，也不是 `test.describe(`）。
const manualSrc = fs.readFileSync(path.join(E2E, 'tests', 'release.manual.mjs'), 'utf8');
const manualCount = (manualSrc.match(/^test\s*\(/gm) || []).length;

const delta = release.tests - main.tests;
const ok = delta === manualCount;

console.log(`默认档      ${main.tests} 条 / ${main.files} 文件`);
console.log(`PW_RELEASE  ${release.tests} 条 / ${release.files} 文件`);
console.log(`差值        ${delta}（release.manual.mjs 里 test( 共 ${manualCount} 条）`);
console.log(ok ? '[list:diff] ✓ 收集口径一致' : '[list:diff] ✗ 差值 ≠ 发布清单条数：某项被漏收集 / 多收集，或 testMatch 门控坏了');

process.exit(ok ? 0 : 1);
