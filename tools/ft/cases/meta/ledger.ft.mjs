// 台账 / 提交 / 文档一致性（元测试）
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


// 第 4/5 版报告的共同基线（2026-11-08 10:38「设计文档移出」）。随提交前进，不改。
const BASELINE_COMMIT = '03d4eeb';


ft('FT-52', 'meta', '本轮台账 / 文档与用户决策的一致性登记', async () => {
  if (!docRootExists) return docRootMissing();
  const status = readDoc('1代码结构与更新记录/夜游桃花源网站技术栈与代码结构现状.md');
  const log = readDoc('1代码结构与更新记录/更新记录.md');
  const logTop = log.slice(0, 6500);
  const ddir = path.join(DOC_ROOT, '2过程设计文件/202611');
  const d28 = fs.existsSync(ddir) ? fs.readdirSync(ddir).filter(f => f.startsWith('28-修复文档')) : [];
  const v2 = d28.find(f => f.includes('v2.0'));
  const v2text = v2 ? fs.readFileSync(path.join(ddir, v2), 'utf8').slice(0, 500) : '';
  const facts = {
    statusVersion: (/> 版本：(v[\d.]+)/.exec(status) || [])[1] ?? null,
    logHasC40: /C-40/.test(logTop), logHasC47: /C-47/.test(logTop),
    logCommitPlaceholder: /`（未提交）`/.test(logTop),
    d28Files: d28.length,
    d28v2StillPending: /状态：待实施/.test(v2text),
    logStillAsksP038: /P-038[\s\S]{0,80}(需用户拍板|git init)/.test(logTop),
    docRootMd: (() => { let n = 0; const w = d => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) { if (e.name !== '.git') w(p); } else if (e.name.endsWith('.md')) n++;
      }
    }; if (fs.existsSync(DOC_ROOT)) w(DOC_ROOT); return n; })(),
  };
  return {
    pass: true, kind: 'info', expect: '仅登记事实，不判对错（台账由实施方维护，测试角色不修改）',
    actual: { facts,
      note: '2026-11-08 13:25 用户明确「P-038 由我自己控制」：不进工程 git 属设计接受；台账若仍写「需用户拍板」即为文档与最新决策不同步' },
  };
});


ft('FT-53', 'meta', '提交后基线可引用：产品工作区洁净 + HEAD 可追溯到具体 commit', async () => {
  const porcelain = gitOut('status', '--porcelain').split('\n').filter(Boolean);
  // 测试资产（FT 套件）与本会话工作日志属于测试角色自身产物，不算「产品基线」脏。
  // P-158：FT 从 `Test/`（不入库）迁入 `tools/ft/` 并入库 ⇒ 改 FT 时 porcelain 会出现这些行，
  // 它们仍然不是产品改动，必须一起豁免，否则"改了用例就红"会把人逼去跳过整条闸。
  const testAsset = l => /functiontest\.mjs|\.workbuddy\/|tools\/ft\//.test(l);
  const productDirty = porcelain.filter(l => !testAsset(l));
  const head = gitOut('rev-parse', 'HEAD');
  const headShort = gitOut('rev-parse', '--short', 'HEAD');
  const headSubject = gitOut('log', '-1', '--format=%s');
  const since = Number(gitOut('rev-list', '--count', `${BASELINE_COMMIT}..HEAD`) || 0);
  const msgs = gitOut('log', '--format=%s', `${BASELINE_COMMIT}..HEAD`).split('\n').filter(Boolean);
  const untagged = msgs.filter(m => !/(P-\d{3}|H-\d{3}|C-\d+|docs|test|chore|fix|feat|style|refactor)/.test(m));
  const changedFiles = gitOut('diff', '--name-only', BASELINE_COMMIT, 'HEAD').split('\n').filter(Boolean);
  // P-160：`pass` 表达式仍在描述"可引用基线"这个终态（HEAD 可解析 / 提交带主题），
  // 只是给"产品侧脏"这一条加了相位资格 —— 它是 STATE_GATES 成员，开发中途必然脏，
  // 在 `--phase work` 下记 pending（不红），`precommit|ci` 下计红。判据本体一个字符没改。
  const shapeOk = head.length >= 7 && since >= 1 && untagged.length === 0;
  const state = !shapeOk ? 'fail' : productDirty.length === 0 ? 'pass' : 'pending';
  return {
    pass: state === 'pass',
    kind: state === 'pass' ? undefined : state,
    reason: state === 'pending' ? 'product-dirty' : state === 'fail' ? 'baseline-not-committed' : undefined,
    expect:
      '第 5 版报告的 16 个未提交改动应已落成可引用的 commit：HEAD 可解析、产品侧工作区零差异、每条提交带可识别主题；' +
      '开发中途的产品侧改动属"在途"（pending/product-dirty），不在 work 相位计红',
    actual: { head, headShort, headSubject, since, commitCount: msgs.length, untagged,
      porcelain, productDirty, changedFileCount: changedFiles.length, baselineState: state,
      note: '判据刻意不硬编码提交条数；新增提交后仍成立。tools/ft/ 下的测试资产未提交不判产品基线脏' },
  };
});


