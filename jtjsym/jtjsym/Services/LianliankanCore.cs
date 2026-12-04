using System.Text.Json;
using System.Text.Json.Serialization;

namespace jtjsym.Services;

/// <summary>
/// 连连看的存储键（《36》v2.0 §3.3）：<b>集中在这里，禁止散写</b>。
/// <para>《35》C-59 刚为"键名散落在页面里"付过一次代价（改名要同时改 razor / spec / 文档三处），
/// 所以这次从一开始就把键收进常量。方案 A（本地榜）只有两条键，都不含期号 ——
/// 按日分键一年长 365 条，而产品只需要"今日纪录"，读的时候比一下 <c>issue</c> 即可（《36》v2.1 §4.1）。</para>
/// </summary>
public static class LlkKeys
{
    /// <summary>当日对局进度。<c>sessionStorage</c>。</summary>
    public const string Session = "jtjsym.llk.session";

    /// <summary>今日最快：<c>{"issue":20261112,"sec":87}</c>。<c>localStorage</c>，单键单条。</summary>
    /// <remarks>
    /// <b>只装"今天"这一关</b>（P-105 / H-023）：历史关走 <see cref="BestFor"/> 的子键。
    /// 改口径前它是"最后一次通关的那一关"，于是玩历史关会把今日纪录顶掉且不可恢复。
    /// </remarks>
    public const string Best = "jtjsym.llk.best";

    /// <summary>
    /// 历史关的最快（P-105 甲案）：<c>jtjsym.llk.best.20260315</c>。
    /// <para><b>主键继续只装今天</b>，历史关各自一把子键 —— 这样"玩历史关"与"今日纪录"在存储层就物理隔离，
    /// 不依赖任何读写顺序或比较逻辑。键数上限 = 可玩天数（<c>MinIssue</c> 起 324 个），
    /// 单个 JSON 约 30 B，全填满 ~10 KB，与 <c>localStorage</c> 的 5 MB 配额无关。</para>
    /// <para>零迁移：老版本写在主键里的那条如果恰好是某个历史关，读的时候会回退到主键比对
    /// （见页面 <c>ReadBestAsync</c>），不需要一次性搬运脚本。</para>
    /// </summary>
    public static string BestFor(int issue) => $"{Best}.{issue}";

    /// <summary>
    /// 玩法遮罩是否看过（H-015）：<c>localStorage</c>，"1" = 已看过。
    /// <para>只挡首访：写死"1" 而不是存时间戳 —— 本期不做"重看入口"，
    /// 想看第二遍就清掉这条键（《39》§12 #7）。</para>
    /// </summary>
    public const string RulesSeen = "jtjsym.llk.rulesSeen";

    /// <summary>
    /// 玩家昵称（H-018）：<c>localStorage</c>，纯字符串。
    /// <para><b>只是"上次填过的名字"</b>，不是身份 —— 空/缺省 ⇒ 「神秘嘉宾」。
    /// 与 <see cref="Best"/> 分开存：纪录刷新时名字会跟着换，昵称不该被榜数据牵着走。</para>
    /// </summary>
    public const string Nickname = "jtjsym.llk.nickname";

    /// <summary>
    /// 超大模式开关（《63》C-123）：<c>localStorage</c>，"1" = 开、其它/缺省 = 关。
    /// <para><b>纯显示偏好</b>，不进快照：它不影响盘面、计时、次数中的任何一项，
    /// 所以开一局、关掉、再开一局都还是同一局（快照版本也不用动）。</para>
    /// <para>⚠ 只有"开"会写 "0" 吗？会 —— 显式写 "0" 而不是 removeItem：
    /// 后者会让"用户主动关掉"和"从没点过"共用同一条路径，将来加"默认开"的灰度时无法区分。</para>
    /// </summary>
    public const string BigTiles = "jtjsym.llk.bigTiles";
}

/// <summary>
/// 对局快照：<c>sessionStorage['jtjsym.llk.session']</c> 的载荷（《36》v2.0 §3.5）。
/// <para>棋盘一维 <b>320 格</b>（H-023 起；之前是 48），<c>0</c> = 空、<c>1..24</c> = 头像编号、
/// <c>-1</c> = 黑块。<b>没有派生字段</b> —— 连连看的连通性按需算、不缓存，所以 D-26 那种
/// "恢复时漏重建字段"的缺陷形态在这里不存在；这道闸要写全的是<b>结构</b>（长度 / 值域 / 成对），
/// 不是补丁（《36》v2.0 §3.1 末注）。</para>
/// <para><b>48 长度的老档零迁移地作废</b>：长度闸（<c>cells.Length != CellCount</c>）本身就拒它，
/// 不需要升版本、也不需要一次性搬运脚本（《57》v2.7 §7.4）。</para>
/// </summary>
public sealed class LianliankanSnapshot
{
    /// <summary>载荷版本。<b>只增不改</b>：结构一变就升版本，旧档自然整档作废。</summary>
    public const int CurrentVersion = 1;

    [JsonPropertyName("v")] public int V { get; set; }

    /// <summary>期号（<c>yyyyMMdd</c> 的整数，如 20261112）。跨天残留一律整档丢弃。</summary>
    [JsonPropertyName("issue")] public int Issue { get; set; }

    [JsonPropertyName("cells")] public int[]? Cells { get; set; }

    [JsonPropertyName("elapsedSec")] public int ElapsedSec { get; set; }

    /// <summary>
    /// 剩余提示次数（H-015）。<b>可空</b>：旧档没有这个字段，读出来是 <c>null</c> ⇒ 补满 3。
    /// <para><b>不升 <see cref="CurrentVersion"/></b>（《39》§4 拍板 4）：加一个可选字段是向后兼容的结构变化，
    /// 升版本反而要同时把 <c>TryFrom</c> 的"只认当前版本"改成白名单，以后每加一版都得回来改。</para>
    /// </summary>
    [JsonPropertyName("hints")] public int? Hints { get; set; }

    /// <summary>
    /// 剩余「灵感闪现」次数（《61》C-118）。<b>可空</b>：旧档没有这个字段，读出来是 <c>null</c> ⇒ 补满
    /// （<c>FlashTotal</c>，现在是 1）。
    /// <para><b>不升 <see cref="CurrentVersion"/></b>，与 <see cref="Hints"/> 的理由逐字相同
    /// （《39》§4 拍板 4）：加一个可选字段是向后兼容的结构变化，升版本反而要把 <c>TryFrom</c> 的
    /// "只认当前版本"改成白名单，以后每加一版都得回来改。</para>
    /// </summary>
    [JsonPropertyName("flash")] public int? Flash { get; set; }

