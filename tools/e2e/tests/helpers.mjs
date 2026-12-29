// 公共工具：等待、断言记录、俄罗斯方块/2048 的 DOM 读取
// 迁移自 2026-11-01 的临时场景脚本；选择器与校验算法保持不变，只替换外壳（期望值 → expect.soft）。
// 2026-11-10（诊断《32》v2.0 §4.A）：错误与网络失败改为**带来源 URL** 的软观测。
//   起因：CI 首跑 37 红，日志里有 `There was an unhandled exception on the current circuit` 这一句，
//   但旧 `trackErrors` 只存文本、不存来源，把它和一堆 404 混在一起，导致整轮诊断只能靠猜。
import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';

export const EMPTY_COLOR = 'rgb(26, 26, 26)';

/** 七种方块颜色（TRIS-02） */
export const TETROMINO_COLORS = {
  'rgb(0, 255, 255)': 'I',
  'rgb(0, 0, 255)': 'J',
  'rgb(255, 165, 0)': 'L',
  'rgb(255, 255, 0)': 'O',
  'rgb(0, 255, 0)': 'S',
  'rgb(128, 0, 128)': 'T',
  'rgb(255, 0, 0)': 'Z',
};

export const sleep = ms => new Promise(r => setTimeout(r, ms));

/** 等待 readFn 的返回值稳定：连续两次相等且静默 ≥ quietMs 才认终值。
 *  适用：服务端定时器驱动 + SignalR 渲染的状态（权威值领先 DOM 1~2 拍）。
 *  P-196 / 《107》：计时器类页面的精确断言**必须**走本辅助，禁止瞬时值精确相等。 */
export async function waitForValueStable(page, readFn, { quietMs = 400, timeoutMs = 5000 } = {}) {
  let last = await readFn(page);
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    await sleep(quietMs);
    const cur = await readFn(page);
    if (cur === last) return cur;
    last = cur;
  }
  return last;
}

/**
 * 用例断言。失败不中断本场景，最终汇总到同一个 test() 结果。
 * 约定：id 用《07》的用例编号，detail 写实测值，失败时可直接回溯用例。
 */
export function check(id, cond, detail) {
  expect.soft(!!cond, `[${id}] ${detail}`).toBe(true);
}

export function checkEq(id, actual, expected, detail = '') {
  // 用 toEqual：既支持标量，也支持对象/数组（D-11-2 的整表比对）
  expect
    .soft(actual, `[${id}] 期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}${detail ? '；' + detail : ''}`)
    .toEqual(expected);
}

/**
 * 只记录、**不产生任何断言**（P-164 / 《67》§3.3）。
 *
 * 用来替换 `check(id, true, …)` 这种恒真断言：它永远绿、占一个编号，
 * 对"这条用例在断言什么"的贡献是 0，还会让报告里的通过数虚高。
 * 现象仍然要留痕 —— 进 stdout，同时塞进 HTML 报告的 annotations。
 */
export function note(id, detail) {
  const line = `[${id}] ${detail}`;
  console.log('[note] ' + line);
  try {
    test.info().annotations.push({ type: 'note', description: line });
  } catch {
    /* 不在 test 上下文里（例如被脚本直接 import）时静默跳过 */
  }
}

/**
 * 收集浏览器侧异常；断言时用 errors.length。
 * 每条**附带来源 URL**（诊断《32》v2 §2.3 的核心证据就是靠它定位的）：
 *   `console: Failed to load resource: … 404 (Not Found) @ /jtjsym.styles.css`
 *   `console: There was an unhandled exception on the current circuit… @ /_framework/blazor.server.js`
 * ⚠ 只加后缀、**不改计数语义**：全仓所有断言都是 `errors.length === 0` 或前后差值，
 *   没有一处比对字符串全文，所以加后缀不会让任何既有用例改判。
 */
/**
 * 框架级噪声白名单（P-174 / 《67》§3.2；P-017 定性收口见《78》§5）。**每条必须带登记日期 + 复现率 + 到期复核日期**，
 * 由 `FT-104` 机械校验；**禁止全匹配型通配正则（`.+` / `.*` 单用）**（那等于把 pageerror 全吞了）。
 *
 * P-017 根因（2026-12-23 定性）：Blazor Server 跨页导航 / 电路拆除期，SignalR 连接已关闭而全局事件监听与
 * JS interop 回调尚未清理，旧 circuit 的 `getInteropMethods` 找不到已注销 renderer、或向非 Connected 状态连接
 * 发送 interop 数据；两条报错同源，页面功能全部正常（NF-01 8 页 + 三游戏抽查全 OK）。
 * 上游：dotnet/aspnetcore#56813（https://github.com/dotnet/aspnetcore/issues/56813，renderer 未注册堆栈与
 * dispatchGlobalEventToAllElements → getInteropMethods 根因讨论）、#57730、#58385；均未给出明确修复版本，
 * .NET 8 本机已是最新补丁 8.0.34（SDK 8.0.428）。实验矩阵（每变量 30 次，firefox NF-01）：
 * T3 基线 7/30、T2 settle 1200/1600→2000 为 8/30（耗时 3.7m→5.2m/10 次，约 +40%），H-B 不成立；
 * 故不修框架、不加等待，按条登记噪声并保留 noiseCount 留痕（FT-104 逐条对照不变）。
 *
 * 白名单只影响"是否计入判据"，**不影响留痕**：被命中的条目进 `errs.noise`，
 * `NF-01` 的 `actual` 会如实报出条数 —— 看不见的过滤就是这个方案要治的病本身。
 */