ft('FT-54', 'meta', '提交后台账 / 修复文档的状态同步事实登记', async () => {
  if (!docRootExists) return docRootMissing();
  const log = readDoc('1代码结构与更新记录/更新记录.md');
  const logTop = log.slice(0, 6500);
  const status = readDoc('1代码结构与更新记录/夜游桃花源网站技术栈与代码结构现状.md');
  const hashes = gitOut('log', '--format=%h', `${BASELINE_COMMIT}..HEAD`).split('\n').filter(Boolean);
  const ddir = path.join(DOC_ROOT, '2过程设计文件/202611');
  const d28 = fs.existsSync(ddir) ? fs.readdirSync(ddir).filter(f => f.startsWith('28-修复文档') && f.includes('v2.0')) : [];
  const v2text = d28.length ? fs.readFileSync(path.join(ddir, d28[0]), 'utf8').slice(0, 500) : '';
  const facts = {
    logStillUncommitted: /`（未提交）`/.test(logTop),
    logHasAnyNewHash: hashes.some(h => logTop.includes(h)),
    newHashes: hashes,
    statusVersion: (/> 版本：(v[\d.]+)/.exec(status) || [])[1] ?? null,
    d28v2StillPending: /状态：待实施/.test(v2text),
    logStillAsksP038: /P-038[\s\S]{0,80}(需用户拍板|git init)/.test(logTop),
    reportFiles: fs.existsSync(path.join(DOC_ROOT, '3测试报告'))
      ? fs.readdirSync(path.join(DOC_ROOT, '3测试报告')).filter(f => f.endsWith('.md')).length : 0,
  };
  return {
    pass: true, kind: 'info',
    expect: '仅登记事实、不判对错：台账与修复文档由实施方维护，测试角色按项目约定不修改《现状》《更新记录》',
    actual: { facts, note: '第 5 版 P-044 已登记同类不同步；本轮复核提交动作之后是否收敛' },
  };
});


ft('FT-63', 'meta', '本轮提交粒度与台账同步事实登记', async () => {
  if (!docRootExists) return docRootMissing();
  const c48 = gitOut('show', '--format=%s', '--name-only', 'efa1845');
  const commits = gitOut('log', '--format=%h %s', 'c414cc4..HEAD').split('\n').filter(Boolean);
  const log = readDoc('1代码结构与更新记录/更新记录.md');
  const status = readDoc('1代码结构与更新记录/夜游桃花源网站技术栈与代码结构现状.md');
  const facts = {
    head: gitOut('rev-parse', '--short', 'HEAD'), commits,
    efa1845Subjects: (c48.match(/C-\d+/g) || []),
    efa1845FileCount: c48.split('\n').filter(l => /\.(razor|css|js|mjs|md)$/.test(l)).length,
    statusVersion: (/> 版本：(v[\d.]+)/.exec(status) || [])[1] ?? null,
    logTopHasUncommitted: /`（未提交）`/.test(log.slice(0, 1500)),
    logTopHash: (/`([0-9a-f]{7})`/.exec(log.slice(0, 1500)) || [])[1] ?? null,
    porcelain: gitOut('status', '--porcelain').split('\n').filter(Boolean),
  };
  return {
    pass: true, kind: 'info',
    expect: '仅登记事实、不判对错：提交批次与台账由实施方维护，测试角色按项目约定不修改《现状》《更新记录》',
    actual: { facts,
      note: '关注两点：① efa1845 一个 commit 同时含 C-48（飘字+下移）与 C-49（四向装饰），与「一件事一批」约定的粒度关系；② 第 6 版 P-047 登记的「未提交占位未回填 hash」是否收敛' },
  };
});