    /// <summary>
    /// 起表时刻（Unix 毫秒，UTC）。<b>可空</b>：旧档没有这个字段 ⇒ 读出来 <c>null</c> ⇒ 用
    /// <see cref="ElapsedSec"/> 折算（见 <see cref="LianliankanCore.StartedAtOf"/>）。
    /// <para><b>不升 <see cref="CurrentVersion"/></b>，同 <see cref="Hints"/> 的理由（《39》§4 拍板 4）：
    /// 加一个可选字段是向后兼容的结构变化，升版本反而要把 <c>TryFrom</c> 的"只认当前版本"改成白名单。</para>
    /// <para><b>存 Unix 毫秒而不是 <c>DateTime</c></b>：<c>DateTime</c> 带 <c>Kind</c>，序列化写墙钟、
    /// 反序列化可能按 UTC 解释 —— 那个混用在"跨时区 + 夏令时"下是经典坑。毫秒是个纯数字，没有二义。
    /// 用 <c>DateTimeOffset.UtcNow</c> 与全项目同一口径（见 <c>IssueFor</c>）。</para>
    /// <para>有了它，<b>时间就不再只存在于 tick 计数器里</b>（D-42）：切页 / 刷新 / 锁屏 / 崩溃重启
    /// 都能用"现在 − 起表时刻"重算回来，而 <see cref="ElapsedSec"/> 退化成"上一次存档时的读数"。</para>
    /// </summary>
    [JsonPropertyName("startedAtMs")] public long? StartedAtUnixMs { get; set; }
}

/// <summary>本地榜的载荷：<c>{"issue":20261112,"sec":87,"n":198}</c>（《36》v2.1 §4.1 / 《57》v2.7 §7.4）。</summary>
/// <remarks>
/// <see cref="N"/> 是"这一关有多少块可消除"（<c>PlayableCount</c>）。H-023 把盘面从 48 格改成
/// 320 格之后，<b>旧纪录与新盘面没有可比性</b>：不记 n 的话 8×6 时代的 87 秒会一直挂着、永远打不破，
/// 而且不报错。读的时候按 <c>n == PlayableCount(issue)</c> 整条作废 —— 与快照的长度闸同构、零迁移。
/// </remarks>
public sealed class LlkBestRecord
{
    [JsonPropertyName("issue")] public int Issue { get; set; }
    [JsonPropertyName("sec")] public int Sec { get; set; }

    /// <summary>可消除方块数。<b>可空</b>：H-023 之前落的档没有这个键 ⇒ 读成 <c>null</c> ⇒ 整条作废。</summary>
    [JsonPropertyName("n")] public int? N { get; set; }
}

/// <summary>
/// 一条连通路径（H-015 / 《39》§3.1）。
/// <para><see cref="Points"/> 已<b>压缩</b>为只保留端点与拐点：相邻两点必同行或同列，
/// 且 <see cref="Turns"/> 恒等于 <c>Points.Count - 2</c>。盘外坐标（<c>-1</c> 或 <c>Rows</c>/<c>Cols</c>）
/// 会原样保留 —— 那是<b>算法语义</b>；"画在盘边"是渲染层的事（钳制在 JS 里做）。</para>
/// </summary>
public sealed record LlkPath(IReadOnlyList<(int R, int C)> Points, int Turns);

/// <summary>
/// 连连看的纯逻辑内核（《36》v2.0 §3.1）：不依赖 UI / JSRuntime，因此
/// <c>jtjsym.Tests</c> 能对"连通矩阵""每日确定性""坏档必拒"逐条断言。
/// <para><b>随机数不用 <c>System.Random</c></b>：<c>new Random(int)</c> 为兼容沿用 .NET Framework 的减法算法，
/// 微软只给"事实稳定"的承诺。换 .NET 大版本若序列变了，<b>同一期号的盘面就变了</b>，
/// 历史成绩与新盘面不再对应。这里内嵌 40 行 SplitMix64：跨版本恒定、零依赖、可单测。</para>
/// <para><b>可解性只在运行时保证</b>：生成期只做一次 <see cref="HasAnyPair"/> 检查 + 有界重排 + 确定性兜底，
/// 不做"贪心模拟可解"（贪心走到死局 ≠ 盘面无解，而重排兜底等于把死局换成可解盘 —— 那正是运行时
/// <see cref="Reshuffle"/> 干的事，没必要在生成期重来一遍）。</para>
/// </summary>
public sealed class LianliankanCore
{
    /// <summary>棋盘行数（H-023 起 20：生肖点阵是 20×16 —— 16 列的横向比例才装得下一个"兽形"）。</summary>
    public const int Rows = 20;

    /// <summary>棋盘列数。</summary>
    public const int Cols = 16;

    /// <summary>
    /// <b>格位数</b>恒为 320（不是方块数）。下标换算、快照长度、DOM 格数、寻路状态编码全按它。
    /// <para>可消除方块数按月不同（v2.8 降量后 128~130），那个量是 <see cref="LianliankanThemes.PlayableCount"/> ——
    /// <b>两个量不能合并</b>：把 <c>_cells</c> 改成"只装方块"会同时打断 <c>Index(r,c)</c> 的还原、
    /// 快照长度闸、<c>PairShuffleMoves</c> 的置换、以及渲染的格位对齐（《57》v2.7 §2）。</para>
    /// </summary>
    public const int CellCount = Rows * Cols;      // 320 个格位

    public const int FaceCount = 24;

    /// <summary>
    /// 黑块的格值（H-023）。<b>是 <c>-1</c> 而不是"另立一张 bool 表"</b>：快照要能自证 ——
    /// 格值随档往返，而"从点阵推黑块"会在 e2e 的合成盘上凭空画出整只生肖（造盘用例注入 4 块残局，
    /// 盘上却站着 190 个黑块）。
    /// <para>代价是 Core 里所有「空 / 占位」判据都得从 <c>!= 0</c> / <c>== 0</c> 改成
    /// <c>&gt; 0</c> / <c>&lt;= 0</c>（共 9 处，逐条见 <c>U17-1..5</c>）。漏一处就是静默坏：
    /// 黑块被成对消掉、被洗走、或者被当成障碍以外的"空"。</para>
    /// </summary>
    public const int Obstacle = -1;

    /// <summary>用时上界（秒）：一天。越界说明档被改过。</summary>
    public const int MaxElapsedSec = 86400;

    /// <summary>
    /// 单局限时（H-020 / H-023 重新核算）：<b>用满即判负</b>（<c>500</c> 秒整那一拍就算超时）。
    /// <para><b>与 <see cref="MaxElapsedSec"/> 是两件事</b>：那个是"档被改过"的<b>结构闸</b>（一天），
    /// 这个是<b>产品规则</b>。别把两者合并 —— 结构闸要宽到能装下任何合法老档，规则闸要窄到能当玩法。</para>
    /// <para>放 Core 而不是页面：判定（<see cref="IsOverLimit"/>）与文案（<c>LlkCopy</c> 里那句"用满 N 秒"）
    /// 必须同源，否则改限时会出现"判定 500、文案 180"。</para>
    /// <para><b>300 → 500 的依据不是感觉</b>（《57》v2.7 §4.1）：一局只有 67~108 对（不是满盘 160 对），
    /// 每对 4.6~7.5 秒，300 秒对「鸡」那张（67 对）只剩 4.5 秒/对，比 v2.2 的满盘口径紧 1.4 倍。
    /// 500 秒把最紧的那张放回 7.5 秒/对。</para>
    /// <para><b>v2.8 降量后（《61》C-117）这条限时不用动</b>：一局变成 64~65 对，500 秒 ⇒ 7.69~7.81 秒/对，
    /// 12 张之间的极差从 41 对收到 1 对 —— 限时第一次做到"对每个月都一样松"。</para>
    /// </summary>
    public const int TimeLimitSec = 500;

