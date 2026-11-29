// 测试基建的两条静态守卫（P-117 导航重试 / P-118 看护起站），编号 FT-97 / FT-98。
// 放在 `meta` 域：守的是"工程本身"，与任何一局游戏无关（对比 `lianliankan/leaderboard.ft.mjs` 的定位）。
//
// 两条都只判**静态事实**，不启站、不跑批：
//   · P-117 的自愈路径要真杀进程，自动化会引入"测试自己把站点杀了"的不可控；
//   · P-118 的六条验收在《55》§3.8 是手工清单。
// 静态守卫能守的恰恰是最容易退化的一环：**文档写了、脚本没落地**，或者**重试被改成吞错器**。
import { ft } from '../../runner/index.mjs';
import { readSrc, existsSrc } from '../../runner/static.mjs';

// 剥注释再判：静态判据被注释满足是本仓库反复踩过的假绿（《50》§4.2）。
// 这里尤其致命 —— `site-runner.mjs` 的注释里就写着 `--print-base`、`taskkill`、`lease-`，
// 不剥注释的话"脚本被换成空注释"也能全绿。
const stripComments = src => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .split('\n')
  .map(l => l.replace(/\/\/.*$/, ''))
  .join('\n');

/** 从 `signature` 出现处开始，按花括号配对取出函数体（含签名）。找不到返回空串。 */
const fnBody = (src, signature) => {
  const at = src.indexOf(signature);
  if (at < 0) return '';
  const open = src.indexOf('{', at);
  if (open < 0) return '';
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(at, i + 1);
    }
  }
  return '';
};


ft('FT-97', 'meta', '看护起站脚本与 webServer 二选一开关都已落地（P-118 / C-104）', async () => {
  const exists = existsSrc('tools/e2e/site-runner.mjs');
  const raw = exists ? readSrc('tools/e2e/site-runner.mjs') : '';
  const src = stripComments(raw);

  // 四个锚，各自对应一条会静默失效的设计口径（《55》§3.2~§3.5）：
  //   ① `taskkill`  —— Windows 上 child.kill() 杀不干净，应用会变孤儿继续占端口；
  //   ② `lease-`    —— 租借必须**每端口一份**，单文件会让两路 runner 互相覆盖；
  //   ③ `--print-base` —— 三态 CLI 契约（无参看护 / --print-base 纯读 / --stop）；
  //   ④ `path.resolve` + `import.meta.dirname` —— 路径从脚本自身算，否则从仓库根执行会指错目录。
  const anchor = {
    taskkill: /\btaskkill\b/.test(src),
    leasePerPort: /lease-\$\{port\}\.json|`lease-/.test(src),
    printBase: /--print-base/.test(src),
    selfRelativePath: /import\.meta\.dirname/.test(src) && /path\.resolve\(E2E_DIR/.test(src),
    // 秒退判死（无上限重启 = 日志炸弹 + TRIS-23 读到与真实原因无关的增量）
    fastDeathGuard: /FAST_DEATH_LIMIT/.test(src) && /process\.exit\(1\)/.test(src),
  };

  // §3.1 的二选一：有看护时 config 必须**完全不碰站点**。少了这个开关，
  // `BASE_URL=14075` + 站点恰在重启 ⇒ Playwright 起 14074 的站、死等 14075 到 180s ⇒ 整批红。
  const cfg = stripComments(readSrc('tools/e2e/playwright.config.mjs'));
  const switchOk = /PW_SITE_MANAGED/.test(cfg) && /webServer:\s*SITE_MANAGED\s*\?\s*undefined\s*:/.test(cfg);

  const pass = exists && Object.values(anchor).every(Boolean) && switchOk;

  return {
    pass,
    expect: 'tools/e2e/site-runner.mjs 存在（剥注释后）且命中 taskkill / 每端口租借 / --print-base / 自身相对路径 '
      + '四个锚 + 秒退判死；playwright.config.mjs 的 webServer 为 `SITE_MANAGED ? undefined : {…}`',
    actual: { exists, bytes: raw.length, ...anchor, switchOk },
  };
});


ft('FT-98', 'meta', '导航重试只对连接类错误开小口，且没有退化成吞错器（P-117 / C-104）', async () => {
  const src = stripComments(readSrc('tools/e2e/tests/helpers.mjs'));

  // ① 白名单**恰好 4 项**：多一项就是把"另一种错误"也吞掉了，少一项就是某类连接故障不再自愈。
  const listSrc = (/const TRANSIENT_GOTO = \[([\s\S]*?)\]/.exec(src) || [])[1] || '';
  const items = [...listSrc.matchAll(/'([^']+)'/g)].map(m => m[1]);
  const fourExact = items.length === 4;
  const expected = ['ERR_CONNECTION_REFUSED', 'ERR_CONNECTION_RESET', 'ERR_EMPTY_RESPONSE', 'fetch failed'];
  const namesOk = expected.every(n => items.includes(n));

  const loop = fnBody(src, 'async function navigateWithRetry');

  // ② 预算按墙钟算（数次数时最坏 5×20s=100s，症状从"报错"变"卡住"）
  const wallClockBudget = /Date\.now\(\)\s*-\s*t0\s*>\s*GOTO_BUDGET_MS/.test(loop);
  // ③ 失败导航的记账要回滚（否则每个失败用例的快照都带一条旧的 CONNECTION_REFUSED）
  const netRollback = /page\.__net\.splice\(mark,\s*failed\)/.test(loop);
  // ④ 重试必须可见
  const warnVisible = /console\.warn/.test(loop);
  // ⑤ 白名单外的错误必须原样抛（有 `throw e`），且不能出现裸 `catch {}` —— 那正是吞错器的形状
  const rethrows = /throw e;/.test(loop);
  const noBareCatch = !/catch\s*\{\s*\}/.test(loop);
  // ⑥ 两条导航入口都走同一个 helper：`open()` 用 gotoWithRetry，`openLlk()` 的 reload 用 reloadWithRetry
  const openUses = /await gotoWithRetry\(page,\s*path\)/.test(src);
  const reloadUses = /await reloadWithRetry\(page\)/.test(src);

  return {
    pass: fourExact && namesOk && wallClockBudget && netRollback && warnVisible && rethrows && noBareCatch && openUses && reloadUses,
    expect: 'helpers.mjs（剥注释后）的 TRANSIENT_GOTO 恰好 4 项且为连接类错误；navigateWithRetry 内有墙钟预算、'
      + '__net 回滚、console.warn、throw e，且没有裸 catch {}；open() 走 gotoWithRetry、openLlk() 的 reload 走 reloadWithRetry',
    actual: { items, fourExact, namesOk, wallClockBudget, netRollback, warnVisible, rethrows, noBareCatch, openUses, reloadUses },
  };
});
