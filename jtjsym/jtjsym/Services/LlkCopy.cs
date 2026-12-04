using System.Globalization;

namespace jtjsym.Services;

/// <summary>
/// 连连看的界面文案（《36》v2.1 §3.5）。
/// <para><b>期号文案只在这里拼一次</b>：页面标题、首页副行都调 <see cref="IssueLabel"/>，
/// 其余文案（遮罩、飘字、<c>title</c>）一律不带期号 —— 散着写就会出现"标题写地球日、遮罩写第 N 期"
/// 这种同一屏两种说法。要改格式（比如"今日第 N 关"）只改本文件。</para>
/// </summary>
public static class LlkCopy
{
    /// <summary>期号前缀。<b>改这一行 = 改全站说法</b>（v2.1 §0 的 ⚠ 就是问这个字面量）。</summary>
    public const string IssueLabelPrefix = "地球日";

    /// <summary>「地球日20261112关」。</summary>
    public static string IssueLabel(int issue) => $"{IssueLabelPrefix}{issue}关";

    /// <summary>
    /// 恢复提示。与扫雷同款语气：先说"已恢复"，再说"怎么继续"。
    /// <para><b>D-42 起不说"计时已暂停"</b>：恢复后时间接着走（起表时刻存在快照里，切页/刷新都不丢），
    /// 旧文案「计时已暂停，点棋盘继续」在新实现下是<b>假话</b> —— 玩家会以为不点就不计时。</para>
    /// </summary>
    public const string ResumeTip = "已恢复上一局，接着计时";

    /// <summary>死局重排飘字。</summary>
    public const string ReshuffleTip = "无解自动重排";

    /// <summary>同脸但拐不过去（>2 拐）。10 字，320px 下单行。</summary>
    public const string NotConnectable = "连不上：最多拐两次弯";

    /// <summary>
    /// ④ 层：同脸但<b>完全没路</b>（无限拐也不通）。
    /// <para>独立成句、不复用 <see cref="NotConnectable"/>：那句话讲的是"拐数不够"，
    /// 而这一层根本无路可走 —— 再讲"最多两次"就不准确了（《39》§2.1 拍板 1）。7 字，320 下远小于单行上限。</para>
    /// <para>⚠ 两句都含「连不上」，所以 LL-18 必须<b>整句匹配</b>，包含匹配分不出这两层。</para>
    /// </summary>
    public const string NoRoute = "这两张连不上";

    /// <summary>状态行里的提示按钮。次数由 Core 给，页面不自己减。</summary>
    public static string HintButton(int left) => $"提示 {left}";

    /// <summary>
    /// 状态行里的「灵感闪现」按钮（《61》C-118）。<b>不写剩余次数</b>：
    /// 它只有 1 次，写成「灵感闪现 1」会让人以为是"可用的第 1 次"（复数感）；
    /// 用「· 用完」这一截把宽度补齐，按下去之后按钮不至于突然变窄、让状态行重排。
    /// </summary>
    public static string FlashButton(int left) => left > 0 ? "灵感闪现" : "灵感闪现 · 用完";

    /// <summary>
    /// 状态行里的「大图标」开关（《63》C-123）。<b>不随开关状态改文案</b> ——
    /// 它说的是"这个按钮干什么"，状态由 <c>aria-pressed</c> 与朱砂描边表达。
    /// 改成「小图标」会让人以为按下去是"缩小"，而它实际是"取消放大"（两步心智 vs 一步）。
    /// </summary>
    public const string BigButton = "大图标";

    /// <summary>「图案不同」的裸文案：角色名取不到（编号越界）时退化用它，不拼空名。</summary>
    public const string DifferentFacesBare = "图案不同";