    /// <summary>用满限时了吗（H-020）。<b>含等号</b>：<c>500</c> 秒整即判负。</summary>
    public static bool IsOverLimit(int elapsedSec) => elapsedSec >= TimeLimitSec;

    /// <summary>
    /// 可玩期号下界（H-018）：关卡开放的第一天。日历页只给这一天之后的格子，服务端也用它当第二道闸
    /// （<c>LianliankanLeaderboard.SubmitAsync</c>）—— 会话档在浏览器侧、<c>issue</c> 可以伪造，
    /// 页面拦截不能当唯一防线。
    /// <para><b>上界不能写常量</b>（是"今天"），所以闸的两端不对称；要改下界只改这一处。</para>
    /// <para><b>H-023 起放宽到 2026-01-01</b>（原 <c>20261101</c>）：生肖月主题要求「历史月也能进」，
    /// 否则日历翻不回 1 月、一年只有当月四天可玩。放宽把历史关从 20 天变成 <b>324 天</b> ——
    /// 因此它必须先有 P-105 的双键（<see cref="LlkKeys.BestFor"/>）兜住，否则玩任何历史关都会把今日纪录顶掉。</para>
    /// </summary>
    public const int MinIssue = 20260101;

    /// <summary>重排上限。超过就进确定性兜底，不"放水"继续摇。</summary>
    private const int ReshuffleLimit = 20;

    /// <summary>最多允许的拐弯数（经典连连看：≤2 拐）。<b>public</b>：页面要用它按 <c>Turns</c> 分流（H-015）。</summary>
    public const int TurnLimit = 2;

    /// <summary>
    /// 每局提示次数（H-015；《61》C-119 从 3 提到 <b>5</b>）。
    /// <para>提的理由不是"玩家抱怨"，而是<b>盘面变了两次</b>：v2.7 的 320 格与 v2.8 的降量都让
    /// "一眼看不出可连对"成为常态（每张脸 4~6 张、铺在 20×16 的点阵上）。3 次提示在 64 对的新盘上
    /// 撑不到半局，而提示是<b>指路</b>不是代打 —— 多给几次不会让人少玩，只会让人少卡住。</para>
    /// <para>⚠ 改这个数要连带改 <c>LlkCopy.RuleHints</c>（它是插值、会自动跟）与 <c>LL-19</c>（写死了 '提示 5'）。</para>
    /// </summary>
    public const int HintTotal = 5;

    /// <summary>
    /// 每局「灵感闪现」次数（《61》C-118）：<b>只有 1 次</b>，定位是"替你消一对"。
    /// <para>与 <see cref="HintTotal"/> 是两种不同的帮助，别合并成一个数：提示是<b>指路</b>（点两格亮起来，
    /// 玩家自己连），闪现是<b>代打</b>（替玩家点两下、真的消掉）。前者可以给多次，
    /// 后者给多次就等于"一半的盘不用玩"。</para>
    /// <para><b>为什么是常量而不是可配置</b>：次数会进按钮文案与规则第 4 行，
    /// 两处都从它派生（<c>LlkCopy.HintButton</c> / <c>FlashButton</c>），改这里就够。</para>
    /// </summary>
    public const int FlashTotal = 1;

    private static readonly int[] Dr = { -1, 1, 0, 0 };
    private static readonly int[] Dc = { 0, 0, -1, 1 };

    private readonly int[] _cells;
    private readonly Rng _rng;

    private LianliankanCore(int issue, Rng rng)
    {
        Issue = issue;
        _rng = rng;
        _cells = new int[CellCount];
    }

    /// <summary>本局期号。</summary>
    public int Issue { get; }

    /// <summary>剩余方块数（0 = 已通关）。</summary>
    public int RemainingCount { get; private set; }

    /// <summary>剩余提示次数（H-015，默认 <see cref="HintTotal"/>）。<b>只有 <see cref="UseHint"/> 能减</b>。</summary>
    public int HintsLeft { get; private set; } = HintTotal;

    /// <summary>剩余「灵感闪现」次数（《61》C-118，默认 <see cref="FlashTotal"/>）。<b>只有 <see cref="UseFlash"/> 能减</b>。</summary>
    public int FlashLeft { get; private set; } = FlashTotal;

    public bool IsCleared => RemainingCount == 0;

    /// <summary>棋盘只读视图（一维、行优先）。测试与序列化用。</summary>
    public IReadOnlyList<int> Cells => _cells;

    // ───────────────────────── 期号 ─────────────────────────

    /// <summary>
    /// 期号 = 北京时间（UTC+8）的 <c>yyyyMMdd</c>。
    /// <para><b>固定偏移，不查系统时区</b>：中国无夏令时、偏移恒 +8；
    /// 而 <c>"China Standard Time"</c> 是 Windows ID、<c>"Asia/Shanghai"</c> 才是 tzdata ID，
    /// CI 是 ubuntu —— 用系统时区纯属自找跨平台麻烦（《36》v2.0 §0 #8）。</para>
    /// <para>时钟由调用方传入（不在这里摸 <c>DateTime.Now</c>），否则"跨日换关"根本没法单测。</para>
    /// </summary>
    public static int IssueFor(DateTimeOffset now) =>
        int.Parse(now.ToOffset(TimeSpan.FromHours(8)).ToString("yyyyMMdd"));

    // ───────────────────────── 生成 ─────────────────────────

    /// <summary>
    /// 按 <paramref name="issue"/> 确定性铺盘：可消除格上放 24 张脸（<b>按对定额</b>）→ Fisher-Yates → 铺开。
    /// <para>同一天（同 issue）无论谁来跑，盘面逐格相同 —— 这是"每日一关"的全部技术含义。</para>
    /// <para>格位角色（空 / 脸 / 黑块）来自 <see cref="LianliankanThemes.CellKind"/>：那 12 张点阵既是
    /// "这一关长什么样"的唯一真源，也是"哪里有方块"的唯一真源。</para>
    /// </summary>
    public static LianliankanCore NewDaily(int issue)
    {
        var core = new LianliankanCore(issue, Rng.ForIssue(issue));
        core.FillAllShuffled();

        var rounds = 0;
        while (!core.HasAnyPair() && rounds < ReshuffleLimit)
        {
            core.ShuffleRemaining();
            rounds++;
        }

        // 兜底不靠概率：20 次仍无解（理论极罕见）时按确定性规则把一对同号搬到相邻两格。
        if (!core.HasAnyPair()) core.ForcePair();
        return core;
    }

