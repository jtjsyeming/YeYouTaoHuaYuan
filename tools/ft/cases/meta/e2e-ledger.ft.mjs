// FT-104 e2e 账目守卫（P-164 / P-174 / P-176 / 《67》v2.2 §3.7）
//
// 守四件事，都是"屏幕上看着没问题、实际什么都没验"的形态：
//   ① 恒真断言 `check(id, true, …)` —— 永远绿、占一个编号，对"在断言什么"贡献为 0（NF-10 曾是全仓唯一一处）。
//   ② `test.skip(` / `test.fixme(` —— 默认门禁的跳过数必须恒为 0。发布清单也不再 skip（缺地址由 config 抛错）。
//   ③ 框架噪声白名单的**制度**：每条必须带"登记日期 + 复现率 + 到期复核日期"，且禁止全匹配型通配正则。
//   ④ 收集口径：`PW_RELEASE=1` 比默认档多出的条数，必须等于 `release.manual.mjs` 里 `test(` 的个数。
//      这条把"发布清单有没有被漏收集/多收集"从"读配置才知道"变成一条可复算的命令。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ft } from '../../runner/index.mjs';
import { ROOT, readSrc } from '../../runner/static.mjs';

const E2E = path.join(ROOT, 'tools/e2e');
const TESTS = path.join(E2E, 'tests');

/**
 * 剥掉**整行注释**再扫。
 * 不剥会踩两次：① P-164 的说明注释里写着"原来是 check('NF-10', true, …)"，
 * 被当成真断言 ⇒ 自己把刚修好的东西判红；② `test.skip(!BASE)` 同样出现在注释里。
 * 只剥行首注释、不剥行内 —— 无脑去 `//` 会把 `https://…` 后面的整段吃掉。
 */
const stripLineComments = src =>
  src.split('\n').map(l => (/^\s*\/\//.test(l) ? '' : l)).join('\n');

/** 读 tests/ 下所有用例文件（含 *.manual.mjs）；helpers 不是用例，但不能排除 —— 白名单住在里面。 */
const listTestFiles = () =>
  fs.readdirSync(TESTS).filter(f => f.endsWith('.mjs')).sort();

/** 跑一次 `--list` 取条数；失败返回 null（不抛，让判据自己说清"没数出来"）。 */
function listTotal(extraEnv) {
  const cli = path.join(E2E, 'node_modules', 'playwright', 'cli.js');
  try {
    const out = execFileSync(process.execPath, [cli, 'test', '--list'], {
      cwd: E2E,
      encoding: 'utf8',
      env: { ...process.env, ...extraEnv },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const m = /Total:\s*(\d+)\s+tests?/.exec(out);
    return m ? Number(m[1]) : null;
  } catch (e) {
    const out = `${e.stdout ?? ''}${e.stderr ?? ''}`;
    const m = /Total:\s*(\d+)\s+tests?/.exec(out);
    return m ? Number(m[1]) : null;
  }
}

ft('FT-104', 'meta', 'e2e 账目：无恒真断言、无 test.skip、噪声白名单有到期日、收集口径可对账', async () => {
  const files = listTestFiles();
  const srcOf = f => fs.readFileSync(path.join(TESTS, f), 'utf8');

  // ① 恒真断言。正则按 v2.2 §S5 修正过：认单引号**和**双引号（旧写法只认单引号，
  //    双引号写法的恒真断言会静默漏网）。
  const alwaysTrue = [];
  for (const f of files) {
    const src = stripLineComments(srcOf(f));
    const hits = src.match(/check\(\s*['"][A-Z0-9-]+['"]\s*,\s*true\b/g) || [];
    if (hits.length) alwaysTrue.push({ file: f, count: hits.length, sample: hits.slice(0, 3) });
  }

  // ② test.skip / test.fixme。只看**行首**（允许缩进），避免把注释里的
  //    `test.skip(!BASE)` 当成真调用 —— 那正是 P-164 删掉的那一行。
  const skips = [];
  for (const f of files) {
    const src = stripLineComments(srcOf(f));
    const hits = src.match(/^[ \t]*test\.(skip|fixme)\s*\(/gm) || [];
    if (hits.length) skips.push({ file: f, count: hits.length });
  }

  // ③ 白名单制度。解析 `export const FRAMEWORK_NOISE = [ … ]` 块，逐条看注释与正则。
  const helpers = readSrc('tools/e2e/tests/helpers.mjs');
  const block = (/export const FRAMEWORK_NOISE = \[([\s\S]*?)\n\];/.exec(helpers) ?? [])[1] ?? '';
  const noiseRows = [];
  let pendingMeta = null;
  for (const raw of block.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('//')) {
      // 注释行：累积"这一条正则上面的说明"
      pendingMeta = { text: line.replace(/^\/\/\s*/, ''), hasRegister: /登记/.test(line), hasRate: /复现率/.test(line), hasExpiry: /到期复核/.test(line) };
      continue;
    }
    const re = /^\/(.+)\/([a-z]*),?\s*(\/\/.*)?$/.exec(line);
    if (!re) continue;
    const body = re[1];
    // 全匹配型通配：`.+` / `.*` 单独成体 = 把 pageerror 全吞了
    const wildcard = /^(\.\+|\.\*)$/.test(body);
    noiseRows.push({
      pattern: body,
      wildcard,
      hasRegister: !!pendingMeta?.hasRegister,
      hasRate: !!pendingMeta?.hasRate,
      hasExpiry: !!pendingMeta?.hasExpiry,
      note: pendingMeta?.text ?? null,
    });
    pendingMeta = null;
  }
  const noiseBad = noiseRows.filter(r => r.wildcard || !r.hasRegister || !r.hasRate || !r.hasExpiry);

  // ④ 收集口径对账
  const manualSrc = srcOf('release.manual.mjs');
  const manualCount = (manualSrc.match(/^test\s*\(/gm) || []).length;
  const defTotal = listTotal({ PW_RELEASE: '' });
  const relTotal = listTotal({ PW_RELEASE: '1' });
  const delta = defTotal !== null && relTotal !== null ? relTotal - defTotal : null;

  const pass =
    alwaysTrue.length === 0 &&
    skips.length === 0 &&
    noiseRows.length > 0 && noiseBad.length === 0 &&
    delta !== null && delta === manualCount;

  return {
    pass,
    expect:
      'e2e 用例里不得有 check(id,true) 恒真断言；不得有 test.skip / test.fixme（含 *.manual.mjs）；' +
      'FRAMEWORK_NOISE 每条带登记日期+复现率+到期复核日期且不得是全匹配通配；' +
      'PW_RELEASE 档比默认档多出的条数必须等于 release.manual.mjs 的 test( 数',
    actual: {
      filesScanned: files.length,
      alwaysTrue,
      skips,
      noise: noiseRows,
      noiseBad,
      collect: { default: defTotal, release: relTotal, delta, manualCount },
      note:
        'P-164：NF-10 的 check(id,true) 已改 note()；发布清单的 test.skip(!BASE) 已删除，' +
        '缺 RELEASE_BASE_URL 时由 playwright.config.mjs 抛错（非 0 退出、不产出 skipped 账单）',
    },
  };
});
