import { defineConfig, devices } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** 本 config 所在目录（= tools/e2e）。Playwright 以它为 cwd，但**不能**假设 process.cwd() 就是它。 */
const HERE_DIR = path.dirname(fileURLToPath(import.meta.url));

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:14074';
// 发布前清单（release.manual.mjs）默认不收集 —— 它既不占"跳过"数，也不会被误当自动化门禁。
const RELEASE = process.env.PW_RELEASE === '1';
// P-164：**谁决定收集，谁负责前置条件。**
// 旧写法在 release.manual.mjs 里 `test.skip(!BASE, …)`：收集到了、但没给部署地址 ⇒ 产出 4 条
// skipped 的"绿色账单"，屏幕上看着像跑过了（这正是本方案要治的第 4 类无用跳过）。
// 现在改成配置层 fail fast：要么别收集，要么给人话。
// 顺带让 `npm run test:release`（不带 PW_RELEASE=1）也能命中这段 —— 否则它只会
// "No tests found"，用户得先读 config 才知道少了什么。
const WANTS_RELEASE = RELEASE || process.argv.join(' ').includes('release.manual');
// `--list` 只做收集、一条都不执行 ⇒ 不需要部署地址（否则 `test:list:diff` 会先抛错，
// 而"发布档收集了多少条"正是它要数的东西）。
const LIST_ONLY = process.argv.includes('--list');
const RELEASE_BASE_URL = process.env.RELEASE_BASE_URL ?? '';
if (WANTS_RELEASE && !RELEASE_BASE_URL && !LIST_ONLY) {
  throw new Error(
    'PW_RELEASE 收集了发布前清单，但未设置 RELEASE_BASE_URL。\n' +
      '  发布前按《07》§9.3 指向部署站点再跑，例如：\n' +
      '  bash        PW_RELEASE=1 RELEASE_BASE_URL=https://… npx playwright test tests/release.manual.mjs\n' +
      '  PowerShell  $env:PW_RELEASE=\'1\'; $env:RELEASE_BASE_URL=\'https://…\'; npx playwright test tests/release.manual.mjs',
  );
}
// P-118 §3.1：有外部看护（tools/e2e/site-runner.mjs）时，本 config **完全不碰站点**。
//
// 为什么必须二选一：`url: BASE_URL` + `reuseExistingServer: true` 的组合下，只要 BASE_URL 换成
// 14075 且那一瞬站点没在跑，Playwright 会执行 `command` 起一个 **14074** 的站，然后死等 14075
// 到 `timeout: 180_000` ⇒ 整批红，而且症状是"卡住 3 分钟"而非"port 不对"。
// 更糟的是它会和看护抢同一个日志文件（`>` 截断 ⇒ TRIS-23 的字节基线被清空）。
const SITE_MANAGED = process.env.PW_SITE_MANAGED === '1';

// 连连看每日榜的数据目录（H-018）。
// ⚠ **不能**放 tools/e2e/.tmp/：FT-53 的豁免正则只认 `functiontest.mjs` 与 `.workbuddy/`，
//   而 `.gitignore` 里没有 `.tmp/` ⇒ 跑完 e2e 会留下未跟踪文件 ⇒ FT-53 判红（红在一条与功能无关的守卫上）。
// 用系统临时目录：天然不进工作区，Win/ubuntu 都成立。
// spec 侧按同样的 path.join(os.tmpdir(), 'jtjsym-e2e-llk') 自己算一遍（不 import 本文件 ——
// 两处算的是同一个字符串，靠这条注释互相指向）。
// CI 的自检实例（tests.yml）与 tools/e2e/site-runner.mjs 也用同一个 path.join 现算后注入（D-43）：
// 三处起站路径里只有「Playwright 自起站」会走下面的 webServer.env，另两处必须自己带 ——
// 漏了就是 LL-39 落盘断言 + LL-42 失败文案整链假红（产品全绿，只有这两条在叫）。
export const LLK_DATA_DIR = path.join(os.tmpdir(), 'jtjsym-e2e-llk');