    /// <summary>
    /// 按点阵铺盘（H-023）。
    /// <para><b>按对定额</b>：先把"对数"在 24 张脸之间尽量均分（<c>q</c> 或 <c>q+1</c> 对），
    /// 再把每对的两次出现打散到可消除格上。这样每种脸的张数恒为偶数、且落在 4~10 之间
    /// （v2.8 降量后 64~65 对 ⇒ 每张脸 2~3 对 = 4/6 张），成对闸与"看起来像随机"这两件事同时满足。
    /// <para>⚠ <b>不能写成"24 张脸各 2 张"</b>（v1.x 的铺法）：那两个量在 320 格盘上根本对不上 ——
    /// 48 张脸填不满 194 个格位，<c>RemainingCount</c> 会永远停在 146。
    /// </para>
    /// </summary>
    private void FillAllShuffled()
    {
        var playable = new List<int>(CellCount);
        for (var i = 0; i < CellCount; i++)
        {
            var kind = LianliankanThemes.CellKind(Issue, i);
            if (kind == LianliankanThemes.LlkCellKind.Block) _cells[i] = Obstacle;
            else if (kind == LianliankanThemes.LlkCellKind.Face) playable.Add(i);
            else _cells[i] = 0;
        }

        // 可消除格必为偶数（U16-1 钉点阵）。真出现奇数就丢最后一格当空位 ——
        // 宁可少一块也不能让成对闸在"自己生成的盘"上失效（那会让存档永远读不回来）。
        if (playable.Count % 2 == 1) playable.RemoveAt(playable.Count - 1);

        var pairs = playable.Count / 2;
        var basePairs = pairs / FaceCount;
        var extra = pairs % FaceCount;                 // 前 extra 张脸多摊一对

        var values = new List<int>(playable.Count);
        for (var f = 0; f < FaceCount; f++)
        {
            var copies = 2 * (basePairs + (f < extra ? 1 : 0));
            for (var k = 0; k < copies; k++) values.Add(f + 1);
        }

        Shuffle(values);                               // 原地洗牌
        for (var i = 0; i < playable.Count; i++) _cells[playable[i]] = values[i];

        RemainingCount = playable.Count;
    }

    /// <summary>
    /// 把<b>剩余方块</b>的值在占用格之间重排（占用位置不变 ⇒ 剩余数不变）。
    /// <para>⚠ <c>&gt; 0</c> 不是 <c>!= 0</c>（H-023 #2）：黑块是 <c>-1</c>，写成 <c>!= 0</c> 会把它卷进重排，
    /// 症状是"每重排一次五官就游走"——图案逐局变形，而其余判据全绿。</para>
    /// </summary>
    private void ShuffleRemaining()
    {
        var slots = new List<int>(CellCount);
        for (var i = 0; i < CellCount; i++)
        {
            if (_cells[i] > 0) slots.Add(i);
        }
        if (slots.Count < 2) return;

        var values = new int[slots.Count];
        for (var i = 0; i < slots.Count; i++) values[i] = _cells[slots[i]];

        Shuffle(values);
        for (var i = 0; i < slots.Count; i++) _cells[slots[i]] = values[i];
    }

    /// <summary>Fisher-Yates（用内嵌 <see cref="Rng"/>，不用 <c>System.Random</c>）。</summary>
    /// <remarks>
    /// 参数是 <see cref="IList{T}"/> 而不是 <c>int[]</c>：铺盘时待洗的是一张 <c>List&lt;int&gt;</c>
    /// （张数随月份变），重排时是数组 —— 两处共用同一份洗牌，否则两套随机序迟早对不上。
    /// </remarks>
    private void Shuffle(IList<int> values)
    {
        for (var i = values.Count - 1; i > 0; i--)
        {
            var j = _rng.Next(i + 1);
            (values[i], values[j]) = (values[j], values[i]);
        }
    }

    /// <summary>
    /// 确定性兜底：把一对同号搬到两个<b>相邻</b>格（相邻必可连，0 拐）。
    /// <para>优先搬到"两个相邻的已占用格"（连占用集都不动）；没有这种格子时退回
    /// "两个相邻的空格"，把原位置腾空 —— 两条路都保持<b>剩余数与图案多重集不变</b>。</para>
    /// </summary>
    private void ForcePair()
    {
        var (i, j) = FirstPair();
        if (i < 0) return;

        var (a, b) = FirstAdjacent(occupied: true);
        if (a >= 0)
        {
            MovePairTo(i, j, a, b);
            return;
        }

        (a, b) = FirstAdjacent(occupied: false);
        if (a < 0) return;

        // 搬到两个相邻空格：数量与多重集都不变（原两格腾空）
        var face = _cells[i];
        _cells[i] = 0;
        _cells[j] = 0;
        _cells[a] = face;
        _cells[b] = face;
    }

    /// <summary>把 <paramref name="i"/>/<paramref name="j"/> 这一对同号搬到 <paramref name="a"/>/<paramref name="b"/>（交换式，占用集不变）。</summary>
    private void MovePairTo(int i, int j, int a, int b)
    {
        // 先保证 a 上是对子上的一枚，再保证 b
        SwapCells(i, a);
        var other = j == a ? i : j;   // i 与 a 交换后，对子的另一枚可能被换到了 i 上
        SwapCells(other, b);
    }

    private void SwapCells(int x, int y)
    {
        if (x == y) return;
        (_cells[x], _cells[y]) = (_cells[y], _cells[x]);
    }

    private (int I, int J) FirstPair()
    {
        for (var i = 0; i < CellCount; i++)
        {
            if (_cells[i] <= 0) continue;                  // H-023 #3：两枚黑块会被判成"一对"
            for (var j = i + 1; j < CellCount; j++)
            {
                if (_cells[j] == _cells[i]) return (i, j);
            }
        }
        return (-1, -1);
    }

    /// <summary>
    /// 行优先找第一对相邻格：先看右侧、再看下方（4 邻接）。
    /// <para><paramref name="occupied"/> = true 时是"两个都<b>有脸</b>的相邻格"（<c>&gt; 0</c>）；
    /// = false 时是"两个都<b>空</b>的相邻格"（<c>== 0</c>，黑块天然不算空，<b>这一支不许改</b>：
    /// 它问的是"能不能落一枚脸"，黑块不是脸）。</para>
    /// </summary>
    private (int A, int B) FirstAdjacent(bool occupied)
    {
        static int Idx(int r, int c) => r * Cols + c;

        for (var r = 0; r < Rows; r++)
        {
            for (var c = 0; c < Cols; c++)
            {
                var p = Idx(r, c);
                if (occupied ? _cells[p] <= 0 : _cells[p] != 0) continue;

                if (c + 1 < Cols)
                {
                    var q = Idx(r, c + 1);
                    if (occupied ? _cells[q] > 0 : _cells[q] == 0) return (p, q);
                }
                if (r + 1 < Rows)
                {
                    var q = Idx(r + 1, c);
                    if (occupied ? _cells[q] > 0 : _cells[q] == 0) return (p, q);
                }
            }
        }
        return (-1, -1);
    }

    // ───────────────────────── 读取与操作 ─────────────────────────