    /// <summary>
    /// 点了两张不同的脸（D-30 的失败反馈）。
    /// <para>带角色名是刻意的：新手最常犯的错就是"以为长得像就是一对"，把两个名字并排说出来，
    /// 比只说"图案不同"有用。名字本来就已在格子的 <c>aria-label</c> 里，不构成新暴露。</para>
    /// <para>最长一条是「图案不同：英国公夫人 ≠ 魏老夫人」= 17 字，实测 320px 下仍单行（213px / 容器 272px）。
    /// <b>这条文案的长度是一等约束</b>：超过约 18 字会在 320 下折成两行，而 LL-11 打开的是干净页面、看不见提示行。</para>
    /// </summary>
    public static string DifferentFaces(int a, int b)
    {
        var na = LianliankanThemes.ById(a)?.Name;
        var nb = LianliankanThemes.ById(b)?.Name;
        return string.IsNullOrEmpty(na) || string.IsNullOrEmpty(nb)
            ? DifferentFacesBare
            : $"{DifferentFacesBare}：{na} ≠ {nb}";
    }

    /// <summary>无纪录时的占位（对齐 2048/扫雷的「—」，不是「0 秒」）。</summary>
    public const string NoRecord = "—";

    /// <summary>盘面页「最快」标签。<b>不是"本次"</b>：值是按期号存的本机历史最快（跨会话），
    /// 而「本次」会被读成"这一局打出的"（《53》D-41）。<b>与日历页的「最快」不是同一口径</b> ——
    /// 那边是服务端全员最佳，这边只在本机。</summary>
    public const string BestLabel = "本关最快";

    // ───────────────────────── 玩法遮罩（H-015，首访一次） ─────────────────────────
    // 四行文案也收在这里：遮罩与提示行讲的是同一套视觉语法（虚线 = 走不通），
    // 分头写就会出现"画的是虚线、文案说走不通的线"（《39》§2.2 末条）。

    /// <summary>遮罩标题。</summary>
    public const string RulesTitle = "怎么玩";

    /// <summary>第 1 行：目标。</summary>
    public const string RulePair = "· 点两个相同的图案";

    /// <summary>第 2 行：连通口径。</summary>
    public const string RuleTurns = "· 连线最多拐两次弯";

    /// <summary>第 3 行：③ 层的画法（虚线已成为视觉语法的一部分，文案不跟着说会和画面打架）。</summary>
    public const string RuleHintLine = "· 连不上会画出虚线，并高亮拐弯处";

    /// <summary>
    /// 第 4 行：两种辅助（H-015 / 《61》C-118）。<b>一行说两件事，绝不加第 7 行</b> ——
    /// <c>LL-15</c> 与 <c>LL-51</c> 都断 <c>.llk-rules-line</c> 的数量是 6，加行立刻红。
    /// <para>次数从 Core 派生（<see cref="LianliankanCore.HintTotal"/> / <see cref="LianliankanCore.FlashTotal"/>），
    /// 不在这里写死 "3"/"1"：改次数时按钮文案（<see cref="HintButton"/> / <see cref="FlashButton"/>）
    /// 与这句话必须同源，否则会出现"按钮写 5、规则写三次"（H-020 的 300/180 事故同型）。</para>
    /// <para>320 下这条会折成两行（约 37 字，单行容量约 20 字）：遮罩内容 229 → 247，仍远小于 wrap 的 364，
    /// 不会顶出滚动。<b>折行不影响判据</b> —— 断的是 DOM 节点数，不是视觉行数。</para>
    /// </summary>
    public static string RuleHints =>
        $"· 卡住了点「提示」（{LianliankanCore.HintTotal} 次）或「灵感闪现」（{LianliankanCore.FlashTotal} 次，替你消一对）";

    /// <summary>
    /// 第 5 行：限时（H-020）。<b>秒数从 Core 取</b>，不在这里写 300 ——
    /// 判定（<c>LianliankanCore.IsOverLimit</c>）与这句话必须同源，否则改限时会出现"判定 300、文案 180"。
    /// </summary>
    public static string RuleTime => $"· 单局限时 {LianliankanCore.TimeLimitSec} 秒";

