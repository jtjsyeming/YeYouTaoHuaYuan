// C-69 / C-70（跳过清零）+ C-71 / C-72（历史回归闸）+ a092b9a / 7b12b4f（死引用清理）静态自检。
// 判据来自 2026-11-15/16 门禁实测：默认收集 190（chromium 182 + firefox 8），test:pr 171/171/0/0。
import { ft } from '../../runner/index.mjs';
import { docRootExists, docRootMissing, readSrc, readDoc, existsSrc } from '../../runner/static.mjs';

ft('FT-83', 'docs', '门禁跳过清零与死引用清理_静态判据仍在', async () => {
  if (!docRootExists) return docRootMissing();
  const cfg = readSrc('tools/e2e/playwright.config.mjs');
  const nf = readSrc('tools/e2e/tests/code_nf.spec.mjs');
  const readme = readSrc('README.md');
  const log = readDoc('1代码结构与更新记录/更新记录.md');
  const state = readDoc('1代码结构与更新记录/夜游桃花源网站技术栈与代码结构现状.md');

  const checks = {
    // 判的是"默认档必须回落到 undefined"（即不收集 *.manual.mjs），**不是变量叫什么名字**：
    // P-164 把条件从 `RELEASE` 扩成 `WANTS_RELEASE`（让 `npm run test:release` 也能命中
    // fail fast），旧正则写死 `RELEASE` 就误红了 —— 与 P-044「别把版本号写死」同一个病。
    '默认 testMatch 回落': /testMatch:\s*\w*RELEASE\s*\?[^\n]+:\s*undefined/.test(cfg),
    'firefox 只收 code_nf': /name:\s*'firefox'/.test(cfg) && /testMatch:\s*\/code_nf/.test(cfg),
    '排除 NF-01': cfg.includes('grepInvert: /NF-01 /'),
    '排除 NF-03': cfg.includes('grepInvert: /NF-03 /'),
    '没有误伤 NF-05': !/grepInvert:\s*\/NF-05/.test(cfg),
    'code_nf 无浏览器跳过': !/test\.skip\(browserName/.test(nf),
    '发布清单独立用例存在': existsSrc('tools/e2e/tests/release.manual.mjs')
      && /NF-07/.test(readSrc('tools/e2e/tests/release.manual.mjs')),
    'README 无 tetris.py 死引用': !/Mini-game\/tetris\.py/.test(readme) && !/^##\s+二、/m.test(readme),
    'C-69~C-72 均有 hash': ['445b1f5', '3368062', '5b5c9d4', '6697878']
      .every(h => log.includes(h)),
    '两次仓库清理有 hash': ['a092b9a', '7b12b4f'].every(h => log.includes(h)),
    // ⚠ 别把版本号写死（P-044 的活标本）：这里原本是 /v1\.47/，C-77 把《现状》升到 v1.48 后就误红了。
    //   要判的是"《现状》有版本号 + 收录了该缺陷"，不是"版本号恰好等于某个值"。
    '现状覆盖 D-34 且有版本号': /D-34/.test(state) && /> 版本：v1\.\d+/.test(state),
    // C-74~C-77 的四条"判据不能被改回去"（2026-11-16 新增）
    'C-74~C-77 均有条目': ['C-74', 'C-75', 'C-76', 'C-77'].every(c => log.includes(c)),
    'clickDir 默认 0': /const clickDir = async \(page, dir, settleMs = 0\)/.test(readSrc('tools/e2e/tests/helpers.mjs')),
    'moveOnce 条件等待在册': /export async function moveOnce\(page, dir, willChange/.test(readSrc('tools/e2e/tests/helpers.mjs')),
    'secsOf 含小时与天': /p\.d \* 86400 \+ p\.h \* 3600 \+ p\.mi \* 60 \+ p\.s/.test(readSrc('tools/e2e/tests/helpers.mjs')),
    'G2048-48/49 在册': ['G2048-48', 'G2048-49'].every(id => readSrc('tools/e2e/tests/d16_best_score.spec.mjs').includes(id)),
  };
  const missing = Object.keys(checks).filter(k => !checks[k]);
  return {
    pass: missing.length === 0,
    expect: '跳过清零、发布清单独立门控、README 死引用清理与两份台账的最近提交都能在静态资产里找到',
    actual: { checks, missing },
  };
});

ft('FT-84', 'docs', '消除跳变与降级误判的回归闸_关键判据未被削弱', async () => {
  const spec = readSrc('tools/e2e/tests/lianliankan.spec.mjs');
  const checks = {
    'LL-23 按格锚点': /llk-cell\[data-idx="\$\{A\}"\]\.is-gone/.test(spec),
    'LL-23 基线非兜底前置': /LL-23-基线非兜底['"]\s*,\s*before\.bg\s*!==\s*'0% 0%'/.test(spec),
    'LL-23 判据走背景位置': /LL-23-不跳变['"]\s*,\s*after\.bg\s*===\s*before\.bg/.test(spec),
    // C-111（v2.7）起 320 格位下方块变小、兜底字牌降成单字 ⇒ 断言名从「两字标」变「单字标」。
    // 这里锚的是**断言体**（`card.text.length === 1`）而不是标签名：改标签不会误红，改判据才会 ——
    // 名字是给人看的，闸是给测试看的，守卫应该守后者。
    'LL-24 字数闸在册': /LL-24-[^']*标',\s*card\.text\.length === 1/.test(spec) && /LL-24-米纸底/.test(spec),
    'LL-27 条目 200 场景锚': /LL-27-条目200/.test(spec) && /responseStatus/.test(spec),
    'LL-27 打桩场景锚': /LL-27-打桩生效/.test(spec) && /__llkProbeHits/.test(spec),
    'LL-28 退避恢复': /LL-28-已撤销降级/.test(spec) && /LL-28-来源为css/.test(spec),
    '取证字段在判据里': /data-llk-sprite-src/.test(spec),
  };
  const missing = Object.keys(checks).filter(k => !checks[k]);
  return {
    pass: missing.length === 0,
    expect: '修复本身不该顺手改掉看守它的断言：四组历史回归闸仍然逐条在册',
    actual: { checks, missing },
  };
});
