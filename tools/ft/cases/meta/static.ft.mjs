// 工程静态巡检（源码事实 / 修复一致性 / CI 与治理）
// C-83 起从根入口 `functiontest.mjs` 迁至 `cases/meta/`（group 由批次名 `本轮`/`R`/`H`/`静态`/`全站`
// 统一改为 `meta`）。这些用例测的不是任何一局游戏，而是**工程本身**：
// 路由与备案、源码静态事实、CI 覆盖、台账与提交的同步、套件自己还在不在。
// 放在 9 个功能域里任何一个都会给读代码的人错误暗示，故独立成第 10 个域（详见《49》§3.2）。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ft, CASES, DISCOVERED, getBase } from '../../runner/index.mjs';
import { fresh, open, sleep } from '../../runner/browser.mjs';
import { docRootExists, docRootMissing, existsSrc, existsDoc, readSrc, readDoc, ROOT, TEST_ROOT, DOC_ROOT, gitOut, listTestFiles } from '../../runner/static.mjs';


ft('FT-16', 'meta', '工程静态事实巡检（编码 / 死代码 / 文档一致性 / CI / 已知缺陷）', async () => {
  if (!docRootExists) return docRootMissing();
  const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const css = read('jtjsym/jtjsym/wwwroot/css/site.css');
  const cssBytes = fs.readFileSync(path.join(ROOT, 'jtjsym/jtjsym/wwwroot/css/site.css'));
  const garbled = css.split('\n').map((l, i) => ({ line: i + 1, text: l.trim() }))
    .filter(x => /[\u00c0-\u00ff]{3,}/.test(x.text)).slice(0, 6);
  const specCount = fs.readdirSync(path.join(ROOT, 'tools/e2e/tests')).filter(f => f.endsWith('.spec.mjs')).length;
  const workflows = fs.existsSync(path.join(ROOT, '.github/workflows'))
    ? fs.readdirSync(path.join(ROOT, '.github/workflows')) : [];
  const g2048 = read('jtjsym/jtjsym/Pages/MyPage/Game_2048.razor');
  const coding = read('jtjsym/jtjsym/Pages/MyPage/CodingPlace.razor');
  const tetris = read('jtjsym/jtjsym/Pages/MyPage/Tetris.razor');
  const lovetime = read('jtjsym/jtjsym/Pages/MyPage/LoveTime.razor');
  const readme = read('README.md');
  const statusDoc = readDoc('1代码结构与更新记录/夜游桃花源网站技术栈与代码结构现状.md');
  const facts = {
    siteCssGarbledCommentLines: garbled,
    siteCssUtf8Decodable: (() => { try { cssBytes.toString('utf8'); return true; } catch { return false; } })(),
    e2eSpecFiles: specCount,
    statusDocSpecCountClaim: /(\d+)\s*个 spec/.exec(statusDoc)?.[1] ?? null,
    workflowFiles: workflows,
    readmeSpellings: readme.split('\n').filter(l => /Gmae|tetris|俄罗斯方块|编程挑战/.test(l)).map(l => l.trim()),
    game2048UnusedInjection: /@inject NavigationManager Navigation/.test(g2048) && !/Navigation\./.test(g2048),
    codingPlaceDeadField: /private string CodeAnswer/.test(coding) && !/@CodeAnswer/.test(coding),
    pauseDoesNotStopDifficultyTimer: /private void PauseGame\(\)[\s\S]{0,220}?gameTimer\?\.Stop\(\);/.test(tetris)
      && !/PauseGame\(\)[\s\S]{0,220}?difficultyTimer\?\.Stop\(\)/.test(tetris),
    loveTimeYearsBuiltAtInitOnly: /Enumerable\.Range\(1950, DateTime\.Now\.Year - 1949\)/.test(lovetime),
    globalDivColorRule: /div\s*\{\s*[^}]*color:\s*#886D68/.test(css),
    // 旧判据只检测「文件里有没有这一行」，H-012 修复后该行仍在（只是移进了 dev guard），
    // 字段名因此产生假阳性。改为真正判断它是否落在 if (!IsDevelopment) 块之外。
    httpsRedirectPresent: /app\.UseHttpsRedirection\(\)/.test(read('jtjsym/jtjsym/Program.cs')),
    httpsRedirectOutsideDevGuard: (() => {
      const p = read('jtjsym/jtjsym/Program.cs');
      const i = p.indexOf('app.UseHttpsRedirection()');
      const b = p.indexOf('if (!app.Environment.IsDevelopment())');
      const close = p.indexOf('\n}', b);
      return i >= 0 && (b < 0 || i < b || i > close);
    })(),
  };
  return { pass: true, kind: 'info', expect: '仅登记事实', actual: facts };
});