    /// <summary>
    /// 第 6 行：生肖月主题（H-023）。<b>只说明"每月换一个图案"，不点名当月</b> ——
    /// 点名的那个说法在状态行（<see cref="ZodiacLabel"/>），两处都点名就会出现"遮罩写狗月、标题写猪月"。
    /// </summary>
    public const string RuleTheme = "· 每月换一个生肖图案";

    /// <summary>遮罩按钮。</summary>
    public const string RulesStart = "开始";

    // ───────────────────────── 超时与结算（H-020 / H-021） ─────────────────────────

    /// <summary>超时遮罩标题。</summary>
    public const string TimeoutTitle = "时间到";

    /// <summary>超时遮罩副行。同样从 Core 取秒数。</summary>
    public static string TimeoutSub => $"游戏结束 · 用满 {LianliankanCore.TimeLimitSec} 秒";

    /// <summary>
    /// 状态行尾随的剩余时间（<b>只在最后 60 秒出现</b>）。
    /// <para>不改成倒计时：状态行是"正计时"口径，全站一致（扫雷/2048 也是正计时）；
    /// 而 320 下这一行本来就快要折行，多一个常驻数字会把它顶成两行。只在"真正需要知道"的那一分钟出现。</para>
    /// </summary>
    public static string RemainTip(int remainSec) => $"剩 {remainSec} 秒";

    /// <summary>从第几秒开始显示剩余时间。<b>= 限时 − 60</b>，别单独写一个魔法数。</summary>
    public const int RemainTipFromSec = LianliankanCore.TimeLimitSec - 60;

    /// <summary>遮罩里的「再来一局」。收进来是因为胜利与超时两个遮罩都要用，散写迟早一处改了另一处没改。</summary>
    public const string PlayAgain = "再来一局";

    /// <summary>遮罩里的「返回关卡选择」。</summary>
    public const string BackToCalendar = "返回关卡选择";

    /// <summary>首次通关的结算行（H-021）。中性，不带感叹号。</summary>
    public const string FirstClear = "首次通关，已记下本关纪录";

    /// <summary>差值显示上限。桩数据下 999 → 5 会写出「快 994 秒」，读着像 bug。</summary>
    public const int MaxGapSec = 99;

    /// <summary>
    /// 通关结算行（H-021）：三分支。返回 <c>null</c> = 这一局不加行（平纪录 / 更慢）。
    /// </summary>
    /// <param name="oldBest">刷新之前的纪录。<c>null</c> = 本关第一次通关。</param>
    /// <param name="elapsedSec">本局用时。</param>
    /// <remarks>
    /// <b>必须在 <c>TryUpdateBest</c> 之前调用</b> —— 之后 <c>best</c> 已经是新值，差值恒 0。
    /// 差值夹上限（<see cref="MaxGapSec"/>）而不是原样相减：极端桩数据下那个数字看着像缺陷。
    /// </remarks>
    public static string? ClearNote(int? oldBest, int elapsedSec)
    {
        if (oldBest is null) return FirstClear;
        if (elapsedSec >= oldBest) return null;                 // 平纪录也不算"刷新"（与 TryUpdateBest 的相等不刷新同口径）
        var faster = Math.Clamp(oldBest.Value - elapsedSec, 1, MaxGapSec);
        return $"刷新本关纪录！比之前快 {faster} 秒";
    }

    // ───────────────────────── 兜底字牌（H-016 / D-33） ─────────────────────────
    // "图挂了"时格面上不再有图案，只剩这两字。**不用 Name[..2] 截断**：
    // 那会把「英国公夫人」截成「英国」—— 根本不是一个角色（而「谢画楼」截成「谢画」只是别扭）。