    public static bool InBoard(int r, int c) => r >= 0 && r < Rows && c >= 0 && c < Cols;

    private static int Index(int r, int c) => r * Cols + c;

    /// <summary>格上的头像编号（0 = 空、<c>-1</c> = 黑块、越界 0）。</summary>
    public int FaceAt(int r, int c) => InBoard(r, c) ? _cells[Index(r, c)] : 0;

    /// <summary>
    /// 这一格能不能落一枚<b>脸</b>（黑块与越界都不行）。
    /// <para>⚠ 这里的 <c>== 0</c> 是<b>刻意的</b>，不要在"统一改 &gt; 0"那轮顺手改掉：它问的是
    /// "空吗"，而黑块不是空 —— <c>-1</c> 天然被排除，改了反而错。</para>
    /// </summary>
    public bool IsEmpty(int r, int c) => !InBoard(r, c) || _cells[Index(r, c)] == 0;

    /// <summary>
    /// 经典 ≤2 拐连通判定：从两格出发逐格扩散，状态带"进入方向 + 已拐弯数"，&gt;2 剪枝。
    /// <para><b>盘外扩 1 圈空边界</b>：从盘外绕行只需贴着边框走一格，1 圈足够；
    /// 少了这一圈，两个贴边同号块会被判"不可连"（这是最常写错的一条）。</para>
    /// <para>用"按拐弯数松弛"而不是纯 BFS：代价不是步数而是拐弯数，步数 BFS 会先到先得、
    /// 把拐弯更少但步数更多的路径漏掉。</para>
    /// </summary>
    public bool CanConnect(int r1, int c1, int r2, int c2)
    {
        if (!InBoard(r1, c1) || !InBoard(r2, c2)) return false;
        if (r1 == r2 && c1 == c2) return false;

        var face = _cells[Index(r1, c1)];
        if (face <= 0 || face != _cells[Index(r2, c2)]) return false;   // H-023 #5：两枚黑块不许判成可连

        // 坐标范围 [-1, Rows] × [-1, Cols]：越界一律视为空格（那圈边界）
        var cols = Cols + 2;
        var best = new int[(Rows + 2) * cols * 4];
        Array.Fill(best, int.MaxValue);

        var queue = new Queue<(int R, int C, int D, int T)>();

        // H-023：黑块（-1）在这里走 `!= 0` 分支 ⇒ 算"挡路"。这是刻意的取舍（《57》v2.7 §4 末注）：
        // 黑块只做装饰的话连线会从黑块上穿过去（第 6 月蛇、第 3 月虎最明显），观感更差。
        bool Blocked(int r, int c) => InBoard(r, c) && _cells[Index(r, c)] != 0;
        int StateIndex(int r, int c, int d) => ((r + 1) * cols + (c + 1)) * 4 + d;
        bool OutOfRange(int r, int c) => r < -1 || r > Rows || c < -1 || c > Cols;

        for (var d = 0; d < 4; d++)
        {
            var nr = r1 + Dr[d];
            var nc = c1 + Dc[d];
            if (OutOfRange(nr, nc)) continue;
            if (nr == r2 && nc == c2) return true;      // 紧贴的同号：0 拐
            if (Blocked(nr, nc)) continue;
            var si = StateIndex(nr, nc, d);
            if (best[si] <= 0) continue;
            best[si] = 0;
            queue.Enqueue((nr, nc, d, 0));
        }

        while (queue.Count > 0)
        {
            var (r, c, d, t) = queue.Dequeue();
            for (var nd = 0; nd < 4; nd++)
            {
                if (nd == (d ^ 1)) continue;            // 原地掉头：白绕一圈，不可能更优
                var nt = nd == d ? t : t + 1;
                if (nt > TurnLimit) continue;

                var nr = r + Dr[nd];
                var nc = c + Dc[nd];
                if (OutOfRange(nr, nc)) continue;
                if (nr == r2 && nc == c2) return true;
                if (Blocked(nr, nc)) continue;

                var si = StateIndex(nr, nc, nd);
                if (best[si] <= nt) continue;
                best[si] = nt;
                queue.Enqueue((nr, nc, nd, nt));
            }
        }

        return false;
    }