export const FRAMEWORK_NOISE = [
  // 2026-11-06 登记，2026-12-05 复现率 5/6，2026-12-23 实测 13/60 伴随出现；到期复核 2027-01-05
  /No interop methods are registered for renderer \d+/, // Blazor Server 跨页导航/电路拆除期竞态
  // 2026-12-23 登记，2026-12-23 基线复现率 7/30、T2 8/30；到期复核 2027-01-23
  /Cannot send data if the connection is not in the 'Connected' State\./, // 同源：连接已关而 interop 回调未清理
];

export function trackErrors(page, { ignore = [] } = {}) {
  const all = [];
  const noise = [];
  const src = m => {
    const u = m.location?.()?.url;
    return u ? ` @ ${u}` : '';
  };
  const push = (kind, text) => {
    const line = kind + text;
    (ignore.some(re => re.test(line)) ? noise : all).push(line);
  };
  page.on('pageerror', e => push('pageerror: ', e.message));
  page.on('console', m => {
    if (m.type() === 'error') push('console: ', m.text() + src(m));
  });
  // ⚠ 返回值仍是**数组**（不是 `{ all, noise }`）：15 个调用点的 `errs.length` 语义零变化。
  //   只挂一个 `noise` 附加属性；**不做 `all.all = all` 自别名** —— 那是循环引用，
  //   将来任何 `JSON.stringify(errs)`（记 actual、打日志）都会直接抛 TypeError。
  all.noise = noise;
  return all;
}

/**
 * 网络层失败（4xx/5xx 与 requestfailed）——**只记录、永不参与红绿**。
 * 诊断《32》v2 §4.A：CI 上真正缺的那条线索是"404 的是哪个 URL"，而旧的 console 文本里没有 URL。
 * ⚠ 必须幂等：`open()` 在单个用例里会被调用多次（NF-02b 是 6 页 × 2 视口 = 12 次），
 *   不守卫会挂 12 份监听、把同一条 404 记 12 遍。
 * ⚠ 会记到 favicon 之类的无关 4xx —— 这是刻意的：它是观测清单，不是断言依据。
 */
export function netFailures(page) {
  if (!page.__net) {
    page.__net = [];
    page.on('requestfailed', r => {
      const u = r.url();
      if (!u.startsWith('data:') && !u.startsWith('ws')) {
        page.__net.push(`requestfailed: ${u} — ${r.failure()?.errorText ?? '未知'}`);
      }
    });
    page.on('response', res => {
      if (res.status() < 400) return;
      const u = res.url();
      if (!page.__net.some(x => x.includes(u))) page.__net.push(`http ${res.status()}: ${u}`);
    });
  }
  return page.__net;
}

/**
 * 失败时 attach 一份环境快照（纯观测，不断言）。这是把"下一轮还要再猜一次"变成"一次看穿"的关键：
 * 三个布尔值分别对应三种失败形态 —— Fluent 自定义元素没升级（D15-9 的 null）、
 * scoped CSS 没加载（D14-10d 的纵向 56px 恒定）、shadowRoot 不存在（宿主背景读到的是壳）。
 * ⚠ `scopedCssLoaded` 用 `s.cssRules` 判定是关键：404 的 `<link>` 在 `document.styleSheets` 里
 *   **仍有一项**（`href` 也在），但 `cssRules` 长度为 0 —— 只数 `<link>` 个数会假绿。
 */
export async function snapshotEnv(page, testInfo) {
  const snap = await page.evaluate(() => {
    let scopedCssLoaded = false;
    try {
      scopedCssLoaded = [...document.styleSheets].some(
        s => (s.href || '').includes('jtjsym.styles.css') && s.cssRules && s.cssRules.length > 0,
      );
    } catch {
      scopedCssLoaded = false; // 跨域 sheet 读 cssRules 会抛，按"没加载"记
    }
    return {
      fluentUpgraded: !!customElements.get('fluent-button'),
      scopedCssLoaded,
      shadowHost: !!document.querySelector('fluent-button, fluent-select')?.shadowRoot,
      url: location.href,
    };
  });
  const body = JSON.stringify({ ...snap, net: netFailures(page).slice(0, 20) }, null, 2);
  // ⚠ 实测（2026-11-10）：只 `attach(body)` 时，条目确实进了 `testInfo.attachments`，
  //   但 `test-results/` 目录里**没有落文件**（HTML 报告是自包含单文件，attachments 被压进它自己的 base64 zip）。
  //   而 CI 的 artifact 收的是 `test-results/`，所以这里显式写一份文件 —— attach 保留，给本地 HTML 报告用。
  const file = testInfo.outputPath('env-snapshot.json');
  await fs.writeFile(file, body, 'utf8');
  await testInfo.attach('env-snapshot.json', { body, contentType: 'application/json' });
}

/**
 * 失败自动附快照的**唯一挂载点**。
 * 为什么不写成 `test.afterEach(async ({ page }) => …)`：那会让"从不使用 page 的用例"（如只发 HTTP 请求的
 * D22-2）也实例化一个 page，凭空多开一个空白标签。这里记 `open()` 真正碰过的那个 page。
 * 为什么不挂到 4 个 spec：诊断《32》v2 §3.3 —— 组②（LT 走秒冻结）那 8 条在 `lt.spec` / `d20`，
 * 恰好一条都没被 v1.0 的接入点覆盖。挂在 `open()` 上，8 个 spec 全部自动覆盖。
 */
let lastOpenedPage = null;

test.afterEach(async ({}, testInfo) => {
  const page = lastOpenedPage;
  lastOpenedPage = null;                    // 先清，宁可漏一次也不要把上一个用例的 page 记到下一个
  if (!page || testInfo.status !== 'failed') return;
  try {
    await snapshotEnv(page, testInfo);
  } catch {
    // 页面已经崩了（circuit 终止 / 浏览器关闭）：快照是加分项，不许反过来把用例搞红
  }
});