    /// <summary>兜底字牌的两字标（H-016）。下标 = face - 1；越界返回 "??"（保持两字宽，不塌格）。</summary>
    /// <remarks>
    /// 两条硬约束，由 U8（<c>LlkCopyTests.ShortName_UniqueAndSubstring</c>）看守，<b>不靠"记得改"</b>：
    /// ① 24 项两两不同 —— 字牌是降级态唯一的身份线索；
    /// ② 每项都是 <see cref="LianliankanThemes.Characters"/> 里 <c>Name</c> 的<b>连续子串</b> ——
    /// 只判唯一性的话，改名后旧表依然"唯一"却已经指错人。
    /// </remarks>
    private static readonly string[] ShortNames =
    {
        "魏娆", "君黛", "魏姝", "画楼", "陆濯", "霍玦", "刘狩", "润生",
        "仲恺", "韩辽", "戎王", "陆秋", "周芙", "恒娥", "虞凤", "瑛书",
        "碧桃", "阿蛮", "红线", "婉娘", "魏老", "国公", "太后", "婕妤",
    };

    /// <summary>兜底字牌文案：<paramref name="face"/> ⇒ 两字标（H-016）。越界给 <c>"??"</c>。</summary>
    public static string ShortName(int face) =>
        face >= 1 && face <= ShortNames.Length ? ShortNames[face - 1] : "??";

    /// <summary>
    /// 兜底字牌的<b>单字</b>标（H-023）：两字标的首字。
    /// <para><b>为什么降到单字</b>：16 列之后 320 屏格宽只有 15px，两字 + 4px 色条 + 四向 2px
    /// 需 40px 格宽，放不下（《57》v2.7 §6 #7）；不降就会被 <c>overflow:hidden</c> 裁掉一半。</para>
    /// <para><b>单字不唯一</b>：魏娆/魏姝/魏老夫人都是「魏」，陆濯/陆秋都是「陆」。这是刻意的取舍 ——
    /// 这一层只承担"不是纯平色块"，族色条与格子的 <c>aria-label</c>（全名）仍可区分。
    /// <see cref="ShortName"/> 那份两字标的唯一性（U8）<b>不受影响</b>，字牌图仍用两字。</para>
    /// </summary>
    public static string ShortName1(int face)
    {
        var two = ShortName(face);
        return two.Length == 0 ? two : TrimToTextElements(two, 1);
    }

    // ───────────────────── 兜底字牌的图化（D-39） ─────────────────────
    // 为什么要把它做成**图**而不是 HTML 文本：自动暗化（Android Auto Dark / 桌面 --force-dark-mode）
    // 只反转**文本与被指定的背景色**，图片像素一律不动（实测：sprite 与 SVG data-URI 在暗化下保持原色）。
    // 文本版字牌被反成深底深字就整块看不见 —— 那正是 D-39 第三轮报上来的现场。
    // 图化之后"看得见"不再依赖暗化是否退出，也不依赖任何检测链：字牌图作为 `background-image` 的**第二层**，
    // 第一层 sprite 因任何原因不画（404 / 被拦 / 解码失败 / 老内核丢弃）时它自动露出，零 JS。