// P-156：**输出目录必须离开仓库**。默认落 `tools/e2e/test-results/` 时，Playwright 每轮开机
// 都要清空它；该目录一旦积到 200 项以上（实测 214 项），宿主侧的批量删除会失败 ⇒
// **整批 0 条执行、exit 1**，而屏幕上看起来"跑过了"。迁到系统临时目录后，被清空的永远是
// 一个跑完就该丢的空目录，且仓库里不再堆测试产物（`test-results/` 本就被 .gitignore 忽略，
// 所以这不是 FT-53 的问题，纯粹是"删不动就整批不跑"）。
// CI 要回传失败现场（截图 + error-context.md + env-snapshot.json），所以留 `PW_OUTPUT_DIR`
// 覆盖口：workflow 把它指到 `${{ runner.temp }}/pw-results` 再从同一路径 upload。
const OUTPUT_DIR = process.env.PW_OUTPUT_DIR ?? path.join(os.tmpdir(), 'jtjsym-e2e-results');

export default defineConfig({
  testDir: './tests',
  // P-156：见上方 OUTPUT_DIR 的注释 —— 默认仓库外，CI 用 PW_OUTPUT_DIR 覆盖后再 upload。
  outputDir: OUTPUT_DIR,
  // 默认 undefined = 回到 Playwright 默认 glob。**不要**写成 /.*\.spec\.mjs/：
  // 那会把 .spec.js / .spec.ts 一并排除，属隐性语义收窄 —— 将来"文件在、用例不在"比红更难查。
  // PW_RELEASE=1 时才把 *.manual.mjs 收进来（发布前清单四条）。
  // P-164：`npm run test:release` 不带 PW_RELEASE=1 也走这条 —— 否则它只会 "No tests found"，
  //   而"少跑了"与"没跑"在屏幕上长得一样。前置条件由上面的 fail fast 保证。
  testMatch: WANTS_RELEASE ? /.*\.(spec|manual)\.mjs/ : undefined,
  timeout: 60_000,
  expect: { timeout: 7_000 }, // Blazor Server 渲染有 SignalR 往返延迟，默认 5s 偏紧
  fullyParallel: false, // 场景脚本内部有状态依赖（LT-10→LT-11、TRIS 连续操作同一局）
  workers: 1, // 单实例 Blazor Server：并行会互相干扰，且与 11-01 基线不可比
  retries: 0, // 计时类断言（秒级跳动 / 难度升级）不允许用重试掩盖抖动
  // P-176：最后一项是**开跑自检的报告器**（只落盘、不碰退出码 —— 在 reporter 里设
  //   `process.exitCode` 会被 Playwright 的显式 `processExit()` 盖掉，见 run-all.mjs 注释）。
  //   `npm run test:*` 直接走 playwright 时它只留一份记账文件，无副作用。
  reporter: [['list'], ['html', { open: 'never' }], [path.join(HERE_DIR, 'reporters/count-reporter.mjs')]],
  use: {
    baseURL: BASE_URL,
    actionTimeout: 10_000,
    // trace 内含逐帧截图：TRIS-14/TRIS-26 单条跑 3 分钟，一次能产 7000+ 文件（实测）。
    // 默认关闭——断言失败信息（expect.soft 的期望/实际）已足够定位；需要逐帧复盘时临时 `--trace on`。
    trace: 'off',
    video: 'off',
    screenshot: 'only-on-failure',
    viewport: { width: 1400, height: 1000 },
  },
  projects: [
    // NF-01 只在 firefox 有意义、NF-03 只在 chromium 有意义 ⇒ 在**收集期**排除（P-070 类 A）。
    // 跳过是"我不知道该不该跑"，排除是"我知道不该跑"——后者不制造"跳过"计数。
    // ⚠ 这里**只能写被排除的那两条**：grepInvert 是标题正则、对整个项目跨文件生效。
    //   一旦写上 `NF-05`，发布清单 release.manual.mjs 的 `NF-05 http → https` 会被一起吞掉，
    //   而且是"静默排除"（连 skip 都不算），报告里连痕都没有（实测 PW_RELEASE=1 变成 186 而非 187）。
    //   改标题前先 `npx playwright test --list | grep NF-0` 看一眼。
    // 尾空格（`/NF-01 /`）是刻意的：标题是 `NF-01 Firefox 兼容…`，加空格可避免将来 NF-011 被误伤。
    //   **不要用 `\b`** —— `NF-05/07/08` 里 `-05` 与 `/` 之间 `\b` 成立，会误判成词边界。
    { name: 'chromium', grepInvert: /NF-01 /, use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 1000 } } },
    // Firefox 只跑 NF 兼容组（用 testMatch 而非 testIgnore：后者会变成"除冒烟外全跑"）
    { name: 'firefox', testMatch: /code_nf\.spec\.mjs/, grepInvert: /NF-03 /, use: { ...devices['Desktop Firefox'] } },
  ],
  // 缺省时 npm run test:* 会因"站点没起"直接全红；本机无 HTTPS 开发证书，必须显式指定 http 端口
  // ★ ASPNETCORE_ENVIRONMENT 必须是 Development：--no-launch-profile 会跳过 launchSettings，
  //   环境回落为 Production 后 StaticWebAssets 不再从构建输出提供，`_content/Microsoft.Fast.Components.FluentUI/*`
  //   全部 404 → Fluent 自定义元素不会升级，<fluent-option> 以行内元素撑出 2.7~3.1 倍页宽，
  //   所有"横向溢出/尺寸"类断言都会得到假结果（实测见 2026-11-01 D11-D12 执行记录）。
  // PW_SITE_MANAGED=1 ⇒ undefined：Playwright 接受该值，既不启动也不探活（P-118 §3.1 乙方案）。
  webServer: SITE_MANAGED ? undefined : {
    // `> jtjsym-site.log 2>&1` 是 TRIS-23 的验收依据：shell 把两条流都送进文件，
    // 于是 stdout/stderr 维持原样即可（11-13「stdout:'ignore' 让死因不可见」的教训由
    // 这个文件承接，且比 pipe 更持久 —— 跑批结束、进程退了，文件还在）。
    // cwd = 本 config 所在目录 ⇒ 落 tools/e2e/jtjsym-site.log，被既有 `*-site.log` 规则忽略。
    // ⚠ 端口必须跟随 BASE_URL：旧写法写死 14074，配上 `url: BASE_URL` 后会出现
    //   "BASE_URL=14075 但起的是 14074，然后死等 14075 到 180s" 的整批卡死。
    //   有看护时本段整体不生效（SITE_MANAGED），两套启动器不会同时抢端口，故拼 BASE_URL 安全。
    // ⚠ `--project` 用相对本 config 的路径（Playwright 以 config 目录为 cwd），别改成相对仓库根。
    command: `dotnet run --project ../../jtjsym/jtjsym --no-launch-profile --environment Development --urls ${BASE_URL} > jtjsym-site.log 2>&1`,
    url: BASE_URL,
    reuseExistingServer: true, // VS/VS Code 调试实例已占用 14074 时直接复用
    timeout: 180_000,
    // H-018：只写这一个变量即可 —— Playwright 的 env 是**合并**语义
    // （`{ ...DEFAULT_ENVIRONMENT_VARIABLES, ...process.env, ...this._options.env }`，
    // 见 playwright/lib/runner/index.js）。照抄某些文章"把 process.env 全量塞进去"会遮住
    // 以后新增的环境变量，还会让本文件被迫 import process。
    env: { Lianliankan__DataDir: LLK_DATA_DIR },
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