    /// <summary>
    /// 带路径的连通判定（H-015 / 《39》§3.1）：<b>一次搜索拿全部信息</b>。
    /// <para><paramref name="maxTurns"/> 只影响剪枝：传 <see cref="TurnLimit"/> = "按判定口径"；
    /// 传 <see cref="int.MaxValue"/> = "只要有路就给最省拐的那条"。调用方<b>只用 MAX 调一次</b>，
    /// 再按 <see cref="LlkPath.Turns"/> 分流（≤2 消除 / ≥3 画虚线 / null 抖动）。</para>
    /// <para>实现是 <b>0-1 BFS</b>（代价是拐数不是步数）：同向 <c>AddFirst</c>、转向 <c>AddLast</c>，
    /// 所以出队顺序按拐数单调不减。用普通步数 BFS 会"先到先得"，把拐更少但路更长的解漏掉。</para>
    /// <para><b>但 0-1 BFS 只修好了跨层</b>（<c>t</c> 单调）：同层（<c>t</c> 相同）内部的展开顺序仍由入队方式决定，
    /// "转向命中"可能抢在"同向命中"之前 —— D-37 之前这里首次踩到终点就 <c>return</c>，实测 16.6% 的对多报 1 拐，
    /// 页面因此把 4.02% 的可连对判成「连不上」，最坏在最后一对时**卡死**。
    /// 修法是<b>延迟返回</b>：同层找完、比出最省再返回（见循环内 <c>best</c> 的注释）。
    /// 所以"最省"这条契约由 <c>U9</c>（递增 k 求真值）+ <c>U10</c>（4 块确定性盘）看守，
    /// <c>U1</c> 只钉有界调用的存在性、<c>U2</c> 只钉路径自洽，两者都证明不了"最省"。</para>
    /// </summary>
    public LlkPath? TryFindPath(int r1, int c1, int r2, int c2, int maxTurns)
    {
        if (!InBoard(r1, c1) || !InBoard(r2, c2)) return null;
        if (r1 == r2 && c1 == c2) return null;

        var face = _cells[Index(r1, c1)];
        if (face <= 0 || face != _cells[Index(r2, c2)]) return null;   // H-023 #6：与 CanConnect 同一道脸闸

        // 与 CanConnect 同一套状态编码：坐标范围 [-1, Rows] × [-1, Cols]，状态 = (r, c, 进入方向)
        var cols = Cols + 2;
        var stateCount = (Rows + 2) * cols * 4;
        var dist = new int[stateCount];
        Array.Fill(dist, int.MaxValue);
        var parent = new int[stateCount];
        Array.Fill(parent, -1);

        bool OutOfRange(int r, int c) => r < -1 || r > Rows || c < -1 || c > Cols;
        bool Blocked(int r, int c) => InBoard(r, c) && _cells[Index(r, c)] != 0;   // 黑块挡路，同 CanConnect
        int StateIndex(int r, int c, int d) => ((r + 1) * cols + (c + 1)) * 4 + d;
        (int R, int C) CellOf(int s)
        {
            var p = s / 4;
            return (p / cols - 1, p % cols - 1);
        }

        // ⚠ 回溯后必须补起点：起点状态记 -1 当哨兵，parent 链里**没有起点本身**（《39》§3.2 实现坑）。
        //   只按 parent 回溯会少掉第一段、Turns 也算错。
        LlkPath Build(int endState)
        {
            var raw = new List<(int R, int C)>();
            for (var s = endState; s >= 0; s = parent[s]) raw.Add(CellOf(s));
            raw.Reverse();
            raw.Insert(0, (r1, c1));
            raw.Add((r2, c2));

            // 压缩：只保留端点与拐点。先按"完全重合"去重，再按方向是否改变判定 ——
            // Math.Sign(0) == 0 会把"水平段接水平段"和"水平段接垂直段"混在一起，所以必须先去掉零长段。
            var pts = new List<(int R, int C)>(raw.Count);
            foreach (var p in raw)
            {
                if (pts.Count > 0 && pts[^1] == p) continue;
                if (pts.Count >= 2)
                {
                    var prev = pts[^2];
                    var last = pts[^1];
                    if (Math.Sign(last.R - prev.R) == Math.Sign(p.R - last.R) &&
                        Math.Sign(last.C - prev.C) == Math.Sign(p.C - last.C))
                    {
                        pts[^1] = p;                       // 同向：把中间点吃掉
                        continue;
                    }
                }
                pts.Add(p);
            }

            // Turns 由压缩后的点数反推，不信 BFS 里累加的 t（"起点到终点直线"时两者对不上）
            return new LlkPath(pts, pts.Count - 2);
        }

        var deque = new LinkedList<int>();

        // D-37：命中终点后不立刻返回，先在**同一层**里比出最省的那条。
        LlkPath? best = null;

        for (var d = 0; d < 4; d++)
        {
            var nr = r1 + Dr[d];
            var nc = c1 + Dc[d];
            if (OutOfRange(nr, nc)) continue;
            if (nr == r2 && nc == c2) return new LlkPath(new[] { (r1, c1), (r2, c2) }, 0);   // 紧贴：0 拐
            if (Blocked(nr, nc)) continue;

            var si = StateIndex(nr, nc, d);
            if (dist[si] <= 0) continue;
            dist[si] = 0;
            parent[si] = -1;
            deque.AddFirst(si);
        }

        while (deque.Count > 0)
        {
            var cur = deque.First!.Value;
            deque.RemoveFirst();

            var t = dist[cur];
            if (t == int.MaxValue) continue;               // 陈旧条目：起点 4 向之间互相覆盖时可能出现
            var (r, c) = CellOf(cur);
            var d = cur % 4;

            for (var nd = 0; nd < 4; nd++)
            {
                if (nd == (d ^ 1)) continue;               // 原地掉头：白绕一圈，不可能更优
                var nt = nd == d ? t : t + 1;
                if (nt > maxTurns) continue;

                var nr = r + Dr[nd];
                var nc = c + Dc[nd];
                if (OutOfRange(nr, nc)) continue;
                if (nr == r2 && nc == c2)
                {
                    // D-37：这里**不能**首次命中就返回。0-1 BFS 只保证出队时 t 非降，
                    // 同层（t 相同）内部的展开顺序由入队方式决定（同向 AddFirst / 转向 AddLast），
                    // 于是"转向命中（t+1）"可能抢在"同向命中（t）"之前 —— 多报 1 拐。
                    // 页面按 Turns ≤ TurnLimit 分流，多报 1 就会把"两折可连"判成「连不上」。
                    var cand = Build(cur);
                    if (best is null || cand.Turns < best.Turns) best = cand;
                    if (best.Turns <= t) return best;      // 本层已是理论下界：后续命中只会 ≥ t
                    continue;                              // 否则把本层找完（同向命中的 delta=0 可能还在后面）
                }
                if (Blocked(nr, nc)) continue;

                var si = StateIndex(nr, nc, nd);
                if (dist[si] <= nt) continue;
                dist[si] = nt;
                parent[si] = cur;
                if (nd == d) deque.AddFirst(si);           // 0 权：插队首
                else deque.AddLast(si);                    // 1 权：排队尾
            }
        }

        return best;
    }

    /// <summary>
    /// 找一对<b>可连</b>的同号（H-015 提示按钮）。行优先确定性扫描，顺序与 <see cref="HasAnyPair"/> 一致，
    /// 所以"同一盘扫两次结果相同"（U6 钉住这条）。
    /// <para><paramref name="excludeIdx"/>：跳过<b>含该格</b>的对。玩家已选中一格时点提示，
    /// 若提示对含那一格，屏幕上会同时出现 <c>is-selected</c> 与 <c>is-hint</c>（两个 outline 抢同一属性）。</para>
    /// <para><paramref name="preferBottom"/>（《61》C-118）：从<b>右下往左上</b>扫，首个命中即返回。
    /// 连点「灵感闪现」时，正扫会让它永远从左上角开始啃（每次消掉全域最先找到的那对），
    /// 玩家的感受是"它老在左上角帮我"；倒扫就是"从底部帮我"，且同样是确定性的。</para>
    /// <para>⚠ <b>别改成"扫完取最后一个候选"</b>：那是 51k 次 <see cref="CanConnect"/>（每次一趟 0-1 BFS），
    /// 320 格上一按就是几秒的卡顿。倒扫的代价与正扫完全相同。</para>
    /// </summary>
    public (int R1, int C1, int R2, int C2)? FindHintPair(int? excludeIdx = null, bool preferBottom = false)
    {
        for (var step = 0; step < CellCount; step++)
        {
            var i = preferBottom ? CellCount - 1 - step : step;
            if (_cells[i] <= 0) continue;                  // H-023 #7：提示不许高亮两枚黑块
            if (excludeIdx == i) continue;

            for (var j = i + 1; j < CellCount; j++)
            {
                if (_cells[j] != _cells[i]) continue;
                if (excludeIdx == j) continue;
                if (CanConnect(i / Cols, i % Cols, j / Cols, j % Cols))
                    return (i / Cols, i % Cols, j / Cols, j % Cols);
            }
        }

        return null;
    }

    /// <summary>
    /// 扣一次提示。<b>0 次或已通关一律返回 false 且不扣</b>（《39》§3.3）。
    /// <para>页面必须先 <see cref="FindHintPair"/> 找到对、再调这里 —— 反过来会在"死局瞬间点提示"时白扣一次。</para>
    /// </summary>
    public bool UseHint()
    {
        if (HintsLeft <= 0 || IsCleared) return false;
        HintsLeft--;
        return true;
    }

    /// <summary>
    /// 扣一次「灵感闪现」（《61》C-118）。<b>0 次或已通关一律返回 false 且不扣</b> —— 与 <see cref="UseHint"/> 同构。
    /// <para>页面必须先 <see cref="FindHintPair"/> 找到对、再调这里：反过来会在"死局瞬间点闪现"白扣一次。
    /// 那条纪律在 <c>UseHint</c> 上已经写过一遍，这里是第二个调用方，别当它不适用。</para>
    /// </summary>
    public bool UseFlash()
    {
        if (FlashLeft <= 0 || IsCleared) return false;
        FlashLeft--;
        return true;
    }