    /// <summary>
    /// 兜底字牌的 SVG <c>data-URI</c>（D-39 / P2）；编号越界返回 <c>none</c>。
    /// </summary>
    /// <remarks>
    /// 四条硬约束，改动前先看：
    /// <para>① <b>整条 SVG 必须 <see cref="Uri.EscapeDataString"/> 百分号编码，不能原样塞进去。</b>
    /// 这条是本轮实测出来的硬约束（方案原文给的是"只把 <c>#</c> 编码成 <c>%23</c>"，实测不够）：
    /// 这段 CSS 由 Razor 的 <c>MarkupString</c> 插进组件的样式块，而 Blazor 写 markup 帧时是交给
    /// <b>HTML 解析器</b>的 —— SVG 里的裸 <c>&lt;svg&gt;</c> 会被当成标签解析成元素，元素在样式块里
    /// 不参与文本，于是 CSS 里只剩 <c>url("data:image/svg+xml;utf8,婉娘")</c>：标签全丢、字也不按图渲染。
    /// 整条编码之后值里只有 URL 安全字符，同时把 <c>#</c>、引号、空格一起解决掉。</para>
    /// <para>② 越界给 <c>none</c> 而不是空串：CSS 里 <c>var(--fb)</c> 缺失会让<b>整条</b> <c>background-image</c>
    /// 计算成 <c>none</c> —— 连第一层 sprite 一起没（实测）。给字面量 <c>none</c> 才能让"这格没有字牌"
    /// 与"这格有字牌"共用同一条叠层声明。</para>
    /// <para>③ 配色与 <c>.llk-face-fb</c> 的 CSS 同值（<c>#F3ECE1</c> 底 + <c>#2B2B2B</c> 字 = 12.07:1），
    /// 族色只做左侧 4px 竖条 —— 14/24 个 Accent 与白字的对比度不足 4.5，底色不能跟着族色走。</para>
    /// <para>④ 颜色写<b>裸</b> <c>#RRGGBB</c>，靠编码器转成 <c>%23</c>。别手写 <c>%23</c>：
    /// 手写过一次以后谁都分不清"这段编码过没有"，而漏编码的症状是"底色有、字没有"。</para>
    /// </remarks>
    public static string FaceTileDataUri(int face)
    {
        var t = LianliankanThemes.ById(face);
        if (t is null) return "none";

        var accent = string.IsNullOrEmpty(t.Accent) ? "#8C8F96" : t.Accent;
        var svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'>"
            + "<rect width='64' height='64' fill='#F3ECE1'/>"
            + $"<rect width='4' height='64' fill='{accent}'/>"
            + "<text x='36' y='41' font-family='sans-serif' font-size='17' text-anchor='middle' fill='#2B2B2B'>"
            + ShortName(face) + "</text></svg>";
        return $"url(\"data:image/svg+xml,{Uri.EscapeDataString(svg)}\")";
    }

    /// <summary>
    /// 24 条 <c>.llk-face-N { --fb: … }</c> 的 CSS 片段（D-39 / P2），渲进组件的样式块。
    /// </summary>
    /// <remarks>
    /// <para><b>为什么由 C# 生成、不写死在 <c>site.css</c></b>：写死等于把 24 个人名复制出第二份真源，
    /// 而 <see cref="ShortName"/> 那份已有 U8 看守（唯一 + 是角色名的连续子串）。</para>
    /// <para><b>为什么 memo 住</b>：这个片段会被渲进每帧的样式块，而连连看页面<b>每秒</b>都有一次计时
    /// 重渲染 —— 不缓存就是每秒重拼 24 条 data-URI。</para>
    /// <para>体积：单条约 <b>480 B</b>、24 条约 <b>11.5 KB</b>（未 gzip），仍比 24 张 PNG（≈100 KB）省一个量级。</para>
    /// </remarks>
    public static string FaceFallbackCss() => FallbackCss.Value;

    private static readonly Lazy<string> FallbackCss = new(BuildFallbackCss);

    private static string BuildFallbackCss() =>
        string.Join('\n', Enumerable.Range(1, LianliankanThemes.Characters.Length)
            .Where(f => LianliankanThemes.ById(f) is not null)   // id 不连续时跳过，不抛
            .Select(f => $".llk-face-{f}{{--fb:{FaceTileDataUri(f)}}}"));

    /// <summary>
    /// 首页副行：有纪录。
    /// <para>H-018 起带「（本机）」：服务端榜是另一份数据，首页这一行读的仍是 <c>localStorage</c>。
    /// 不标就会被读成"服务器上记着我的最快成绩"，而首页恰恰<b>不读</b>服务端（零 IO）。</para>
    /// </summary>
    public static string HomeWithBest(int issue, int sec) => $"{IssueLabel(issue)} · 你的最快 {sec} 秒（本机）";

    /// <summary>首页副行：无纪录（同样标「本机」，理由见上）。</summary>
    public static string HomeNoBest(int issue) => $"{IssueLabel(issue)} · 本机还没有纪录";