// ─────────────── 导航重试：只对"连不上"这一个物理故障开小口（P-117） ───────────────
//
// 为什么需要（2026-11-20 全量跑批被外部强杀 3 次，成片 `ERR_CONNECTION_REFUSED`）：
// `workers: 1` + `fullyParallel: false` ⇒ 站点一死，**其后每一条**用例都在 `open()` 里红。
// 那些红与产品无关，却把整轮结论染成"大面积回归"。这里只把"连不上"这一种错误重试掉。
//
// ⚠ 四条边界写死，防被后续改成吞错器：
//   ① 白名单外一律原样抛（TimeoutError / ERR_NAME_NOT_RESOLVED / ERR_CERT_* / ERR_ABORTED 都不重试）；
//   ② 预算按**墙钟**算 —— 数次数时最坏路径是 5 × 20s = 100s，表现从"报错"变成"卡住"，更难查；
//   ③ 不引入 `retries`（config 里 `retries: 0` 是有意的：计时断言不许用重试掩盖抖动）；
//   ④ 重试必须 `console.warn` 可见 —— 否则无从判断"这条是重试救回来的还是压根没红"。
const TRANSIENT_GOTO = [
  'ERR_CONNECTION_REFUSED',
  'ERR_CONNECTION_RESET',
  'ERR_EMPTY_RESPONSE',
  'fetch failed',
];
const GOTO_BUDGET_MS = 15_000;             // 墙钟总预算，不是"次数 × 单次超时"

/**
 * 跑一次导航，失败且属于白名单内则退避重试。
 *
 * `page.__net` 的记账水位（`mark`）是必须的：`requestfailed` 监听器会把**失败那次导航**的连接拒绝
 * 记进 `page.__net`，重试成功后那条仍在 ⇒ 此后每个失败用例的诊断快照都带一条
 * `requestfailed: … ERR_CONNECTION_REFUSED`，下一个人会以为"这轮真的连不上"。
 *
 * 回滚用 `splice(mark, failed)` 而不是"清空到末尾"：一次失败导航可能连带留下子资源条目，
 * 固定删 `failed` 条既准确，又不会顺带吞掉成功那次加载里的真 4xx。
 * 失败到最终**抛出**时不回滚 —— 那时这条记账正是最有价值的证据。
 */
async function navigateWithRetry(page, doNav) {
  netFailures(page);                        // 幂等，只挂一次；此后任何导航的 4xx 都自动记账
  const mark = page.__net.length;
  const t0 = Date.now();
  let failed = 0;                           // 失败次数 = 失败导航留下的条目数
  for (;;) {
    try {
      await doNav();
      break;
    } catch (e) {
      const msg = String(e).split('\n')[0];
      const transient = TRANSIENT_GOTO.some(s => msg.includes(s));
      if (!transient || Date.now() - t0 > GOTO_BUDGET_MS) throw e;
      failed++;
      console.warn(`[open] 连接失败，${failed}s 后重试（${msg}）`);
      await sleep(1000 * failed);
    }
  }
  if (failed) page.__net.splice(mark, failed);
}

/** `page.goto` 的重试版。参数与 `page.goto` 同形，默认值与 `open()` 原来的用法一致。 */
export const gotoWithRetry = (page, target, opts = { waitUntil: 'domcontentloaded', timeout: 20000 }) =>
  navigateWithRetry(page, () => page.goto(target, opts));

/** `page.reload` 的重试版。
 *  P-117 §2.3-4：`openLlk` 的 `reload` 与 `open` 之间隔着一个 `evaluate`（几十~几百 ms），
 *  站点完全可能正好在这段里被杀。别信"窗口已过"，同一个 helper 走一遍。 */
export const reloadWithRetry = (page, opts = { waitUntil: 'domcontentloaded', timeout: 20000 }) =>
  navigateWithRetry(page, () => page.reload(opts));

/**
 * 打开页面并等 Blazor Server 电路就绪。
 * 说明：Blazor Server 没有稳定的"就绪"信号，故沿用原脚本的 window.Blazor + 固定等待，
 * 不用 networkidle（SignalR 长连接会让它永远不 idle）。
 */
export async function open(page, path, settle = 1500) {
  lastOpenedPage = page;
  await gotoWithRetry(page, path);
  await page.waitForFunction(() => !!window.Blazor, null, { timeout: 15000 }).catch(() => {});
  await sleep(settle);
}

/**
 * 打开连连看并顺手标记「玩法已看过」。
 * <p>H-015 的首访遮罩 <c>inset: 0</c> 会盖住棋盘：Playwright 每个 test 都是新 context ⇒
 * <c>localStorage</c> 恒空 ⇒ 遮罩必弹 ⇒ 所有 <c>locator.click()</c> 直接 3.5s 超时（实测一次撞红 9 条）。</p>
 * <p>⚠ 别用 <c>addInitScript</c> 预置：它每次导航都重跑，会把 LL-15 的"二次访问不再弹"冲掉。
 * 测首访的那条用例自己 <c>removeItem</c> 再导航。</p>
 */
export async function openLlk(page, settle = 1600) {
  await open(page, '/lianliankan', settle);
  await page.evaluate(() => localStorage.setItem('jtjsym.llk.rulesSeen', '1'));
  await reloadWithRetry(page);              // 与 open 之间隔着一次 evaluate：站点可能正好在这段里被杀
  await page.waitForFunction(() => !!window.Blazor, null, { timeout: 15000 }).catch(() => {});
  await sleep(settle);
}

export const boardUrl = '/game_2048';

// ───────────────────────────── 2048 ─────────────────────────────