    /// <summary>消除一格（只清值，不做连通判定 —— 判定由调用方先做）。黑块不可消（H-023 #8）。</summary>
    public bool Remove(int r, int c)
    {
        if (!InBoard(r, c)) return false;
        var i = Index(r, c);
        if (_cells[i] <= 0) return false;

        _cells[i] = 0;
        RemainingCount--;
        return true;
    }

    /// <summary>盘上是否还存在任意一对可连的同号（死局判定）。<b>两枚黑块不算一对</b>（H-023 #9）。</summary>
    public bool HasAnyPair()
    {
        for (var i = 0; i < CellCount; i++)
        {
            if (_cells[i] <= 0) continue;
            for (var j = i + 1; j < CellCount; j++)
            {
                if (_cells[j] != _cells[i]) continue;
                if (CanConnect(i / Cols, i % Cols, j / Cols, j % Cols)) return true;
            }
        }
        return false;
    }

    /// <summary>
    /// 死局重排：只重排剩余方块，重排后必须存在可连对（上限 + 确定性兜底）。
    /// <para>空洞盘上"剩 2 块必然可连"是<b>旧结论</b>（48 格时代）：H-023 起黑块挡路，两块之间
    /// 可能 ≥3 拐（《57》v2.7 §4 实测 3.0%~5.9% 的格位对）。所以兜底不能省 ——
    /// <see cref="ForcePair"/> 把一对脸搬到两个相邻空格，0 拐必通。
    /// 代价是玩家会看到"一对瞬移"（每 1~2 局一次），这是本版<b>已知且接受</b>的取舍。</para>
    /// </summary>
    public bool Reshuffle()
    {
        for (var round = 0; round < ReshuffleLimit; round++)
        {
            ShuffleRemaining();
            if (HasAnyPair()) return true;
        }

        ForcePair();
        return HasAnyPair();
    }

    /// <summary>
    /// 把「重排前 / 重排后」两份盘面翻译成一次置换（H-017）。
    /// <para><b>纯函数、不进字段</b>：少一条"未重排时必须为空"的不变式，也就能用固定输入断言固定输出
    /// （<see cref="Reshuffle"/> 用 <c>Rng.ForIssue</c>，期号一变置换就变，拿它当断言输入不可复现）。</para>
    /// <para><b>同脸配对</b>：同脸方块视觉全同，配对顺序无所谓，但必须先认「同位」——
    /// 重排前后都在同一格 = 没动。少了这一步，同一张脸留在原格也会被判成一次移动（平移 0px 的空动画）。</para>
    /// <para><b>多重集被破坏时返回空表</b>（不是重排、是别的东西改了盘）：宁可不动，也不要画错。</para>
    /// </summary>
    public static IReadOnlyList<(int From, int To)> PairShuffleMoves(
        IReadOnlyList<int> before, IReadOnlyList<int> after)
    {
        if (before.Count != CellCount || after.Count != CellCount) return Array.Empty<(int, int)>();

        var olds = new Dictionary<int, List<int>>();
        var news = new Dictionary<int, List<int>>();
        for (var i = 0; i < CellCount; i++)
        {
            if (before[i] > 0) { if (!olds.TryGetValue(before[i], out var l)) olds[before[i]] = l = new(); l.Add(i); }
            if (after[i] > 0) { if (!news.TryGetValue(after[i], out var m)) news[after[i]] = m = new(); m.Add(i); }
        }

        var moves = new List<(int From, int To)>();
        foreach (var (face, newIdx) in news)
        {
            if (!olds.TryGetValue(face, out var oldIdx) || oldIdx.Count != newIdx.Count)
                return Array.Empty<(int, int)>();               // 多重集不一致

            var newSet = new HashSet<int>(newIdx);
            var oldSet = new HashSet<int>(oldIdx);
            var restOld = oldIdx.Where(i => !newSet.Contains(i)).ToList();
            var restNew = newIdx.Where(i => !oldSet.Contains(i)).ToList();
            for (var k = 0; k < restOld.Count; k++) moves.Add((restOld[k], restNew[k]));
        }
        return moves;
    }

    // ───────────────────────── 快照 ─────────────────────────

    public LianliankanSnapshot ToSnapshot(int elapsedSec, DateTimeOffset? startedAt = null) => new()
    {
        V = LianliankanSnapshot.CurrentVersion,
        Issue = Issue,
        Cells = (int[])_cells.Clone(),
        ElapsedSec = elapsedSec,
        Hints = HintsLeft,
        // 《61》C-118：闪现次数与提示同款 —— 漏写这一行，刷新后按钮会"回满"（而 Hints 是对的，
        // 于是症状看起来像"只有闪现没保存"，最容易怀疑到存储层去）。
        Flash = FlashLeft,
        // D-42：起表时刻进快照。**没起表（startedAt is null）就写 null** ——
        // "打开页面还没点"这种档不该带一个起表时刻，否则刷新一下就把空等的时间算进成绩。
        StartedAtUnixMs = startedAt?.ToUnixTimeMilliseconds(),
    };

    /// <summary>
    /// 从快照里取起表时刻（D-42）。新档直接读 <see cref="LianliankanSnapshot.StartedAtUnixMs"/>；
    /// 老档（无该字段）按"读到它的此刻往前推 <c>elapsedSec</c> 秒"折算。
    /// </summary>
    /// <remarks>
    /// <para><b>老档的代价要说清</b>：折算结果是"从现在倒推"，等于假设"存档那一刻正是最后一次读数"。
    /// 于是老档"关掉等一天再打开"不会被惩罚（而新档会）。这只在迁移那一次发生，
    /// 之后落盘的档都带真实起表时刻 —— 可接受，且不会误判成作弊。</para>
    /// <para><c>Math.Clamp</c> 兜住坏档：<c>elapsedSec</c> 已经在 <see cref="TryFrom"/> 过了值域闸，
    /// 但这里是 <b>public static</b>、单测与会话页都会直接调，不能假设调用方先过了闸。</para>
    /// </remarks>
    public static DateTimeOffset StartedAtOf(LianliankanSnapshot s, DateTimeOffset now) =>
        s.StartedAtUnixMs is { } ms
            ? DateTimeOffset.FromUnixTimeMilliseconds(ms)
            : now.AddSeconds(-Math.Clamp(s.ElapsedSec, 0, MaxElapsedSec));