    // ───────────────────── 服务端榜单与关卡日历（H-018） ─────────────────────
    // 三条口径在这里落成字面量，别在页面里再拼一遍（《36》v2.1 §3.5 的"同一屏两种说法"就是散写来的）。

    /// <summary>未留名的昵称。<b>与"无人通关"是两件事</b>：这里是「通关了但没留名」。</summary>
    public const string GuestName = "神秘嘉宾";

    /// <summary>格内只放 2 字（`神秘嘉宾` 4 字在 320 下顶满格宽，且会被读成"有个叫神秘嘉宾的人"）。</summary>
    public const string GuestShort = "嘉宾";

    /// <summary>格内名字最多显示几个字（文本元素）。实测 320 下 3 字 27px &lt; 可用宽。</summary>
    public const int CalNameChars = 3;

    /// <summary>无人通关的第 3 行说明（详情条与 <c>aria-label</c> 共用）。</summary>
    public const string CalendarNoRecord = "无人通关";

    /// <summary>详情条的默认文案（没点任何格子时）。</summary>
    public const string CalendarHint = "点格子进关";

    /// <summary>提交成功后的副行文案。</summary>
    public const string LeaderboardSaved = "已记入榜单";

    /// <summary>
    /// 提交失败的文案（D-40 / C-98）。**"纪录只保存在本机"这半句是准确的**：
    /// 本地 <c>jtjsym.llk.best</c> 确实已经写进去了，只有服务端榜没写 —— 说"提交失败"就够，别说"成绩丢失"。
    /// </summary>
    public const string SubmitFailedLocal = "提交失败：纪录只保存在本机";

    /// <summary>没改写纪录（<c>SubmitAsync</c> 返回 <c>null</c>）时的灰字提示。<b>按钮仍在</b>，可换名字重试。</summary>
    public const string NotFaster = "没能改写纪录（要更快才行）";

    /// <summary>日历页徽标的通称；细分见 <see cref="BoardUnavailableFor"/>。</summary>
    public const string BoardUnavailable = "榜单暂时不可用";

    /// <summary>
    /// 徽标文案按自检分类细分。<b>与 <c>LianliankanLeaderboard.Classify</c> 的四个 Kind 一一对应</b>，
    /// 改一处就要改另一处（U14-2 守分类，这里只负责把分类变中文）。
    /// </summary>
    public static string BoardUnavailableFor(string kind) => kind switch
    {
        "permission" => $"{BoardUnavailable}（权限）",
        "path" => $"{BoardUnavailable}（路径）",
        "io" => $"{BoardUnavailable}（IO）",
        _ => BoardUnavailable,
    };

    /// <summary>名字输入框的占位符（＝没填就是 <see cref="GuestName"/>）。</summary>
    public const string NamePlaceholder = GuestName;

    /// <summary>名字输入框的按钮。</summary>
    public const string NameButton = "留下名字";

    /// <summary>星期行，<b>周一起始</b>（与 <see cref="CalendarCells"/> 的空白格算法必须同口径）。</summary>
    public static IReadOnlyList<string> WeekNames { get; } = new[] { "一", "二", "三", "四", "五", "六", "日" };

    /// <summary>「2026年11月」。</summary>
    public static string MonthTitle(int year, int month) => $"{year}年{month}月";

    // ───────────────────── 生肖月主题文案（H-023 / C-106） ─────────────────────

    /// <summary>生肖名（下标 0..11 = 鼠..猪）。<b>顺序必须与 <see cref="LianliankanThemes.ZodiacArt"/> 对齐</b>（U16-5 守）。</summary>
    private static readonly string[] ZodiacNames =
        { "鼠", "牛", "虎", "兔", "龙", "蛇", "马", "羊", "猴", "鸡", "狗", "猪" };