export const readBoard = page =>
  page.$$eval('.game-container .row', rows =>
    rows.map(r => [...r.querySelectorAll('.tile')].map(t => parseInt(t.textContent.trim()) || 0)),
  );

export const readScore = async page => {
  // D-02 起页面文案由 "Score: N" 改为 "分数：N"；正则同时兼容两种写法，双保险
  const txt = await page.textContent('p:has-text("分数")');
  return parseInt(/(?:分数|Score)[:：]\s*(\d+)/.exec(txt)?.[1] ?? '-1');
};

/** 最高分文案 "最高分：N"；元素不存在（其他页面）返回 null，便于复用。
 *  选择器用类名而非标签：2048 是 `<p class="best-score">`（全角冒号），
 *  Tetris 是 `<div class="info-row best-score">` 里的 `.info-value`（半角冒号），
 *  放宽成 `.best-score` 后两页一起命中，避免 Tetris 再造第二套取数口径（D-23）。
 *  ⚠ 占位期间返回 **-1**（不是 null）：元素在、正则不匹配。等数字时用 waitForFunction，别把 -1 当"没读到"。 */
export const readBest = async page => {
  const loc = page.locator('.best-score');
  if ((await loc.count()) === 0) return null;
  const txt = (await loc.first().textContent()) ?? '';
  return parseInt(/最高分[:：]\s*(\d+)/.exec(txt)?.[1] ?? '-1');
};

export const countTiles = b => b.flat().filter(v => v !== 0).length;

// ─── D-17：2048 对局进度（sessionStorage）───
export const SESSION_KEY = 'jtjsym.g2048.session';

/** 读会话存档原文（不存在返回 null）。
 *  ⚠ 预置坏档请用 page.evaluate 直写后 reload，**不要**用 addInitScript —— 它每次导航（含 reload）都会重跑，
 *    会把你刚想验证的"恢复后的新档"又冲成坏档。 */
export const readSession = page => page.evaluate(k => sessionStorage.getItem(k), SESSION_KEY);

// ─── 满盘态注入（《26》阶段①：不抽离 Core 也能构造确定性残局）───
/** 直写合法存档 + reload，并等"正在恢复"态消失（`isRestoring` 是 UI 门闸，解除即恢复结束）。
 *  ⚠ 必须 evaluate 直写后 reload，**不要** addInitScript（每次导航都会重跑，会冲掉刚恢复的新档）。
 *  恢复路径对存档做结构闸 + 内容闸后 `isGameOver = IsGameOver()`（重算、不信任存档），
 *  且 AddRandomTile **不在恢复路径里** ⇒ 注入合法满盘档 = 确定性的满盘画面。 */
export async function seedArchive(page, payload) {
  await page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [SESSION_KEY, JSON.stringify(payload)]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.Blazor, null, { timeout: 15000 }).catch(() => {});
  await page
    .waitForFunction(() => !document.querySelector('.game-container.session-loading'), null, { timeout: 15000 })
    .catch(() => {});
  await sleep(300);
}

/** 16 格扁平数组 → 存档载荷。内容闸两条硬约束：① 每块 ∈ [2, 131072] 且为 2 的幂；
 *  ② score ≤ Σ v·(log₂v − 1)（纯 2/4 棋盘 cap = 16）。默认 score: 0 最稳。 */
export const archiveOf = (cells, score = 0) => ({ v: 1, cells, score });

/** 合法死局：16 格全满、无相邻同值。8 个 4 ⇒ cap = 32，故注入 score 只能 ≤ 32。 */
export const DEAD_CELLS = [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2];

/** 点方向键。第三参是"等 poll 接上之前的旧式固定沉降"，**默认 0**。
 *
 *  历史（为什么要留着这段）：P-069 的负向验证需要"320 不会被误当成条件等待"，
 *  所以默认值曾是 320，理由是"18 个既有调用点零改动"。
 *
 *  2026-11-16（C-76）把 17 个调用点全部改成条件等待后，默认 320 反而有害：
 *  它足够长，往往刚好等到状态变化——漏接 poll 的调用点也会绿，看不出来。
 *  故默认改 0；需要沉降时在调用点显式传（`clickDir(page, 'ArrowLeft', 320)`）。
 *
 *  **不要再加回非零默认值。** 真正的护栏是 PR 全集（171 条）：
 *  漏接 poll 的地方会在并行负载下红出来，flaky 抽样（10 条 × 3 轮）只是补充。
 */
export const clickDir = async (page, dir, settleMs = 0) => {
  const sel = { up: '⬆️', left: '⬅️', down: '⬇️', right: '➡️' }[dir];
  await page.locator(`.controls fluent-button:has-text("${sel}")`).click();
  if (settleMs > 0) await sleep(settleMs);
};

/** 盘面签名：16 格按行拼成字符串，用于"是否同一盘面"的精确比对 */
export const boardSig = b => b.map(r => r.join(',')).join('|');

/** 走一步并等它**真的落到 DOM**，返回落地后的画面快照。`willChange` 决定等法：
 *   · true  → 条件等待：poll 到盘面签名与点击前不同，一不同立刻返回（不吃固定延时）；
 *   · false → 只能有界沉降：\"没发生变化\"是负命题，没有任何可观测的完成信号，
 *             只能用一段足够长的等待去证伪。**别压到真实沉降量级**（那是硬币）。
 *
 *  `willChange` 必须由调用点用自己的第二实现（`simulate`）算出，**不能**从页面读：
 *  从页面读就是把"页面已经更新了"当成前置条件，判据变自证。
 *  为什么需要这个函数（P-045）：`click()` 返回 ≠ DOM 已更新，服务端处理完才回流。 */
