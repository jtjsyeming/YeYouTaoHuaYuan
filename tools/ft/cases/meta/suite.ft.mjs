// 自研套件自身的资产与白名单覆盖
// C-83 起从根入口 `functiontest.mjs` 迁至 `cases/meta/`（group 由批次名 `本轮`/`R`/`H`/`静态`/`全站`
// 统一改为 `meta`）。这些用例测的不是任何一局游戏，而是**工程本身**：
// 路由与备案、源码静态事实、CI 覆盖、台账与提交的同步、套件自己还在不在。
// 放在 9 个功能域里任何一个都会给读代码的人错误暗示，故独立成第 10 个域（详见《49》§3.2）。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ft, CASES, DISCOVERED, getBase } from '../../runner/index.mjs';
import { fresh, open, sleep } from '../../runner/browser.mjs';
import { existsSrc, existsDoc, readSrc, readDoc, ROOT, TEST_ROOT, DOC_ROOT, gitOut, listTestFiles } from '../../runner/static.mjs';


ft('FT-51', 'meta', 'P-027 test:pr 白名单覆盖率与「新增 spec 必漏」机制性残余', async () => {
  const pkg = JSON.parse(readSrc('tools/e2e/package.json'));
  const script = pkg.scripts['test:pr'] || '';
  const grep = (/--grep\s+"([^"]+)"/.exec(script) || [])[1] || '';
  const re = grep ? new RegExp(grep) : null;
  const dir = path.join(ROOT, 'tools/e2e/tests');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.spec.mjs'));
  const titles = [];
  for (const f of files) {
    const s = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of s.matchAll(/\btest\(\s*['"`]([^'"`]+)['"`]/g)) titles.push({ file: f, title: m[1] });
  }
  const hit = re ? titles.filter(t => re.test(t.title)) : [];
  const perFile = files.map(f => ({ file: f,
    total: titles.filter(t => t.file === f).length,
    hit: hit.filter(t => t.file === f).length }));
  const zeroHit = perFile.filter(p => p.total > 0 && p.hit === 0);
  const ciCallsTestPr = /run:\s*npm run test:pr/.test(readSrc('.github/workflows/tests.yml'));
  const coverage = titles.length ? +(hit.length / titles.length * 100).toFixed(1) : 0;
  return {
    pass: ciCallsTestPr && zeroHit.length === 0 && coverage >= 85,
    expect: 'CI 只调 npm run test:pr；18 个 spec 中没有任何一个完全不进 PR；标题级覆盖率 ≥85%',
    actual: { grep, ciCallsTestPr, specFiles: files.length, titles: titles.length,
      hit: hit.length, coverage, zeroHit: zeroHit.map(p => p.file), perFile,
      missedTitles: titles.filter(t => !hit.includes(t)).map(t => `${t.file} :: ${t.title}`).slice(0, 15),
      note: '⚠ 机制性残余：子集仍是"编号前缀白名单"，新增 spec 的编号前缀若不手工登记依旧会漏；标题统计只数 test(...) 字面量，不含 test.fixme/skip' },
  };
});


ft('FT-55', 'meta', '自研 FT 资产完整且已入库（tools/ft）：编号连续、语法/CLI 可用、不被忽略', async () => {
  const self = path.join(TEST_ROOT, 'functiontest.mjs');
  const src = fs.readFileSync(self, 'utf8');
  // P-056 / C-77：编号来源改为**注册表**，不再扫根入口单文件的源码。
  // 旧写法 `^ft\('(FT-\d+)'` 只认 `Test/functiontest.mjs` 里的 63 条 ——
  // cases/ 下 9 个域 21 条（FT-64~84）永远在守卫之外，编号断号也发现不了。
  // `ft(id, group, name, fn)` 存进 CASES 的就是 `'FT-xx'` 字符串 ⇒ slice(3) 即号。
  const ids = CASES.map(c => Number(String(c.id).slice(3))).filter(n => Number.isInteger(n)).sort((a, b) => a - b);
  const max = ids.at(-1) ?? 0;
  // 编号完整性按实际最大号自适应（原硬编码 52，而脚本已到 63 —— 照抄会把 FT-53~63 全漏在守卫外）
  const missing = Array.from({ length: max }, (_, i) => i + 1).filter(n => !ids.includes(n));
  const dup = ids.filter((n, i) => ids.indexOf(n) !== i);
  let syntaxOk = true;
  try { execFileSync(process.execPath, ['--check', self], { windowsHide: true }); } catch { syntaxOk = false; }
  // P-158（2026-11-28）：FT 从 `Test/`（C-51 起不入库）迁入 `tools/ft/` 并**重新入库**，
  // 目的是让它能进 CI。C-51 的两条守卫因此整个反过来：
  // ① ls-files 非空 = 确实在库里（挡住有人又把 `tools/ft/` 加回 .gitignore）
  // ② check-ignore 无输出 = .gitignore 没有再排除它
  // 注意：这两条在**提交之前**必然红（文件还是未跟踪状态）—— 那是预提交态的正常现象，
  // 与 C-51 当年"提交后自愈"同性质。
  const tracked = gitOut('ls-files', 'tools/ft/').split('\n').filter(Boolean);
  const ignored = gitOut('check-ignore', 'tools/ft/functiontest.mjs').length > 0;
  const specDir = path.join(ROOT, 'tools/e2e/tests');
  const specFiles = fs.existsSync(specDir) ? fs.readdirSync(specDir).filter(f => f.endsWith('.spec.mjs')).length : 0;
  // C-84~C-91 起根入口只剩注册中心：`--only/--json/--base` 仍在它的 argv 解析里，
  // 但 `JTJSYM_DOCS`（文档根定位）随 runner 一起搬进了 `runner/static.mjs`。
  // 判据必须跟着事实走 —— 否则"文件被拆小"会被误判成"CLI 能力没了"。
  // 实测：迁移当天本行红（cliOk=false），而 `--only/--group/--json/--base` 四个参数全部正常。
  const staticPath = path.join(TEST_ROOT, 'runner', 'static.mjs');
  const staticSrc = fs.existsSync(staticPath) ? fs.readFileSync(staticPath, 'utf8') : '';
  const cliOk = /--only/.test(src) && /--json/.test(src) && /--base/.test(src) && /JTJSYM_DOCS/.test(staticSrc);
  const registeredFromCases = CASES.filter(c => String(c.id).slice(3) !== '' && DISCOVERED.some(d => d.ids.includes(c.id))).length;
  // P-076 / C-81：文档数字不能靠"每轮记得回填"，要有人看。
  // 写在 FT-55（它已经在数 CASES.length），不新开用例 —— 一个事实一个判据。
  // 只抓 `自研 FT 套件（**NN 条**` 这一处：其余计数各有口径（spec 数、单测数、e2e 条数），
  // 混在一个正则里会变成"改一处红一片"，守卫反而会被绕开。
  const roadmapPath = '1代码结构与更新记录/夜游桃花源网站技术栈与代码结构现状.md';
  const roadmapSrc = existsDoc(roadmapPath) ? readDoc(roadmapPath) : '';
  const docFtCount = Number((/自研 FT 套件（\*\*(\d+) 条\*\*/.exec(roadmapSrc) ?? [])[1]);
  // 文档根不在本机（只 clone 了代码仓）时**降级放行**，不判红 —— 与 FT-40 / FT-44 同口径。
  // 硬判会让这条变成"只有原作者机器能过"，换机必红。
  const docGuardOk = !roadmapSrc || docFtCount === ids.length;
  const pass = ids.length > 0 && missing.length === 0 && dup.length === 0 && syntaxOk && specFiles >= 18 && cliOk
    && tracked.length > 0 && !ignored && docGuardOk;
  return {
    pass,
    expect: '自研 FT 应编号连续（上限按注册表实际最大号自适应）、无重号、语法与 CLI 可用、e2e spec 不少于 18 份；且 tools/ft/ **在版本库内**（git ls-files 非空）且没被 .gitignore 排除（P-158 后 FT 要进 CI，不能停在库外）；《现状》正文的 FT 条数须与注册表一致（文档根缺席时放行）',
    actual: { currentCaseCount: ids.length, currentMax: max, missing, dup,
      casesFromDir: registeredFromCases, discoveredFiles: DISCOVERED.length,
      syntaxOk, specFiles, cliOk, trackedCount: tracked.length, tracked, ignored,
      docFtCount, registryCount: ids.length, docGuardOk,
      note: 'P-158 起 FT 定位由「本地完整性 + 未回潮」改为「入库完整性」：tools/ft/ 必须被 git 跟踪且不被忽略（它是 CI 的一步），代码内容仍不比对 HEAD 版本。C-81 起兼守《现状》的 FT 条数（P-076 三连复发的治本手段：回填只治症状）' },
  };
});