    /// <summary>「十一月」—— 写给"月名"用的中文数字，不复用数字月份（日历标题另有 <see cref="MonthTitle"/> 的阿拉伯数字口径）。</summary>
    public static string MonthCn(int month) => month switch
    {
        1 => "一月", 2 => "二月", 3 => "三月", 4 => "四月", 5 => "五月", 6 => "六月",
        7 => "七月", 8 => "八月", 9 => "九月", 10 => "十月", 11 => "十一月", 12 => "十二月",
        _ => string.Empty,
    };

    /// <summary>
    /// 「狗月 · 十一月」—— 盘面状态行与日历月份副标题共用。
    /// <para>文案是"可辨认性"的兜底手段（《57》§4.2 第 3 条）：8×6 点阵认不出是哪个生肖，
    /// 玩家看字就知道。</para>
    /// </summary>
    public static string ZodiacLabel(int issue)
    {
        var name = ZodiacNames[LianliankanThemes.ZodiacIndex(issue)];
        var month = MonthCn(issue / 100 % 100);
        return month.Length == 0 ? $"{name}月" : $"{name}月 · {month}";
    }

    /// <summary>
    /// 按 <b>UTF-16 文本元素</b>截断（emoji 不劈半）。<c>s[..n]</c> 会把代理对切成半个字符。
    /// <para>日历年月（<see cref="CalName"/>）与昵称归一（<c>LianliankanLeaderboard.NormalizeName</c>）
    /// 共用这一处 —— 两处各写一份截断，迟早一处按 char 一处按文本元素。</para>
    /// </summary>
    public static string TrimToTextElements(string? s, int max)
    {
        if (string.IsNullOrEmpty(s) || max <= 0) return string.Empty;
        if (s.Length <= max) return s;                   // 快路径：ASCII 下 char 数 ≥ 文本元素数

        var si = new StringInfo(s);
        return si.LengthInTextElements <= max ? s : si.SubstringByTextElements(0, max);
    }

    /// <summary>格内第 2 行：<c>—</c> / <c>87秒</c>。<b>`秒` 不带空格</b>（9px 下 24.84px，再加空格就挤）。</summary>
    public static string CalSec(int? sec) => sec is null ? NoRecord : $"{sec}秒";

    /// <summary>格内第 3 行：<c>""</c>（无人通关）/ <c>嘉宾</c>（未留名）/ 名字前 3 字。</summary>
    public static string CalName(string? name)
    {
        if (string.IsNullOrWhiteSpace(name)) return string.Empty;
        var n = name.Trim();
        return n == GuestName ? GuestShort : TrimToTextElements(n, CalNameChars);
    }

    /// <summary>「11月3日」。期号是 <c>yyyyMMdd</c> 的整数，月日直接取位。</summary>
    public static string IssueMonthDay(int issue) => $"{issue / 100 % 100}月{issue % 100}日";

    /// <summary>详情条：<c>11月3日 · 87秒 · 阿P</c> / <c>11月3日 无人通关</c>。</summary>
    public static string CalendarDetail(int issue, int? sec, string? name) =>
        sec is null
            ? $"{IssueMonthDay(issue)} {CalendarNoRecord}"
            : $"{IssueMonthDay(issue)} · {sec}秒 · {FullName(name)}";

    /// <summary>
    /// 格子的 <c>aria-label</c>：<c>11月3日 87秒 阿P</c> —— <b>全名在这里</b>（格内只放 3 字）。
    /// <para>用空格不用 <c>·</c>：读屏会把 <c>·</c> 念成"点"或不念，空格是最稳的分隔。</para>
    /// </summary>
    public static string CalendarAria(int issue, int? sec, string? name) =>
        sec is null
            ? $"{IssueMonthDay(issue)} {CalendarNoRecord}"
            : $"{IssueMonthDay(issue)} {sec}秒 {FullName(name)}";

    /// <summary>全名（空 ⇒ <see cref="GuestName"/>）。详情条与 <c>aria-label</c> 共用。</summary>
    public static string FullName(string? name) =>
        string.IsNullOrWhiteSpace(name) ? GuestName : name.Trim();
}