export async function moveOnce(page, dir, willChange, noChangeSettleMs = 400) {
  const before = boardSig(await readBoard(page));
  await clickDir(page, dir);
  if (willChange) {
    await expect
      .poll(async () => boardSig(await readBoard(page)), { timeout: 5000, intervals: [20, 20, 50, 100, 200] })
      .not.toBe(before);
  } else {
    await sleep(noChangeSettleMs);
  }
  return { board: await readBoard(page), score: await readScore(page) };
}

/** 等"存档 == 画面"成立，返回实际耗时（ms）。
 *  返回值的用途只有一个：当证据。`settleMs` 证明的是"320ms **之后**是否还有欠账"，
 *  **不**证明"320 一直不够" —— 320 发生在测量之前，这个量永远量不到它自己。
 *  （要证"320 一直在兜着"，只能把 `clickDir` 的 settleMs 置 0 再跑一遍看是否变红。） */
export async function waitArchiveBoard(page, timeout = 8000) {
  const t0 = Date.now();
  await expect
    .poll(
      async () => {
        const raw = await readSession(page);
        const arch = raw ? JSON.parse(raw).cells.join(',') : 'null';
        return arch === (await readBoard(page)).flat().join(',');
      },
      { timeout, intervals: [50, 50, 100, 100, 250, 500] },
    )
    .toBe(true);
  return Date.now() - t0;
}

/** 单行合并（标准 2048 语义：先压缩，再成对消费），与页面实现完全独立 */
export function moveLine(line) {
  const v = line.filter(x => x !== 0);
  const out = [];
  let i = 0,
    gain = 0;
  while (i < v.length) {
    if (i + 1 < v.length && v[i] === v[i + 1]) {
      out.push(v[i] * 2);
      gain += v[i] * 2;
      i += 2;
    } else {
      out.push(v[i]);
      i++;
    }
  }
  while (out.length < 4) out.push(0);
  return { out, gain };
}

export function simulate(board, dir) {
  const b = board.map(r => [...r]);
  let gain = 0;
  const apply = lines =>
    lines.map(l => {
      const r = moveLine(l);
      gain += r.gain;
      return r.out;
    });
  if (dir === 'left') return { board: apply(b), gain };
  if (dir === 'right')
    return { board: apply(b.map(r => [...r].reverse())).map(r => r.reverse()), gain };
  if (dir === 'up') {
    const cols = [0, 1, 2, 3].map(c => b.map(r => r[c]));
    const moved = apply(cols);
    return { board: b.map((r, i) => r.map((_, c) => moved[c][i])), gain };
  }
  const cols = [0, 1, 2, 3].map(c => b.map(r => r[c]).reverse());
  const moved = apply(cols);
  return { board: b.map((r, i) => r.map((_, c) => moved[c][3 - i])), gain };
}

// ─────────────────────────── 俄罗斯方块 ───────────────────────────

/**
 * 读取 tetris 页面状态。
 * 注意：08 起 overlay 的 top/left 是 calc(var(--cell-size) * n)，不再是可 parse 的像素，
 * 故改为读渲染后的实时几何，并按 canvas 边框宽度归一化回"网格坐标原点"。
 */
export const readTetris = page =>
  page.evaluate(() => {
    const cells = [...document.querySelectorAll('.grid-cell')].map(c => getComputedStyle(c).backgroundColor);
    const overlay = document.querySelector('.current-piece-overlay');
    const canvas = document.querySelector('.game-canvas');
    const firstCell = document.querySelector('.grid-cell');
    const info = [...document.querySelectorAll('.info-value')].map(e => e.textContent.trim());
    const pieceCells = [...document.querySelectorAll('.piece-cell')].map(c => getComputedStyle(c).backgroundColor);
    const rows = [...document.querySelectorAll('.piece-row')].map(r =>
      [...r.children].map(c => (c.className.includes('piece-cell') ? 1 : 0)),
    );
    const preview = [...document.querySelectorAll('.preview-cell')].map(c => getComputedStyle(c).backgroundColor);

    let overlayTop = null,
      overlayLeft = null,
      cellPx = null;
    if (canvas && firstCell) {
      const cr = canvas.getBoundingClientRect();
      const cs = getComputedStyle(canvas);
      const bx = parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft);
      const by = parseFloat(cs.borderTopWidth) + parseFloat(cs.paddingTop);
      const cw = firstCell.getBoundingClientRect().width;
      const ch = firstCell.getBoundingClientRect().height;
      cellPx = { w: cw, h: ch };
      if (overlay) {
        const r = overlay.getBoundingClientRect();
        overlayLeft = Math.round(r.left - cr.left - bx);
        overlayTop = Math.round(r.top - cr.top - by);
      }
    }

    return {
      cells,
      grid: Array.from({ length: 20 }, (_, r) => cells.slice(r * 10, r * 10 + 10)),
      overlayTop,
      overlayLeft,
      cellPx,
      pieceRows: rows,
      pieceColors: [...new Set(pieceCells.filter(c => c !== 'rgba(0, 0, 0, 0)'))],
      difficulty: info[0],
      score: info[1],
      // D-23：最高分是第 3 个 .info-value（append 在分数行之后 ⇒ info[1] 仍是 score）。
      // 仅供布局/就绪判断顺手可用；**断言值一律走 readBest()**，别再新增第三处口径。
      best: info[2],
      previewFilled: preview.filter(c => c !== 'rgba(0, 0, 0, 0)').length,
      previewColors: [...new Set(preview.filter(c => c !== 'rgba(0, 0, 0, 0)'))],
      gameOver: !!document.querySelector('.game-over-text'),
      paused: !!document.querySelector('.continue-btn'),
      btns: [...document.querySelectorAll('.game-btn')].map(b => ({ t: b.textContent.trim(), dis: b.disabled })),
    };
  });