ft('FT-26', 'meta', '修复一致性巡检：文档声称 / 判据口径 / 代码事实三者是否对齐', async () => {
  const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const g = read('jtjsym/jtjsym/Pages/MyPage/Game_2048.razor');
  const src = read('tools/ft/functiontest.mjs');
  const t = read('jtjsym/jtjsym/Pages/MyPage/Tetris.razor');
  const lt = read('jtjsym/jtjsym/Pages/MyPage/LoveTime.razor');
  const css = read('jtjsym/jtjsym/wwwroot/css/site.css');
  const docDir = path.join(DOC_ROOT, '2过程设计文件/202611');
  const docs = fs.existsSync(docDir)
    ? fs.readdirSync(docDir).filter(f => f.startsWith('19-修复文档'))
        .map(f => fs.readFileSync(path.join(docDir, f), 'utf8')).join('\n')
    : '';
  const facts = {
    doc19ClaimsFt09Pass: /FT-09 转 PASS/.test(docs),
    // 按用例边界切片，避免用固定长度正则跨段误配
    ft09ActuallyObserve: (() => { const a = src.indexOf("ft('FT-09'"), b = src.indexOf("ft('FT-10'");
      return a >= 0 && b > a && /kind: 'observe'/.test(src.slice(a, b)); })(),
    ft07GateDropsInstantReload: /pass: afterDom\.lost === 0/.test(src),
    ft06ReclassifiedToCloneSemantics: /克隆 sessionStorage/.test(src),
    loadingCssIsVisualOnly: /\.game-container\.session-loading[\s\S]{0,200}?opacity/.test(css)
      && /pointer-events:\s*none/.test(css),
    archiveCapIsUpperBoundNotExact: /score <= scoreCap/.test(g),
    restoreNoBestWrite: !/恢复分支[\s\S]{0,80}UpdateBestScore/.test(g),
    tetrisDisposeFirstLine: /public async ValueTask DisposeAsync\(\)\s*\{\s*Dispose\(\);/.test(t),
    loveTimeRefreshAllOnCallback: /anchorDates\[type\] = selectedDate;\s*RefreshAll\(\);/.test(lt),
    unusedNavigationInjection: /@inject NavigationManager Navigation/.test(g),
    pauseStillMissesDifficultyTimer: /private void PauseGame\(\)[\s\S]{0,220}?gameTimer\?\.Stop\(\);/.test(t)
      && !/PauseGame\(\)[\s\S]{0,220}?difficultyTimer\?\.Stop\(\)/.test(t),
  };
  return { pass: true, kind: 'info', expect: '仅登记事实，供报告区分「代码修复」与「判据/口径改写」', actual: facts };
});


ft('FT-37', 'meta', 'H-002/007/011 工程治理巡检：备案链接、CI YAML 覆盖、skip/fixme 与 test:all', async () => {
  const idx = readSrc('jtjsym/jtjsym/Pages/Index.razor');
  const yml = readSrc('.github/workflows/tests.yml');
  const pkg = JSON.parse(readSrc('tools/e2e/package.json'));
  const specDir = path.join(ROOT, 'tools/e2e/tests');
  // P-161 / 《67》§3.7（推荐 B）：扫描面从 `*.spec.mjs` 扩到**全部用例文件**（排除 helpers）。
  // 旧写法看不见 `release.manual.mjs` —— 而那正是"环境不具备"那一类，把它排除在
  // "守跳过"的守卫之外与主题相悖。扩完 `specFiles` 从 22 变 23，`FT-55` 的 `>= 18` 不受影响。
  const specs = fs.readdirSync(specDir).filter(f => f.endsWith('.mjs') && f !== 'helpers.mjs')
    .map(f => ({ file: f, src: fs.readFileSync(path.join(specDir, f), 'utf8') }));
  const all = specs.map(s => s.src).join('\n');
  // 只数**真调用**：release.manual.mjs 的说明注释里写了 `test.skip(!BASE)`（讲它已被删除），
  // 扫全文会把这句说明当成一条活 skip（实测 conditionalSkipCount=1 ⇒ 本用例假红）。
  // 与 FT-104 的口径一致：剥块注释 + 整行注释，行尾注释不动（避免切坏 URL 字符串）。
  const code = all.replace(/\/\*[\s\S]*?\*\//g, '')
    .split(/\r?\n/).filter(l => !/^[ \t]*\/\//.test(l)).join('\n');
  const prGrep = /run:\s*npx playwright test --project=chromium --grep "([^"]+)"/.exec(yml)?.[1] ?? '';
  const facts = {
    beianMiit: /beian\.miit\.gov\.cn/.test(idx),
    beianOld: /beian\.mps\.gov\.cn|www\.beian\.gov\.cn/.test(idx),
    ciJobs: (yml.match(/^  \w+:\s*$/gm) || []).length,
    ciHasUnitJob: /^  unit:/m.test(yml), ciHasE2eJob: /^  e2e:/m.test(yml),
    ciNoBaseUrlEnv: !/env:\s*\n\s*BASE_URL/.test(yml),
    ciHasDevelopmentEnv: /--environment Development/.test(readSrc('tools/e2e/playwright.config.mjs')),
    prGrep, d08CoveredByPrGreen: /D08/.test(prGrep),
    testAllIncludesUnit: /npm run test:unit/.test(pkg.scripts['test:all'] || '')
      && /dotnet test/.test(pkg.scripts['test:unit'] || ''),
    testD08Script: pkg.scripts['test:d08'] || null,
    fixmeCount: (code.match(/test\.fixme\s*\(/g) || []).length,
    conditionalSkipCount: (code.match(/test\.skip\s*\(/g) || []).length,
    specFiles: specs.length,
    unitTestProjectExists: fs.existsSync(path.join(ROOT, 'jtjsym/jtjsym.Tests/Game2048CoreTests.cs')),
  };
  // P-161：原 `kind:'info'` 升级为闸，并把**它自己统计了却不判**的两个数并入 `pass`
  // —— 守跳过的那条用例自己不判跳过，是《67》§1.3 点名的第 2 类"跑了不算"。
  return {
    pass: facts.beianMiit && !facts.beianOld && facts.ciHasUnitJob && facts.ciHasE2eJob
      && facts.testAllIncludesUnit && facts.unitTestProjectExists
      && facts.fixmeCount === 0 && facts.conditionalSkipCount === 0,
    expect:
      '备案链接指向工信部；CI 有 unit+e2e 两 job；test:all 串上 dotnet test；单测项目已入仓；' +
      '用例文件里 test.fixme / test.skip 计数必须为 0（含 *.manual.mjs —— 发布清单缺地址由 config 抛错，不再 skip）',
    actual: { facts,
      note: facts.d08CoveredByPrGreen ? '' : 'CI PR/push 的 --grep 不含 D08-，新增的 3 条 H-003 门禁用例在 PR 上永远不跑，只有夜间/手动全量才覆盖' },
  };
});