    /// <summary>
    /// 会话恢复。闸门三道（《36》v2.0 §3.1）：
    /// ① 结构（版本 / 长度 / 值域 / 成对）；② 期号 == <paramref name="expectedIssue"/>（当前所选期号）；
    /// ③ <b>不查"剩余盘可解"</b>。
    /// <para><b>参数名是 <c>expectedIssue</c> 不是 <c>todayIssue</c></b>（H-018）：日历页可以打开历史关卡，
    /// 那时"期望的期号"是所选那一期、而不是今天。行为一个字都没改 —— 改的只是名字，
    /// 因为旧名字会诱导后来的人在这儿加一道"必须等于今天"的检查，而那恰好会把复玩旧关打死。</para>
    /// <para>第 ③ 条不是省事：v1.0 曾要求"剩余盘必须仍可解，否则丢档"，与"死局自动重排"自相矛盾 ——
    /// 恢复的死局档本来就会被重排救活，丢弃它等于把玩家打回第 1 关。</para>
    /// </summary>
    public static LianliankanCore? TryFrom(LianliankanSnapshot? s, int expectedIssue)
    {
        if (s is null || s.V != LianliankanSnapshot.CurrentVersion) return null;
        if (s.Issue != expectedIssue) return null;
        if (s.ElapsedSec < 0 || s.ElapsedSec > MaxElapsedSec) return null;

        var cells = s.Cells;
        if (cells is null || cells.Length != CellCount) return null;

        var counts = new int[FaceCount + 1];
        var remaining = 0;
        foreach (var v in cells)
        {
            // H-023：黑块（-1）随档往返，但**不计入 counts、不计入 remaining**。
            // ⚠ 顺序必须先 continue 再判越界 —— 反过来 counts[-1] 直接 IndexOutOfRange。
            if (v == Obstacle) continue;
            if (v < 0 || v > FaceCount) return null;
            if (v == 0) continue;
            counts[v]++;
            remaining++;
        }

        // 成对闸：每种头像的剩余数必须是偶数，否则永远消不完
        for (var f = 1; f <= FaceCount; f++)
        {
            if (counts[f] % 2 != 0) return null;
        }

        // 全 0 = 已通关的盘。它满足"成对"（0 个也是偶数），但恢复出来只会立刻弹一次胜利遮罩
        // —— 与扫雷 Rejects_AlreadyWonSnapshot 同口径（胜局不写档，写了一定是坏档）。
        if (remaining == 0) return null;

        var core = new LianliankanCore(s.Issue, Rng.ForIssue(s.Issue));
        Array.Copy(cells, core._cells, CellCount);
        core.RemainingCount = remaining;
        // 旧档没有 hints 字段 ⇒ 补满；坏值（负数 / 超过上限）夹回合法区间，不让它把按钮画成负数
        core.HintsLeft = Math.Clamp(s.Hints ?? HintTotal, 0, HintTotal);
        // 同上（《61》C-118）：flash 缺席 ⇒ 补满 FlashTotal
        core.FlashLeft = Math.Clamp(s.Flash ?? FlashTotal, 0, FlashTotal);
        return core;
    }

    // ───────────────────────── 本关最快（秒，越小越好） ─────────────────────────

    /// <summary>
    /// 解析本地榜。坏值（非 JSON / 期号与当前这关不符 / <c>sec &lt; 1</c> / 超出一天 / <b>方块数不符</b>）
    /// 一律当"没有纪录"。
    /// <para><b>方向与 2048/Tetris 相反</b>（越小越好），照抄 <c>Score &gt; Best</c> 会静默地永不刷新 ——
    /// 同 <c>MinesweeperCore.TryParseBest</c>（《35》C-59 踩过）。</para>
    /// <param name="todayIssue">要取的期号 —— 今日那关，或日历里选中的历史关（<c>?issue=</c>）。
    /// <b>不是"必须等于今天"</b>：这里只做"这一条是不是这一关的"比对（《53》D-41 改口）。</param>
    /// <remarks>
    /// 方块数闸（<c>n</c>）是 H-023 加的：盘面从 48 格变成 320 格，旧纪录（没有 <c>n</c> 键）与新盘面
    /// 不可比。不闸的话症状是"本关最快 85 秒"永远打不破且不报错 —— 与 P-105 那类静默失效同型。
    /// </remarks>
    /// </summary>
    public static int? TryParseBest(string? raw, int todayIssue)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;

        LlkBestRecord? rec;
        try
        {
            rec = JsonSerializer.Deserialize<LlkBestRecord>(raw);
        }
        catch (JsonException)
        {
            return null;                      // "abc" / 半截 JSON
        }

        if (rec is null || rec.Issue != todayIssue) return null;   // 期号不符：不显示别关的成绩
        if (rec.N != LianliankanThemes.PlayableCount(todayIssue)) return null;   // 方块数不符：旧盘面的成绩
        if (rec.Sec < 1 || rec.Sec > MaxElapsedSec) return null;
        return rec.Sec;
    }

    /// <summary>
    /// 返回<b>新的纪录值</b>，不需要刷新时返回 null。<c>相等不刷新</c>（同一份档重放不该改写纪录）。
    /// </summary>
    public static int? TryUpdateBest(int? current, int sec) =>
        sec >= 1 && (current is null || sec < current) ? sec : null;

    /// <summary>本地榜的落盘载荷。序列化只在这一处，键写错也只有一个地方要改。</summary>
    public static string BestJson(int issue, int sec) =>
        JsonSerializer.Serialize(new LlkBestRecord
        {
            Issue = issue,
            Sec = sec,
            N = LianliankanThemes.PlayableCount(issue),   // 与 TryParseBest 的闸同源，别在两处各算一遍
        });

    // ───────────────────────── 确定性随机源 ─────────────────────────

    /// <summary>
    /// SplitMix64（40 行、零依赖）。<b>不用 <c>System.Random(seed)</c></b>：它的序列只有"事实稳定"，
    /// 换 .NET 大版本可能变，而那会让"同一期号的盘面"跟着变（《36》v2.0 §0 #9）。
    /// </summary>
    private sealed class Rng
    {
        private ulong _state;

        internal Rng(ulong seed) => _state = seed;

        /// <summary>用一个常量偏移把期号散开：issue 相邻（20261112 / 20261113）的盘面不该只差一点点。</summary>
        internal static Rng ForIssue(int issue) =>
            new(unchecked((ulong)(uint)issue * 0x9E3779B97F4A7C15UL) ^ 0x5DEECE66DUL);

        internal ulong NextUInt64()
        {
            unchecked
            {
                _state += 0x9E3779B97F4A7C15UL;
                var z = _state;
                z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9UL;
                z = (z ^ (z >> 27)) * 0x94D049BB133111EBUL;
                return z ^ (z >> 31);
            }
        }

        /// <summary>无偏取模（拒绝采样）：直接 <c>% max</c> 会让小值概率略高。</summary>
        internal int Next(int maxExclusive)
        {
            if (maxExclusive <= 0) throw new ArgumentOutOfRangeException(nameof(maxExclusive));

            var bound = (ulong)maxExclusive;
            var rem = (ulong.MaxValue % bound + 1) % bound;   // 2^64 mod bound
            var limit = ulong.MaxValue - rem;                 // 接受 r ≤ limit

            ulong r;
            do
            {
                r = NextUInt64();
            }
            while (r > limit);

            return (int)(r % bound);
        }
    }
}