export const clickGameBtn = async (page, t, wait = 350) => {
  await page.locator(`.game-btn:has-text("${t}")`).click();
  await sleep(wait);
};

/** 按住软降按钮 ms 毫秒 */
export async function holdSoftDrop(page, ms) {
  const box = await page.locator('.down-btn').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await sleep(ms);
  await page.mouse.up();
}

/** 把方块移到目标列（校验到位，避免连点时 Blazor 丢事件） */
export async function moveToColumn(page, targetCol) {
  for (let i = 0; i < 12; i++) {
    const st = await readTetris(page);
    if (st.overlayLeft === null) return;
    const curCol = Math.round(st.overlayLeft / st.cellPx.w);
    if (curCol === targetCol) return;
    await page.locator(`.game-btn:has-text("${curCol < targetCol ? '→' : '←'}")`).click({ force: true });
    await sleep(70);
  }
}

const holeCount = grid => {
  let h = 0;
  for (let c = 0; c < 10; c++) {
    let seenBlock = false;
    for (let r = 0; r < 20; r++) {
      if (grid[r][c] !== EMPTY_COLOR) seenBlock = true;
      else if (seenBlock) h++;
    }
  }
  return h;
};

const columnHeights = grid => {
  const h = [];
  for (let c = 0; c < 10; c++) {
    let top = 20;
    for (let r = 0; r < 20; r++) {
      if (grid[r][c] !== EMPTY_COLOR) {
        top = r;
        break;
      }
    }
    h.push(20 - top);
  }
  return h;
};

/**
 * 形状若从 col 列落下，返回 { grid, row }：
 * grid = 落地后的棋盘；row = 方块**矩阵第 0 行**所在的行号（与 overlay 的 top 同一坐标系，供软降计分换算）。
 * 不可行返回 null。
 */
function landGrid(grid, shape, col) {
  const H = 20,
    W = 10;
  const cells = [];
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++) if (shape[r][c]) cells.push([r, c]);
  if (!cells.length) return null;

  let bestRow = null;
  for (let row = 0; row < H; row++) {
    let ok = true;
    for (const [r, c] of cells) {
      const gr = row + r,
        gc = col + c;
      if (gc < 0 || gc >= W || gr >= H) {
        ok = false;
        break;
      }
      if (grid[gr][gc] !== EMPTY_COLOR) {
        ok = false;
        break;
      }
    }
    if (!ok) break;
    bestRow = row;
  }
  if (bestRow === null) return null;

  const ng = grid.map(row => [...row]);
  for (const [r, c] of cells) ng[bestRow + r][col + c] = 'X';
  return { grid: ng, row: bestRow };
}

/** 评估落点：越少高度/洞/高低差、越多消行越好（Dellacherie 简化权重） */
function evaluateGrid(g, linesCleared) {
  const H = g.length,
    W = g[0].length;
  let agg = 0,
    holes = 0,
    bump = 0;
  const heights = [];
  for (let c = 0; c < W; c++) {
    let h = 0,
      seen = false;
    for (let r = 0; r < H; r++) {
      if (g[r][c] !== EMPTY_COLOR) {
        if (!seen) {
          seen = true;
          h = H - r;
        }
      } else if (seen) holes++;
    }
    heights.push(h);
    agg += h;
  }
  for (let c = 1; c < W; c++) bump += Math.abs(heights[c] - heights[c - 1]);
  return 100 * linesCleared - 0.5 * agg - 3 * holes - 0.2 * bump;
}

/** 消行模拟：删掉满行后在**顶部补等量空行**，行数恒为 20（与 Tetris.ClearRows 一致） */
const applyClear = g => {
  const kept = g.filter(row => row.some(v => v === EMPTY_COLOR));
  const cleared = g.length - kept.length;
  const empty = Array.from({ length: cleared }, () => Array(g[0].length).fill(EMPTY_COLOR));
  return { grid: empty.concat(kept), cleared };
};
const countFilled = g => g.flat().filter(v => v !== EMPTY_COLOR).length;
/** 只比"有块/没块"，颜色不参与（模拟棋盘用 'X' 占位） */
const mask = g => g.map(row => row.map(v => (v !== EMPTY_COLOR ? 1 : 0)).join(''));
const BONUS = { 1: 100, 2: 300, 3: 600, 4: 1000 };

/**
 * 有界自动玩（会玩的策略）：用于 TRIS-10~TRIS-13 的消行计分与消行后棋盘。
 * 策略：枚举当前方块的 4 种朝向 × 10 列，用启发式评分（消行数、聚合高度、洞数、高低差）选最优点，
 *      再"枚举实际形状 → 旋转到位 → 移到目标列 → 软降落地"，每步以 DOM 实际状态校验。
 *
 * 消行数不靠分数猜（软降每格 +1 会混进分数），而是用 空格数变化 精确反推：
 *      cleared = (落前非空格数 + 本次方块格数 − 落后非空格数) / 10
 * 分数再拆成 "软降分（下落行数） + 消行奖励" 逐次核对；棋盘与模拟结果逐格比对。
 */
export async function autoPlay(page, budgetMs = 180000) {
  const start = Date.now();
  let lastScore = 0;
  const events = [];
  let blocks = 0;
  let gameOver = false;

  while (Date.now() - start < budgetMs) {
    const st = await readTetris(page);
    if (st.gameOver) {
      gameOver = true;
      break;
    }

    // 1) 在中间列枚举朝向（贴墙旋转会被拒绝，故先回中间），记录**实际**形状
    await moveToColumn(page, 3);
    const shapes = [st.pieceRows.map(r => [...r])];
    for (let i = 0; i < 3; i++) {
      await page.locator('.game-btn:has-text("旋转")').click({ force: true });
      await sleep(90);
      shapes.push((await readTetris(page)).pieceRows.map(r => [...r]));
    }
    await page.locator('.game-btn:has-text("旋转")').click({ force: true }); // 转回初始朝向
    await sleep(90);

    // 2) 评分选优
    let bestScore = -Infinity;
    let best = null;
    for (let rot = 0; rot < shapes.length; rot++) {
      const cellsInShape = shapes[rot].flat().filter(v => v).length;
      if (!cellsInShape) continue;
      for (let col = 0; col < 10; col++) {
        const landed = landGrid(st.grid, shapes[rot], col);
        if (!landed) continue;
        const { grid: kept, cleared } = applyClear(landed.grid);
        const score = evaluateGrid(kept, cleared);
        if (score > bestScore) {
          bestScore = score;
          best = { rot, col, kept, cleared, cellsInShape, row: landed.row };
        }
      }
    }
    if (!best) {
      gameOver = true;
      break;
    }

    // 3) 执行：旋转到位 → 移到目标列
    if (best.rot > 0) {
      await moveToColumn(page, 3);
      for (let i = 0; i < best.rot; i++) {
        await page.locator('.game-btn:has-text("旋转")').click({ force: true });
        await sleep(90);
      }
    }
    await moveToColumn(page, best.col);

    // 落位校验：塔变高后，方块可能在移动途中就被锁定 → 这时的落点与模拟不同，不参与断言
    const mid = await readTetris(page);
    const actualCol = mid.overlayLeft === null ? null : Math.round(mid.overlayLeft / st.cellPx.w);
    const placed = actualCol === best.col && JSON.stringify(mask(mid.pieceRows)) === JSON.stringify(mask(shapes[best.rot]));

    await holdSoftDrop(page, 1100);
    blocks++;

    const st2 = await readTetris(page);
    const scoreAfter = parseInt(st2.score);
    const gain = scoreAfter - lastScore;
    lastScore = scoreAfter;
    if (!placed) {
      events.push({ block: blocks, placed: false, cleared: null, gain });
      continue;
    }

    // 4) 消行数由"空格数变化"精确反推（不靠分数猜，避免与软降 +1 混淆）
    const cleared = Math.round((countFilled(st.grid) + best.cellsInShape - countFilled(st2.grid)) / 10);
    const bonus = BONUS[cleared] ?? null;
    events.push({
      block: blocks,
      placed: true,
      cleared,
      bonus,
      gain,
      // 消行奖励必须落在 [bonus, bonus+25]（25 = 20 行软降的余量）；
      // 不要求精确相等：重力在移动/持按期间可能补一格，且重力不计分
      bonusOk: bonus === null ? gain >= 0 && gain <= 25 : gain >= bonus && gain <= bonus + 25,
      gridOk: JSON.stringify(mask(st2.grid)) === JSON.stringify(mask(best.kept)),
    });
  }

  const end = await readTetris(page);
  const valid = events.filter(e => e.placed);
  return {
    blocks,
    events,
    validEvents: valid,
    clearEvents: valid.filter(e => e.cleared > 0),
    droppedSamples: events.length - valid.length,
    gameOver: gameOver || end.gameOver,
    end,
    elapsed: Math.round((Date.now() - start) / 1000),
  };
}

// ────────────────── 俄罗斯方块会话注入（TRIS-20/21、D14-6） ──────────────────
//
// 为什么需要它：原来的 stackToGameOver 是"只往第 4/5 列堆"的会输玩法，但两列到顶后
// 后续方块落不进目标列、散到别处反而更容易凑整行消行、堆高被反复清零 ⇒ 同代码两种结果
// （11-13 堆 121s/57 块仍不结束判红；11-14 17.9s 堆满判绿）。消 flaky 的办法不是加预算，
// 是**把局面钉死**：注入一张"一拍就撞出生位"的盘，每一步只有唯一走法。

export const TETRIS_SESSION_KEY = 'jtjsym.tetris.session';

/**
 * 直写存档 + reload，把 Tetris 钉在指定局面（d24 那 6 行的搬运，供跨文件复用）。
 * ⚠ 不要用 addInitScript：它每次导航都会重跑，会冲掉"恢复后新写的档"。
 * ⚠ 调用前必须**先 open() 到 /tetris** —— sessionStorage 是"源"相关的，about:blank 上写无效。
 */
export async function seedTetrisSession(page, payload) {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
  await page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [TETRIS_SESSION_KEY, text]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.Blazor, null, { timeout: 15000 }).catch(() => {});
  await sleep(900);
}

/**
 * "一拍就结束"的确定性近满盘（实测 476~492ms 进结束态、分数恒 0、零消行）。
 *
 * 两条事实必须分开看（v1.0 方案正是把这两条混成一条才翻车）：
 *  1. **恢复时**用快照里的 x ⇒ 这块 1×1 落在第 5 列（x=5，不是 4）；
 *  2. **落定之后**下一块由 NewPiece() 重算 x = GRID_WIDTH/2 - piece[0].Length/2 = 5-0 = 5
 *     ⇒ 与快照的 x 无关，一样在第 5 列出生。
 *
 * 行 0 必须全空：内容闸 ⑦「出生位碰撞 → 整档丢弃」（TetrisSession.cs:97-100）会把这档判废。
 * 行 1~19 除第 4 列外全填 —— 第 4 列留空只为"避免整行填满被 ClearRows 消掉"，留在哪列都行。
 * ⇒ 1×1 在 (5,0)、正下方 (1,5) 已填，软降第一拍（SOFT_DROP_INTERVAL=50ms）就锁定在 (5,0)；
 *   随后 NewPiece() 撞上 (5,0) ⇒ GameOver()。
 *
 * 顺带说明一个反直觉的推论：**"已经结束"的盘没法靠快照直接造出来** —— 出生位一旦被占，
 * 整档被丢弃、页面回落新开局。所以必须"先让一块落定，再让新块撞上"，这是最短的确定性路径。
 */
export const tetrisNearTopSnapshot = {
  v: 1,
  grid: Array.from({ length: 20 }, (_, r) =>
    Array.from({ length: 10 }, (_, c) => (r >= 1 && c !== 4 ? 1 : 0))),
  piece: [[1]],
  pieceIndex: 0,
  x: 5,
  y: 0,
  next: [[1]],
  nextIndex: 1,
  score: 0,
  level: 1,
  speed: 1000,
};

/**
 * 注入 nearTop 盘 → 点「继续」→ 软降一拍 → 等结束态。TRIS-20/21、D14-6 共用。
 * 三处各抄五行的后果是"下一轮改一处必漏两处"，故抽到这里。
 * @returns {{ok: boolean, ms: number, reason?: string}}
 */
export async function driveToGameOver(page) {
  await seedTetrisSession(page, tetrisNearTopSnapshot);

  const cont = page.locator('.continue-btn');
  // 恢复态要等一次 SignalR 往返才渲染出来；慢机器上 count() 会抢跑，故先等一下。
  await cont.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  if ((await cont.count()) === 0) {
    // 失败带自诊断：只报"没有 .continue-btn"无法分辨是「快照被丢弃」、「还没渲染」还是「页面不在 /tetris」。
    const diag = await page.evaluate(() => ({
      url: location.pathname,
      save: (sessionStorage.getItem('jtjsym.tetris.session') ?? '').slice(0, 60),
      over: !!document.querySelector('.game-over'),
      btns: [...document.querySelectorAll('.game-btn')].map(b => b.textContent.trim()).join('/'),
    }));
    return {
      ok: false,
      ms: 0,
      reason: `注入档恢复后未停在暂停态（页面无 .continue-btn）；url=${diag.url} 存档前60=${diag.save} over=${diag.over} 按钮=${diag.btns}`,
    };
  }
  await cont.click();

  const t0 = Date.now();
  await holdSoftDrop(page, 400); // 第一拍(50ms)就锁定；余下拍子被 isGameOver 挡掉
  for (let i = 0; i < 40; i++) {  // ≤2s
    if ((await readTetris(page)).gameOver) return { ok: true, ms: Date.now() - t0 };
    await sleep(50);
  }
  return { ok: false, ms: Date.now() - t0, reason: `软降后 ${Date.now() - t0}ms 仍未进入结束态` };
}

// ───────────────────────────── 视口/尺寸 ─────────────────────────────

export const viewportMetrics = page =>
  page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
  }));

// ───────────────────────────── 爱情计时器 ─────────────────────────────

/** FluentSelect 不能靠"赋 value + 派发 change"驱动 Blazor，必须点击展开后点 fluent-option */
export async function pickSelect(page, idx, text) {
  await page.locator('fluent-select').nth(idx).click({ force: true });
  await sleep(420);
  const ok = await page.evaluate(
    ({ idx, text }) => {
      const s = document.querySelectorAll('fluent-select')[idx];
      const o = [...s.querySelectorAll('fluent-option')].find(x => x.textContent.trim() === text);
      if (!o) return false;
      o.click();
      return true;
    },
    { idx, text },
  );
  await sleep(850);
  return ok;
}

export const readLoveTime = page =>
  page.evaluate(() => {
    const sels = [...document.querySelectorAll('fluent-select')];
    const opts = i => [...sels[i].querySelectorAll('fluent-option')].map(o => o.textContent.trim());
    return {
      y: sels[0].value,
      m: sels[1].value,
      d: sels[2].value,
      yearCount: opts(0).length,
      dayOptions: opts(2),
      timers: [...document.querySelectorAll('div.timer')].map(t => t.textContent.trim()),
      tip: document.querySelector('.love-validation-tip')?.textContent.trim() || null,
    };
  });

export function parseTimer(s) {
  const m = /(\d+)\s*天,\s*(\d+)\s*小时,\s*(\d+)\s*分钟,\s*(\d+)\s*秒/.exec(s || '');
  return m ? { d: +m[1], h: +m[2], mi: +m[3], s: +m[4] } : null;
}

/** 「这一行现在是多少秒」——**必须把天/小时一起算进去**（P-042 家族的第三个判据陷阱）。
 *
 *  旧写法 `p.mi * 60 + p.s` 只取分钟与秒：2026-11-16 的 PR 全集里 LT-03 实测 `2.6s 推进 -3597 秒`
 *  —— 那 2.6 秒恰好**跨过整点**（59:57 → 00:00），分钟从 59 掉回 0，而小时被丢掉 ⇒ 差值变成 -3597。
 *  概率约 2.6/3600，但它一旦发生就是"红一次、单跑又绿"的假红，比真回归更浪费时间。
 *  凡是"两次读数相减"的判据，取数口径必须覆盖**全部进位位**，不能只取最右两位。 */
export const secsOf = p => p.d * 86400 + p.h * 3600 + p.mi * 60 + p.s;

/** 木鱼状态行取数：只认行尾数字，不绑定文案。
 *  文案改过两次（`次数: ` → `本次功德：`，C-50），把「数字比对」与「标签」解耦后，
 *  再改文案只需动两处显式标签断言：nav_fish 的 FISH-01 前缀 + FISH-07 的整串锚定。
 *  行尾 `$` 让 "本次功德：105" 不会误判成 10，`(\d+)` 贪婪匹配整段数字。 */
export function fishCount(text) {
  const m = /(\d+)\s*$/.exec((text ?? '').trim());
  return m ? Number(m[1]) : -1;
}

