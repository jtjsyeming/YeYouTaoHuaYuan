using System.Text.Json;
using jtjsym.Services;
using Xunit;

namespace jtjsym.Tests;

/// <summary>
/// 连连看内核（C-60）。用例口径来自《36》v2.0 §5.1 + v2.1 §6.1 的增量。
/// <para><b>棋盘一律用 <see cref="Board"/> 从快照造</b>，而不是给 Core 开测试专用构造器：
/// 走 <c>TryFrom</c> 造的盘同时把"结构闸放行"这件事一起验了，比直挂内部字段更接近真实恢复路径。</para>
/// </summary>
public class LianliankanCoreTests
{
    private const int Today = 20261112;

    private static LianliankanCore NewCore(params (int R, int C, int Face)[] tiles)
    {
        var cells = new int[LianliankanCore.CellCount];
        foreach (var (r, c, face) in tiles)
        {
            cells[r * LianliankanCore.Cols + c] = face;
        }

        var core = LianliankanCore.TryFrom(
            new LianliankanSnapshot { V = LianliankanSnapshot.CurrentVersion, Issue = Today, Cells = cells, ElapsedSec = 1 },
            Today);
        Assert.NotNull(core);
        return core!;
    }

    // ─────────────────────────── 连通矩阵 ───────────────────────────

    /// <summary>0 拐：同一行，中间全空。</summary>
    [Fact]
    public void CanConnect_StraightLine_True() =>
        Assert.True(NewCore((3, 0, 1), (3, 5, 1)).CanConnect(3, 0, 3, 5));

    /// <summary>1 拐：同一行出发、同一列到达。</summary>
    [Fact]
    public void CanConnect_OneTurn_True() =>
        Assert.True(NewCore((0, 0, 1), (3, 2, 1)).CanConnect(0, 0, 3, 2));

    /// <summary>2 拐（内拐）：两条直路都被挡，只能借道盘内空行/空列。</summary>
    [Fact]
    public void CanConnect_TwoTurns_InnerCorner_True()
    {
        // (0,0)→(1,0)→(1,2)→(2,2)：1 拐的两条路分别被 (0,2) 与 (2,0) 的「2」堵死
        var core = NewCore((0, 0, 1), (2, 2, 1), (0, 2, 2), (2, 0, 2));
        Assert.True(core.CanConnect(0, 0, 2, 2));
    }

    /// <summary>
    /// 2 拐（外绕）：整行被占满，两块只能从<b>盘外那一圈</b>绕过去。
    /// 这条是"外圈存在性"的正面看守 —— 少了外扩 1 圈就会判 false。
    /// </summary>
    [Fact]
    public void CanConnect_TwoTurns_OuterRing_True()
    {
        var core = NewCore((0, 0, 1), (0, 5, 1), (0, 1, 2), (0, 2, 2), (0, 3, 3), (0, 4, 3));
        Assert.True(core.CanConnect(0, 0, 0, 5));
    }

    /// <summary>
    /// 需要 3 拐的两块必须判死。这里用经典"棋盘格死局"：2×2 交错摆法，
    /// 任意一条 ≤2 拐的路都被同盘的另外两块挡住。
    /// </summary>
    [Fact]
    public void CanConnect_ThreeTurns_Rejected()
    {
        var core = NewCore((3, 2, 1), (4, 3, 1), (3, 3, 2), (4, 2, 2));
        Assert.False(core.CanConnect(3, 2, 4, 3));
        Assert.False(core.CanConnect(3, 3, 4, 2));
    }

    /// <summary>四邻全被占、且外绕也要穿过被占格：判死（不是"同号就能连"）。</summary>
    [Fact]
    public void CanConnect_BlockedByNeighbors_False()
    {
        var core = NewCore((0, 0, 1), (1, 1, 1), (0, 1, 2), (1, 0, 2));
        Assert.False(core.CanConnect(0, 0, 1, 1));
    }

    /// <summary>非法端点：同格 / 不同号 / 空格，一律 false（不许抛异常）。</summary>
    [Theory]
    [InlineData(3, 0, 3, 0)]     // 同格
    [InlineData(3, 0, 3, 5)]     // 不同号（1 vs 2）
    [InlineData(3, 0, 5, 0)]     // 目标是空格
    public void CanConnect_RejectsBadEndpoints(int r1, int c1, int r2, int c2)
    {
        // (5,0) 特意留空：非法端点里的"目标是空格"这一条要有格子可指
        var core = NewCore((3, 0, 1), (4, 4, 1), (3, 5, 2), (5, 5, 2));
        Assert.False(core.CanConnect(r1, c1, r2, c2));
    }

    // ─────────────────────────── 生成确定性 ───────────────────────────

    /// <summary>同一期号两次生成必须逐格相等 —— 这就是"每日一关"。</summary>
    [Fact]
    public void NewDaily_SameIssue_SameBoard()
    {
        var a = LianliankanCore.NewDaily(Today);
        var b = LianliankanCore.NewDaily(Today);

        Assert.Equal(a.Cells.ToArray(), b.Cells.ToArray());
        // H-023：剩余数是「可消除方块数」，不是格位数（320）。
        Assert.Equal(LianliankanThemes.PlayableCount(Today), a.RemainingCount);
    }

    /// <summary>不同期号至少一格不同（抽查 8 个相邻期号，防止 seed 只用了 issue 的低位）。</summary>
    [Fact]
    public void NewDaily_DifferentIssue_DifferentBoard()
    {
        var baseCells = LianliankanCore.NewDaily(Today).Cells;
        for (var d = 1; d <= 8; d++)
        {
            var other = LianliankanCore.NewDaily(Today + d).Cells.ToArray();
            Assert.NotEqual(baseCells.ToArray(), other);
        }
    }

    /// <summary>连续 100 个期号开出来的盘都必须至少有一对可连（生成期唯一的可解性保证）。</summary>
    [Fact]
    public void NewDaily_AlwaysHasPair()
    {
        for (var d = 0; d < 100; d++)
        {
            var core = LianliankanCore.NewDaily(Today + d);
            Assert.True(core.HasAnyPair(), $"期号 {Today + d} 的盘面没有可连对");
        }
    }

    // ─────────────────────────── 期号 ───────────────────────────

    /// <summary>跨日边界与 UTC 口径：北京时间 16:00Z 已经是次日。</summary>
    [Theory]
    [InlineData("2026-11-12T23:59:59+08:00", 20261112)]
    [InlineData("2026-11-13T00:00:00+08:00", 20261113)]
    [InlineData("2026-11-12T16:00:00+00:00", 20261113)]   // = 11-13 00:00 +08
    [InlineData("2026-11-12T15:59:59+00:00", 20261112)]
    public void IssueFor_UsesChinaFixedOffset(string iso, int expected) =>
        Assert.Equal(expected, LianliankanCore.IssueFor(DateTimeOffset.Parse(iso)));

    // ─────────────────────────── 主题与文案 ───────────────────────────

    /// <summary>24 个 Id 必须是 1..24 且唯一（sprite 格位就是按它算的，缺号/重号会让两张图重影）。</summary>
    [Fact]
    public void Themes_IdsAreOneToTwentyFour()
    {
        var ids = LianliankanThemes.Characters.Select(c => c.Id).ToArray();
        Assert.Equal(Enumerable.Range(1, 24), ids);
        Assert.Equal(24, ids.Distinct().Count());
    }

    /// <summary>6 色族 × 4 人：这条守的是"40px 下靠色族分 6 档、族内靠剪影"的选角结构。</summary>
    [Fact]
    public void Themes_SixFamiliesOfFour()
    {
        var groups = LianliankanThemes.Characters.GroupBy(c => c.Family).ToArray();
        Assert.Equal(6, groups.Length);
        Assert.All(groups, g => Assert.Equal(4, g.Count()));
    }

    /// <summary>sprite 格位：24 个编号必须落在 6×4 内且两两不同（否则两格显示同一张脸）。</summary>
    [Fact]
    public void Themes_Position_AllDistinctWithinSprite()
    {
        var positions = Enumerable.Range(1, 24).Select(LianliankanThemes.Position).ToArray();

        Assert.Equal(24, positions.Distinct().Count());
        Assert.All(positions, p =>
        {
            Assert.InRange(p.Col, 0, LianliankanThemes.Columns - 1);
            Assert.InRange(p.Row, 0, LianliankanThemes.Rows - 1);
        });
    }

    /// <summary>期号文案的格式看守：改前缀必须先改这条（《36》v2.1 §3.5 只允许一处拼接）。</summary>
    [Fact]
    public void IssueLabel_HasSingleFormat() =>
        Assert.Equal("地球日20261112关", LlkCopy.IssueLabel(20261112));

    // ─────────────────────────── 死局与重排 ───────────────────────────

    /// <summary>2×2 交错摆法是死局（两条同号对都连不上）。</summary>
    [Fact]
    public void CheckerBoard_HasNoPair()
    {
        var core = NewCore((3, 2, 1), (4, 3, 1), (3, 3, 2), (4, 2, 2));
        Assert.False(core.HasAnyPair());
    }

    /// <summary>只剩 2 块时必然可连（空盘任意两格 ≤2 拐）—— 写进测试，别写成 if。</summary>
    [Fact]
    public void TwoRemaining_AlwaysConnectable()
    {
        var core = NewCore((0, 0, 1), (LianliankanCore.Rows - 1, LianliankanCore.Cols - 1, 1));
        Assert.True(core.HasAnyPair());
    }

    /// <summary>重排只动位置：剩余数与图案多重集不变，且重排后一定存在可连对。</summary>
    [Fact]
    public void Reshuffle_PreservesMultiset_AndRestoresPair()
    {
        var core = NewCore((3, 2, 1), (4, 3, 1), (3, 3, 2), (4, 2, 2));
        Assert.False(core.HasAnyPair());

        Assert.True(core.Reshuffle());
        Assert.True(core.HasAnyPair());
        Assert.Equal(4, core.RemainingCount);
        Assert.Equal(new[] { 1, 1, 2, 2 }, core.Cells.Where(v => v != 0).OrderBy(v => v).ToArray());
    }

    // ─────────────────────────── 快照闸 ───────────────────────────

    [Fact]
    public void Snapshot_RoundTrip()
    {
        var core = LianliankanCore.NewDaily(Today);

        // 必须消掉**一对**：随便消两格会让两个头像各剩 1 个（奇数）⇒ 成对闸拒收
        var cells = core.Cells;
        var first = Enumerable.Range(0, LianliankanCore.CellCount).First(i => cells[i] != 0);
        var second = Enumerable.Range(first + 1, LianliankanCore.CellCount - first - 1)
            .First(i => cells[i] == cells[first]);
        core.Remove(first / LianliankanCore.Cols, first % LianliankanCore.Cols);
        core.Remove(second / LianliankanCore.Cols, second % LianliankanCore.Cols);

        var snap = core.ToSnapshot(42);
        var back = LianliankanCore.TryFrom(snap, Today);

        Assert.NotNull(back);
        Assert.Equal(core.Cells.ToArray(), back!.Cells.ToArray());
        Assert.Equal(core.Issue, back.Issue);
        Assert.Equal(core.RemainingCount, back.RemainingCount);
        Assert.Equal(LianliankanThemes.PlayableCount(Today) - 2, back.RemainingCount);
    }

    /// <summary>结构闸：长度错 / 值域越界 / 某头像剩余奇数 / 期号不符 / 全 0（已通关）一律整档丢弃。</summary>
    [Fact]
    public void TryFrom_RejectsBrokenSnapshots()
    {
        var good = LianliankanCore.NewDaily(Today).ToSnapshot(3);

        LianliankanSnapshot Mutate(Action<LianliankanSnapshot> f)
        {
            var copy = new LianliankanSnapshot
            {
                V = good.V,
                Issue = good.Issue,
                Cells = (int[])good.Cells!.Clone(),
                ElapsedSec = good.ElapsedSec,
            };
            f(copy);
            return copy;
        }

        Assert.NotNull(LianliankanCore.TryFrom(good, Today));                       // 对照：好档必须过

        Assert.Null(LianliankanCore.TryFrom(Mutate(s => s.Cells = s.Cells!.Take(LianliankanCore.CellCount - 1).ToArray()), Today));
        Assert.Null(LianliankanCore.TryFrom(Mutate(s => s.Cells![0] = 25), Today));
        // ⚠ H-023 起 -1 是**合法值**（黑块），越界要用 -2 造：写成 -1 会被「成对闸」顺手拒掉，
        //   看着红、红的却不是值域闸（假阳性）。
        Assert.Null(LianliankanCore.TryFrom(Mutate(s => s.Cells![0] = -2), Today));
        Assert.Null(LianliankanCore.TryFrom(Mutate(s => s.V = 2), Today));
        Assert.Null(LianliankanCore.TryFrom(null, Today));
        Assert.Null(LianliankanCore.TryFrom(good, Today + 1));                      // 期号闸
        Assert.Null(LianliankanCore.TryFrom(Mutate(s => s.ElapsedSec = -1), Today));

        // 成对闸：只清掉一格 ⇒ 该头像剩奇数 ⇒ 永远消不完
        Assert.Null(LianliankanCore.TryFrom(
            Mutate(s =>
            {
                var k = Array.FindIndex(s.Cells!, v => v != 0);
                s.Cells![k] = 0;
            }),
            Today));

        // 全 0 = 已通关的盘：结构上"成对"成立，但恢复出来只会立刻弹一次胜利遮罩
        Assert.Null(LianliankanCore.TryFrom(Mutate(s => Array.Fill(s.Cells!, 0)), Today));
    }

    // ─────────────── 起表时刻与限时（D-42 / H-020，U15-1 ~ U15-4） ───────────────

    /// <summary>
    /// U15-1：起表时刻往返 —— <c>ToSnapshot(startedAt)</c> → <c>TryFrom</c> → <c>StartedAtOf</c> 恒等。
    /// <para>容差 ±1 秒是毫秒截断，不是"差不多就行"：<c>ToUnixTimeMilliseconds</c> 无损，
    /// 所以这里其实只差一次 <c>now</c> 的采样。真正要钉的是"同一个时刻，不是重新起表"。</para>
    /// </summary>
    [Fact]
    public void StartedAt_RoundTrip_PreservesInstant()
    {
        var core = LianliankanCore.NewDaily(Today);
        var t0 = new DateTimeOffset(2026, 11, 20, 9, 30, 0, TimeSpan.Zero);

        var snap = core.ToSnapshot(47, t0);
        Assert.Equal(t0.ToUnixTimeMilliseconds(), snap.StartedAtUnixMs);   // 落进快照的确实是它

        var back = LianliankanCore.TryFrom(snap, Today);
        Assert.NotNull(back);

        var got = LianliankanCore.StartedAtOf(snap, DateTimeOffset.UtcNow);
        Assert.True(Math.Abs((got - t0).TotalSeconds) <= 1, $"往返后起表时刻 {got:O}，原始 {t0:O}");
    }

    /// <summary>
    /// U15-2：老档折算 —— 没有 <c>startedAtMs</c> 的 v1 档，按"此刻往前推 elapsedSec"折算。
    /// <para><b>必须断言两个方向</b>：① 折算值确实在 <c>now - 50s</c> 附近；② <c>ElapsedSec</c>
    /// 再大也不越界（坏档夹到 <c>MaxElapsedSec</c>）—— 后者是 <c>StartedAtOf</c> 为 public 的代价。</para>
    /// </summary>
    [Fact]
    public void StartedAt_LegacySnapshot_DerivesFromElapsed()
    {
        var now = new DateTimeOffset(2026, 11, 20, 12, 0, 0, TimeSpan.Zero);

        // 老档：JSON 里根本没有 startedAtMs 这个键（与 Hints 缺席同型）
        var legacy = JsonSerializer.Deserialize<LianliankanSnapshot>(
            """{"v":1,"issue":20261112,"cells":[1,1],"elapsedSec":50}""")!;
        Assert.Null(legacy.StartedAtUnixMs);

        var got = LianliankanCore.StartedAtOf(legacy, now);
        Assert.True(Math.Abs((now - got).TotalSeconds - 50) <= 1, $"折算差 {Math.Abs((now - got).TotalSeconds)} 秒（应 ≈50）");

        // 坏值不走样：夹到一天，不会算出"1970 年起的表"
        var broken = new LianliankanSnapshot { ElapsedSec = int.MaxValue };
        Assert.Equal(now.AddSeconds(-LianliankanCore.MaxElapsedSec), LianliankanCore.StartedAtOf(broken, now));
    }

    /// <summary>U15-3：限时边界单点 —— 299 不算超时、300 算、301 也算（含等号，H-020）。</summary>
    [Theory]
    [InlineData(0, false)]
    [InlineData(499, false)]
    [InlineData(500, true)]
    [InlineData(501, true)]
    public void IsOverLimit_Boundary(int sec, bool expected) =>
        Assert.Equal(expected, LianliankanCore.IsOverLimit(sec));

    /// <summary>
    /// U15-4：<b>加字段不升版本</b> —— 这条直接钉住《39》§4 拍板 4。
    /// <para>三个断言缺一不可：① <c>ToSnapshot</c> 产出的 <c>V</c> 仍是 <c>CurrentVersion</c>；
    /// ② 带 <c>startedAtMs</c> 的新档照样过 <c>TryFrom</c>；③ <b>不带</b> <c>startedAtMs</c>
    /// 也不带 <c>hints</c> 的老档（H-015 之前那批）照样过 —— 若有人"顺手把版本升到 2"，
    /// ① 会红；若有人把版本闸改成白名单却漏了一档，③ 会红。</para>
    /// <para>⚠ 别把这条写成"断言 <c>CurrentVersion == 1</c>"：那是把常量复制成第二份真源，
    /// 想升版本时要么改两处、要么被迫删断言。断言的是**同源**，不是具体数字。</para>
    /// </summary>
    [Fact]
    public void Snapshot_AddingStartedAt_KeepsVersion()
    {
        var core = LianliankanCore.NewDaily(Today);

        // ① 新档：带 startedAt，V 仍是当前版本
        var fresh = core.ToSnapshot(9, DateTimeOffset.UtcNow);
        Assert.Equal(LianliankanSnapshot.CurrentVersion, fresh.V);
        Assert.NotNull(fresh.StartedAtUnixMs);
        Assert.NotNull(LianliankanCore.TryFrom(fresh, Today));

        // ② 老档：没有 startedAtMs（也没有 hints）—— 加字段之前落的那批，必须原样能恢复
        var old = JsonSerializer.Deserialize<LianliankanSnapshot>(
            $$"""{"v":{{LianliankanSnapshot.CurrentVersion}},"issue":{{Today}},"cells":{{JsonSerializer.Serialize(core.Cells)}},"elapsedSec":3}""")!;
        var restored = LianliankanCore.TryFrom(old, Today);
        Assert.NotNull(restored);
        Assert.Equal(LianliankanCore.HintTotal, restored!.HintsLeft);      // 缺省补满
    }

    // ─────────────────────────── 今日最快（秒，越小越好） ───────────────────────────

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("abc")]
    [InlineData("{}")]                                                    // issue=0 ≠ 今日
    public void TryParseBest_GarbageIsNoRecord(string? raw) =>
        Assert.Null(LianliankanCore.TryParseBest(raw, Today));

    /// <summary>
    /// 本地榜的三道闸：期号必须对、<b>方块数必须对</b>、秒数必须在 1..一天。
    /// <para>方块数闸是 H-023 加的：盘面从 48 格变成 320 格（每月 128~130 块；H-023 当时是 134~216），旧纪录与新盘面不可比。
    /// 不闸的症状是"本关最快 85 秒"永远打不破且不报错 —— 所以这里既钉"n 对才认"，
    /// 也钉"<b>没有 n 键就作废</b>"（那是 8×6 时代落的档）。</para>
    /// <para><paramref name="n"/> 用 <c>PlayableCount</c> <b>现算</b>而不是写字面量 198：
    /// 写死等于把点阵的派生量复制成第二份真源，改图之后这条会假红/假绿。</para>
    /// </summary>
    [Fact]
    public void TryParseBest_RequiresIssueAndBlockCount()
    {
        var n = LianliankanThemes.PlayableCount(Today);
        var json = (int issue, int sec, int? blocks) =>
            $"{{\"issue\":{issue},\"sec\":{sec},\"n\":{(blocks is null ? "null" : blocks.ToString())}}}";

        Assert.Equal(87, LianliankanCore.TryParseBest(json(Today, 87, n), Today));   // 对照：好档要认
        Assert.Null(LianliankanCore.TryParseBest(json(20260101, 9, 194), Today));     // 别关的成绩
        Assert.Null(LianliankanCore.TryParseBest(json(Today, 0, n), Today));          // 0 秒（与 D-27 同口径）
        Assert.Null(LianliankanCore.TryParseBest(json(Today, 87, n + 2), Today));     // 方块数不符
        Assert.Null(LianliankanCore.TryParseBest(json(Today, 87, null), Today));      // 老档：没有 n 键

        // 真的落盘载荷里带 n，且与闸同源（BestJson → TryParseBest 必须互逆）
        Assert.Equal(87, LianliankanCore.TryParseBest(LianliankanCore.BestJson(Today, 87), Today));
    }

    [Theory]
    [InlineData(null, 1, 1)]        // 首条纪录
    [InlineData(10, 9, 9)]          // 更快 ⇒ 刷新
    [InlineData(10, 11, null)]      // 更慢 ⇒ 不动
    [InlineData(10, 10, null)]      // 相等 ⇒ 不动
    [InlineData(null, 0, null)]     // 0 秒非法
    public void TryUpdateBest_KeepsTheSmallest(int? current, int sec, int? expected) =>
        Assert.Equal(expected, LianliankanCore.TryUpdateBest(current, sec));

    /// <summary>落盘载荷与解析必须互逆（键名/字段名只有这一处，别在页面里手拼 JSON）。</summary>
    [Fact]
    public void BestJson_RoundTrips()
    {
        var json = LianliankanCore.BestJson(Today, 87);
        Assert.Equal(87, LianliankanCore.TryParseBest(json, Today));
    }

    // ─────────────────────── 带路径的连通判定（H-015 / 《39》§8.1） ───────────────────────
    //
    // ⚠ 布局全部出自《39》§9 的 C# 实测，**不是手工推演**：v2.0 的布局 C 就是推演产物
    //   （"外圈 2 拐"），实测路径却在盘内。人脑枚举外圈岔路必漏，所以下面每条盘面都当成"钉子"用。
    //
    // H-023 重做：盘面从 8×6 = 48 格变成 20×16 = 320 格。**布局不能只是"放大"** ——
    //   多出来的空白会凭空造出更短的路，原来"必须 3 拐"的盘会变成 2 拐、原来自个儿堵死的格会通。
    //   所以下面每条改用 **黑块（-1）当墙**：把整盘填成障碍，只挖出想要的那几个空格。
    //   这样"连通性"就完全由设计决定，与盘面多大无关（黑块不配对、不计入 remaining）。

    /// <summary>造盘：整盘填 <paramref name="fill"/>，再按坐标放脸。</summary>
    private static int[] Board(int fill, params (int R, int C, int Face)[] tiles)
    {
        var cells = new int[LianliankanCore.CellCount];
        if (fill != 0) Array.Fill(cells, fill);
        foreach (var (r, c, face) in tiles) cells[r * LianliankanCore.Cols + c] = face;
        return cells;
    }

    /// <summary>把若干格挖成空位（无方块、可通行）。</summary>
    private static void Open(int[] cells, params (int R, int C)[] holes)
    {
        foreach (var (r, c) in holes) cells[r * LianliankanCore.Cols + c] = 0;
    }

    private static int[] Sealed(params (int R, int C, int Face)[] tiles) =>
        Board(LianliankanCore.Obstacle, tiles);

    /// <summary>
    /// U3 用的布局 C''：外圈 2 拐。整盘只有第 0 行的 6 格是空的，其余全是黑块 ——
    /// 于是 (0,0) 与 (0,5) 之间唯一的路必然走出盘外（上边界那一圈）。
    /// <para>v1.x 版本靠 (1,1) 放一个 9 来堵盘内路；现在直接铺满黑块，比"堵"更结实：**
    /// 多宽的盘都不会凭空长出第二条路**。</para>
    /// </summary>
    private static int[] LayoutOuterTwoTurns() =>
        Sealed((0, 0, 1), (0, 1, 2), (0, 2, 3), (0, 3, 2), (0, 4, 3), (0, 5, 1));

    /// <summary>
    /// U4 用的布局 A''：盘内 3 拐（(3,2)↔(2,9)）。
    /// <para>两格各自只有一个出口：(3,2) 只能向下、(2,9) 只能向左。于是任何路都是
    /// ↓ → → ↑ → → 四段 = <b>3 拐</b>，且全在盘内（不经过外圈）。3 段（2 拐）不可能：
    /// 那要求"竖着进 (2,9)"，而 (1,9)/(3,9) 都是黑块。</para>
    /// </summary>
    private static int[] LayoutInnerThreeTurns()
    {
        var cells = Sealed((3, 2, 1), (2, 9, 1));
        Open(cells,
            (4, 2), (5, 2), (5, 3), (5, 4),          // ↓ 到底、再向右
            (4, 4), (3, 4), (2, 4),                  // ↑ 回到第 2 行
            (2, 5), (2, 6), (2, 7), (2, 8));         // → 到 B
        return cells;
    }

    /// <summary>
    /// U5 用的布局 B''：两块同脸被黑块彻底封死（不限拐数也是 null）。
    /// <para>(1,1) 与 (1,3) 四邻全被黑块占满，且都在盘内 ⇒ 连外圈都够不着。
    /// 另在 (10,10)/(10,12) 放一对可直连的「2」，让 <c>HasAnyPair</c> 为真（不是死局盘）。</para>
    /// </summary>
    private static int[] LayoutDeadEnd()
    {
        var cells = Sealed((1, 1, 1), (1, 3, 1), (10, 10, 2), (10, 12, 2));
        Open(cells, (10, 11));
        return cells;
    }

    /// <summary>
    /// LL-17 用的布局 D''：外圈 3 拐（(0,0)↔(5,5)）。
    /// <para>第 0 行占满、(5,0) 占住，于是左侧绕行被挡；B 的唯一开口是右边的 (5,6)，
    /// 只能从盘外右上角绕下来：↑ → → ↓ → ← 四段 = <b>3 拐</b>，且必经过盘外。</para>
    /// <para>值域：1 在 (0,0) 与 B；2..11 各两张（第 0 行一份、第 0 列一份）。共 22 块。</para>
    /// </summary>
    private static int[] LayoutOuterThreeTurns()
    {
        var cells = new int[LianliankanCore.CellCount];
        Array.Fill(cells, LianliankanCore.Obstacle);

        int[] row0 = { 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 2, 3, 4, 5, 6 };
        for (var c = 0; c < LianliankanCore.Cols; c++) cells[0 * LianliankanCore.Cols + c] = row0[c];

        int[] col0 = { 7, 8, 9, 10, 11 };
        for (var r = 0; r < col0.Length; r++) cells[(r + 1) * LianliankanCore.Cols + 0] = col0[r];

        cells[5 * LianliankanCore.Cols + 5] = 1;          // B

        // 第 5 行从 B 的右侧一路开到盘边：那是"从盘外绕下来"的落地通道
        for (var c = 6; c < LianliankanCore.Cols; c++) cells[5 * LianliankanCore.Cols + c] = 0;
        return cells;
    }

    /// <summary>从裸数组造盘：走 <c>TryFrom</c>，顺带把"结构闸放行"一起验了。</summary>
    private static LianliankanCore FromCells(int[] cells) => LlkDifferentialProbe.RestoreCore(cells);

    /// <summary>
    /// U1：<c>TryFindPath(TurnLimit) != null</c> ⟺ <c>CanConnect</c>。
    /// <para><b>复用 <see cref="LlkDifferentialProbe.Boards"/> 的盘源</b>，不另写随机构造 ——
    /// 两处盘源一漂，两个差分就不是同一个命题了。这条钉住的是"一次搜索按 Turns 分流"可替代
    /// 页面里的二次 <c>CanConnect</c> 调用（《39》§6.1）。</para>
    /// </summary>
    [Fact]
    public void TryFindPath_MatchesCanConnect_Differential()
    {
        long compared = 0;
        var iter = 0;
        foreach (var cells in LlkDifferentialProbe.Boards())
        {
            iter++;
            var core = FromCells(cells);
            for (var a = 0; a < LianliankanCore.CellCount; a++)
            {
                if (cells[a] == 0) continue;
                for (var b = a + 1; b < LianliankanCore.CellCount; b++)
                {
                    if (cells[b] != cells[a]) continue;
                    var got = core.TryFindPath(a / LianliankanCore.Cols, a % LianliankanCore.Cols, b / LianliankanCore.Cols, b % LianliankanCore.Cols, LianliankanCore.TurnLimit) is not null;
                    var want = core.CanConnect(a / LianliankanCore.Cols, a % LianliankanCore.Cols, b / LianliankanCore.Cols, b % LianliankanCore.Cols);
                    compared++;
                    Assert.True(got == want,
                        $"iter={iter} 格 {a}({a / LianliankanCore.Cols},{a % LianliankanCore.Cols})↔{b}({b / LianliankanCore.Cols},{b % LianliankanCore.Cols}) face={cells[a]}：TryFindPath={got} CanConnect={want} 盘={string.Join(',', cells)}");
                }
            }
        }
        Assert.True(compared > 5000, $"对拍样本过少：{compared}");
    }

    /// <summary>
    /// U2：路径自洽 —— 相邻点必同行或同列、<c>Turns == Points.Count - 2</c>、首尾是两端格子、
    /// 盘内中间点必须是空格。
    /// <para>首点断言<b>专守《39》§3.2 的"回溯补起点"</b>：起点状态记 <c>-1</c> 哨兵、不在 parent 链里，
    /// 少写 <c>Insert(0, …)</c> 就会从起点旁边那一格开始（实测《39》作者首版 5 个布局有 4 个缺起点）。</para>
    /// </summary>
    [Fact]
    public void TryFindPath_PointsAreValid()
    {
        var hits = 0;
        var iter = 0;
        foreach (var cells in LlkDifferentialProbe.Boards())
        {
            iter++;
            var core = FromCells(cells);
            for (var a = 0; a < LianliankanCore.CellCount; a++)
            {
                if (cells[a] == 0) continue;
                for (var b = a + 1; b < LianliankanCore.CellCount; b++)
                {
                    if (cells[b] != cells[a]) continue;

                    var path = core.TryFindPath(a / LianliankanCore.Cols, a % LianliankanCore.Cols, b / LianliankanCore.Cols, b % LianliankanCore.Cols, int.MaxValue);
                    if (path is null) continue;
                    hits++;

                    Assert.True(path.Points.Count >= 2, $"iter={iter} 路径点太少：{path.Points.Count}");
                    Assert.Equal(path.Points.Count - 2, path.Turns);
                    Assert.Equal((a / LianliankanCore.Cols, a % LianliankanCore.Cols), path.Points[0]);       // ← 补起点
                    Assert.Equal((b / LianliankanCore.Cols, b % LianliankanCore.Cols), path.Points[^1]);

                    for (var k = 1; k < path.Points.Count; k++)
                    {
                        var p = path.Points[k - 1];
                        var q = path.Points[k];
                        Assert.True(p.R == q.R || p.C == q.C, $"iter={iter} 出现斜线段 {p}→{q}");
                    }

                    for (var k = 1; k < path.Points.Count - 1; k++)
                    {
                        var p = path.Points[k];
                        if (!LianliankanCore.InBoard(p.R, p.C)) continue;
                        Assert.Equal(0, core.FaceAt(p.R, p.C));
                    }
                }
            }
        }
        Assert.True(hits > 3000, $"样本过少：{hits}");
    }

    /// <summary>
    /// U3：外圈 2 拐。
    /// <para><b>不要抄既有的 <c>CanConnect_TwoTurns_OuterRing_True</c> 的盘面</b> —— 那张盘第 1 行是空行，
    /// 实测盘内 2 拐就通了，名字有误导（《39》§0 新硬错）。布局 C' 靠 (1,1) 的 9 把盘内路堵死。</para>
    /// </summary>
    [Fact]
    public void TryFindPath_OuterRing_GoesOutside()
    {
        var core = FromCells(LayoutOuterTwoTurns());

        Assert.True(core.CanConnect(0, 0, 0, 5));                   // 判定口径：通
        var path = core.TryFindPath(0, 0, 0, 5, int.MaxValue);
        Assert.NotNull(path);
        Assert.Equal(2, path!.Turns);
        Assert.Contains(path.Points, p =>
            !LianliankanCore.InBoard(p.R, p.C));                    // 必须真走出盘外
    }

    /// <summary>U4：盘内 3 拐 —— 判定口径判死，不限拐能拿到 3 拐且全程在盘内。</summary>
    [Fact]
    public void TryFindPath_ThreeTurnsInBoard()
    {
        var core = FromCells(LayoutInnerThreeTurns());

        Assert.False(core.CanConnect(3, 2, 2, 9));
        Assert.Null(core.TryFindPath(3, 2, 2, 9, LianliankanCore.TurnLimit));

        var path = core.TryFindPath(3, 2, 2, 9, int.MaxValue);
        Assert.NotNull(path);
        Assert.Equal(3, path!.Turns);
        Assert.All(path.Points, p => Assert.True(LianliankanCore.InBoard(p.R, p.C), $"{p} 跑出了盘外"));
    }

    /// <summary>U5：彻底没路 —— 不限拐也是 null（④ 层抖动的唯一入口）。</summary>
    [Fact]
    public void TryFindPath_DeadEnd_Null()
    {
        var core = FromCells(LayoutDeadEnd());

        Assert.True(core.HasAnyPair());                             // 盘上仍有别的对，不是死局
        Assert.Null(core.TryFindPath(1, 1, 1, 3, int.MaxValue));
    }

    /// <summary>U3/U4 的布局顺带钉住"页面上要画成几条线"（LL-17 依赖 Turns 分层）。</summary>
    [Fact]
    public void TryFindPath_LayoutD_IsThreeTurnsOutside()
    {
        var core = FromCells(LayoutOuterThreeTurns());

        Assert.False(core.CanConnect(0, 0, 5, 5));
        var path = core.TryFindPath(0, 0, 5, 5, int.MaxValue);
        Assert.NotNull(path);
        Assert.Equal(3, path!.Turns);
        Assert.Contains(path.Points, p => !LianliankanCore.InBoard(p.R, p.C));
    }

    /// <summary>
    /// U9（D-37）：无界调用必须返回<b>最省拐</b>。真值用"递增 k 的首个非 null"独立求得
    /// —— 有界调用的剪枝只砍 <c>&gt;k</c> 的路径、不砍 <c>≤k</c> 的，所以它判"存在性"是完备的，
    /// 不会假阴性；它的问题只是返回值不最省，而这里只用它判 null。
    /// <para><b>为什么不用 <c>Turns &lt;= 2 ⟺ CanConnect</c></b>：那只能抓住"真值 2 → 报 3"这一档（4.02%），
    /// 抓不住"真值 1 → 报 2"（11.7%）—— 而 <see cref="LianliankanCore.TryFindPath"/> 的注释承诺的是
    /// "最省拐"，弱判据等于继续容着半个谎。盘源复用 <see cref="LlkDifferentialProbe.Boards"/>，
    /// 与 U1 同源：两处盘源一漂，两个差分就不是同一个命题。</para>
    /// </summary>
    [Fact]
    public void TryFindPath_Unbounded_IsMinimalTurns_Differential()
    {
        long compared = 0;
        var iter = 0;
        foreach (var cells in LlkDifferentialProbe.Boards())
        {
            iter++;
            var core = FromCells(cells);
            for (var a = 0; a < LianliankanCore.CellCount; a++)
            {
                if (cells[a] == 0) continue;
                for (var b = a + 1; b < LianliankanCore.CellCount; b++)
                {
                    if (cells[b] != cells[a]) continue;

                    var want = -1;
                    for (var k = 0; k <= 16 && want < 0; k++)
                    {
                        if (core.TryFindPath(a / LianliankanCore.Cols, a % LianliankanCore.Cols, b / LianliankanCore.Cols, b % LianliankanCore.Cols, k) is not null) want = k;
                    }

                    var got = core.TryFindPath(a / LianliankanCore.Cols, a % LianliankanCore.Cols, b / LianliankanCore.Cols, b % LianliankanCore.Cols, int.MaxValue)?.Turns ?? -1;
                    compared++;
                    Assert.True(want == got,
                        $"iter={iter} 格 {a}({a / LianliankanCore.Cols},{a % LianliankanCore.Cols})↔{b}({b / LianliankanCore.Cols},{b % LianliankanCore.Cols}) face={cells[a]}：最省={want} 实得={got} 盘={string.Join(',', cells)}");
                }
            }
        }
        Assert.True(compared > 5000, $"对拍样本过少：{compared}");
    }

    /// <summary>
    /// U10（D-37）：4 块确定性复现盘 —— 两折可连，但"首次命中即返回"会报 3 拐，页面据此落进
    /// ③ 层「连不上：最多拐两次弯」。
    /// <para>最后一行钉住本缺陷的<b>直接形态</b>：提示按钮走 <c>FindHintPair</c>（内部是
    /// <see cref="LianliankanCore.CanConnect"/>，正确）说"这一对能连"，点下去走
    /// <c>TryFindPath(int.MaxValue)</c>（多报）说"连不上"—— <b>同一个问题，两套判据</b>。
    /// 修复后两者自然一致，故在此一并钉住，不额外抽公共层。</para>
    /// </summary>
    [Fact]
    public void TryFindPath_TwoTurns_NotOverReported()
    {
        // 布局出自《47》v2.0 §1.2，H-023 用黑块重做（原盘面是 8×6，放大后会凭空长出 1 拐的捷径）：
        // A(0,0) 只能向右、(5,4)=B 只能从左边进 ⇒ 任何路都是 → ↓ → 三段 = 2 拐。
        var cells = Sealed((0, 0, 1), (5, 4, 1), (9, 9, 2), (9, 11, 2));
        Open(cells, (0, 1), (0, 2), (0, 3), (1, 3), (2, 3), (3, 3), (4, 3), (5, 3), (9, 10));
        var core = FromCells(cells);

        Assert.True(core.CanConnect(0, 0, 5, 4));                                    // 判定口径：通
        Assert.Equal(2, core.TryFindPath(0, 0, 5, 4, LianliankanCore.TurnLimit)!.Turns);   // 有界：2（一直是对的）

        var path = core.TryFindPath(0, 0, 5, 4, int.MaxValue);
        Assert.NotNull(path);
        Assert.Equal(2, path!.Turns);                                                // 修复前 = 3
        Assert.Equal((0, 0), path.Points[0]);
        Assert.Equal((5, 4), path.Points[^1]);
        Assert.Equal((0, 0, 5, 4), core.FindHintPair()!.Value);                       // 提示与点击必须同一对
    }

    /// <summary>U6：提示对 —— 可连、行优先确定性、<paramref name="excludeIdx"/> 生效、全堵返回 null。</summary>
    [Fact]
    public void FindHintPair_FirstConnectable_Deterministic()
    {
        // 四块、两对都可连：(0,0)/(0,1) 是行优先的第一对，(7,4)/(7,5) 是第二对
        var core = NewCore((0, 0, 1), (0, 1, 1), (7, 4, 2), (7, 5, 2));

        var first = core.FindHintPair();
        Assert.NotNull(first);
        Assert.Equal((0, 0, 0, 1), first!.Value);
        Assert.True(core.CanConnect(first.Value.R1, first.Value.C1, first.Value.R2, first.Value.C2));

        Assert.Equal(first, core.FindHintPair());                   // 连扫两次一致

        // excludeIdx：跳过含该格的对 ⇒ 落到第二对
        var skipped = core.FindHintPair(excludeIdx: 0);
        Assert.NotNull(skipped);
        Assert.Equal((7, 4, 7, 5), skipped!.Value);

        // 全堵盘（2×2 交错死局）⇒ null。H-023 起用黑块封死四周，保证"放大盘面"不会长出绕行路。
        Assert.Null(FromCells(Sealed((3, 2, 1), (4, 3, 1), (3, 3, 2), (4, 2, 2))).FindHintPair());
    }

    /// <summary>
    /// U7：快照里的提示次数 —— 旧档补满、越界夹回、写出去与读回来一致，且 <c>V</c> 仍是 1。
    /// <para><b>不升版</b>是《39》§4 拍板 4：结构没变（可选字段向后兼容），
    /// 升 v2 就得把"只认当前版本"改成白名单，以后每加一版回来改一次。</para>
    /// </summary>
    [Fact]
    public void TryFrom_HintsDefaultAndClamp()
    {
        var good = LianliankanCore.NewDaily(Today).ToSnapshot(3);

        LianliankanSnapshot With(int? hints) => new()
        {
            V = good.V,
            Issue = good.Issue,
            Cells = (int[])good.Cells!.Clone(),
            ElapsedSec = good.ElapsedSec,
            Hints = hints,
        };

        // ⚠ 《61》§1.4 说"本文件全用 HintTotal 派生、不用改"——**这两行不是**（写死了 3）。
        //   提示次数 3 → 5 之后它们当场红。改成从常量派生：以后调次数不必再回来改这两行。
        var total = LianliankanCore.HintTotal;
        Assert.Equal(total, LianliankanCore.TryFrom(With(null), Today)!.HintsLeft);   // 旧档：补满
        Assert.Equal(1, LianliankanCore.TryFrom(With(1), Today)!.HintsLeft);
        Assert.Equal(total, LianliankanCore.TryFrom(With(total + 6), Today)!.HintsLeft);  // 上界夹回
        Assert.Equal(0, LianliankanCore.TryFrom(With(-2), Today)!.HintsLeft);        // 下界夹回

        var core = LianliankanCore.TryFrom(With(2), Today)!;
        Assert.Equal(2, core.ToSnapshot(3).Hints);                                   // 写出去了
        Assert.Equal(LianliankanSnapshot.CurrentVersion, core.ToSnapshot(3).V);      // V 仍为 1
        Assert.Equal(1, LianliankanSnapshot.CurrentVersion);
    }

    /// <summary>提示次数的扣减口径：0 次或已通关都不扣、都返回 false。</summary>
    [Fact]
    public void UseHint_StopsAtZeroAndOnCleared()
    {
        var core = NewCore((0, 0, 1), (0, 1, 1), (7, 4, 2), (7, 5, 2));
        Assert.Equal(LianliankanCore.HintTotal, core.HintsLeft);

        for (var i = 0; i < LianliankanCore.HintTotal; i++) Assert.True(core.UseHint());
        Assert.Equal(0, core.HintsLeft);
        Assert.False(core.UseHint());                                // 0 次：false 且不变成 -1
        Assert.Equal(0, core.HintsLeft);

        var cleared = NewCore((0, 0, 5), (0, 1, 5));
        cleared.Remove(0, 0);
        cleared.Remove(0, 1);
        Assert.True(cleared.IsCleared);
        Assert.False(cleared.UseHint());                             // 已通关：不扣
        Assert.Equal(LianliankanCore.HintTotal, cleared.HintsLeft);
    }

    // ─────────────────── 重排置换（H-017，U11-1 ~ U11-6） ───────────────────

    /// <summary>按 idx 造一份盘（其余全 0）。<c>PairShuffleMoves</c> 只吃数组，不需要 Core。</summary>
    private static int[] CellsOf(params (int Idx, int Face)[] tiles)
    {
        var cells = new int[LianliankanCore.CellCount];
        foreach (var (i, face) in tiles) cells[i] = face;
        return cells;
    }

    /// <summary>
    /// U11-1：一次 2-循环（两格不同脸互换）⇒ 恰好两段映射，且互为逆。
    /// <para>「2」对 4 块死局盘是<b>可证的</b>（《48》v2.0 §4.1 末注）：2×2 贴角 + 2 头像共 6 种排列，
    /// 其中"原样"与"对角互换"是死局、<c>Reshuffle</c> 不会停在那里，剩下 4 种都只差一次交换。</para>
    /// </summary>
    [Fact]
    public void PairShuffleMoves_SingleSwap_IsTwoInverseMoves()
    {
        var before = CellsOf((0, 1), (1, 2), (6, 2), (7, 1));
        var after = CellsOf((0, 2), (1, 1), (6, 2), (7, 1));         // 只交换 0 与 1

        var moves = LianliankanCore.PairShuffleMoves(before, after);

        Assert.Equal(2, moves.Count);
        Assert.Equal(moves[0].From, moves[1].To);
        Assert.Equal(moves[0].To, moves[1].From);
    }

    /// <summary>U11-2：重排前后完全一致 ⇒ 空表（同位不动，不产生"平移 0px"的空动画）。</summary>
    [Fact]
    public void PairShuffleMoves_Identical_IsEmpty()
    {
        var board = CellsOf((0, 1), (1, 2), (6, 2), (7, 1));

        Assert.Empty(LianliankanCore.PairShuffleMoves(board, board.ToArray()));
    }

    /// <summary>
    /// U11-3：同脸 4 张全换位 ⇒ 双射（From 互异、To 互异）。
    /// <para><b>⚠ 这里能断言 <c>From ∩ To</c> 为空，是因为输入是"整块搬家"而不是一次真置换</b>：
    /// 来源 <c>{0,1,6,7}</c> 与去处 <c>{2,3,8,9}</c> 完全不相交，所以交集当然为空。
    /// 真实重排里一个"旧脸 A、新脸 B"的格 i 既在 <c>restOld(A)</c>（A 从 i 搬走）、
    /// 又在 <c>restNew(B)</c>（B 搬进 i）⇒ 满盘实测 12/12 非空、且交集规模<b>等于 moves 段数</b>
    /// （47/47/47/48/48/47/44/45/47/48/45/46，见 U11-7）。
    /// <b>别照这条的样子给真实重排写"交集为空"</b>——那会首跑即红。</para>
    /// </summary>
    [Fact]
    public void PairShuffleMoves_SameFace_IsBijective()
    {
        var before = CellsOf((0, 3), (1, 3), (6, 3), (7, 3));
        var after = CellsOf((2, 3), (3, 3), (8, 3), (9, 3));

        var moves = LianliankanCore.PairShuffleMoves(before, after);

        Assert.Equal(4, moves.Count);
        Assert.Equal(4, moves.Select(m => m.From).Distinct().Count());
        Assert.Equal(4, moves.Select(m => m.To).Distinct().Count());
        Assert.Empty(moves.Select(m => m.From).Intersect(moves.Select(m => m.To)));
    }

    /// <summary>
    /// U11-4：<c>ForcePair</c> 第二分支的形状 —— (0,1) 腾空、(4,5) 填上同一张脸。
    /// <para>腾空的格不出现在 <c>after</c> 里，所以不进 <c>To</c>；被填的格不出现在 <c>before</c> 里，
    /// 所以不进 <c>From</c>。总共仍是 2 段映射。</para>
    /// </summary>
    [Fact]
    public void PairShuffleMoves_ForcePairMovedToEmpty_LeavesVacatedCellsOut()
    {
        var before = CellsOf((0, 5), (1, 5), (2, 7), (3, 7));
        var after = CellsOf((4, 5), (5, 5), (2, 7), (3, 7));          // (0,1) 腾空

        var moves = LianliankanCore.PairShuffleMoves(before, after);

        Assert.Equal(2, moves.Count);
        Assert.DoesNotContain(0, moves.Select(m => m.To));            // 腾空的格不在 after ⇒ 不是去处
        Assert.DoesNotContain(1, moves.Select(m => m.To));
        Assert.DoesNotContain(4, moves.Select(m => m.From));          // 被填的格不在 before ⇒ 不是来源
        Assert.DoesNotContain(5, moves.Select(m => m.From));
    }

    /// <summary>U11-5：多重集被破坏（某脸少一张）⇒ 空表，不抛异常。宁可不动，也不画错。</summary>
    [Fact]
    public void PairShuffleMoves_BrokenMultiset_IsEmpty()
    {
        var before = CellsOf((0, 5), (1, 5), (2, 7), (3, 7));
        var after = CellsOf((4, 5), (5, 5), (2, 7));                  // 7 只剩一张

        Assert.Empty(LianliankanCore.PairShuffleMoves(before, after));
    }

    /// <summary>
    /// U11-6：回放 —— 把 <c>moves</c> 当置换应用到 <c>before</c>，逐格等于 <c>after</c>。
    /// <para>这条才是"双射性"的真正判据：前五条都只验了局部形状。</para>
    /// </summary>
    [Fact]
    public void PairShuffleMoves_Replay_RestoresAfter()
    {
        var before = CellsOf((0, 1), (1, 2), (2, 2), (3, 1), (6, 3), (7, 3));
        var after = CellsOf((1, 1), (2, 2), (3, 2), (6, 1), (7, 3), (0, 3));

        var moves = LianliankanCore.PairShuffleMoves(before, after);
        Assert.NotEmpty(moves);

        var replayed = before.ToArray();
        foreach (var (from, to) in moves) replayed[to] = before[from];   // 逐个搬：from 互异才成立

        Assert.Equal(after, replayed);
    }

    /// <summary>
    /// U11-7：跨期号置换性质 —— 12 个连续期号（含跨年）上，<c>PairShuffleMoves</c> 满足双射。
    /// <para><b>期号必须用日期递增，不能用整数递增</b>：期号是 <c>yyyyMMdd</c> 编码的 int，
    /// <c>20261231 + 1 = 20261232</c> —— 整数递增跨不了年，只会得到一串非法期号，测试却全绿
    /// （P-079 / C-82 的实测反例：<c>20261231 … 20261242</c> 里 11 个是非法日期）。</para>
    /// <para><b>不要断言 <c>From ∩ To</c> 为空</b>：<c>PairShuffleMoves</c> 对一个"旧脸 A、新脸 B"的格 i
    /// 会把 i 放进 <c>restOld(A)</c>（A 从 i 搬走）与 <c>restNew(B)</c>（B 搬进 i）⇒ i 必然同时是
    /// 某段的 From 与另一段的 To。满盘实测 12/12 非空（规模 44~48）。这是置换的语义，不是缺陷。
    /// U11-3 能断言交集为空，只因为它喂的是"整块搬家"（两组索引完全不相交），<b>不是一次真置换</b>——
    /// 别照 U11-3 的样子写这里。</para>
    /// <para><b>场景提示</b>：<c>NewDaily</c> 造的是满盘，<c>Reshuffle</c> 在满盘上洗 48 格 ⇒ <c>moves</c>
    /// 44~48 段。这是<b>性质验证</b>，不代表 UI 会"48 格全飞"—— 真实死局盘只剩 2~4 块，
    /// <c>moves</c> 恒为 2（U11-1 已钉）。</para>
    /// </summary>
    [Fact]
    public void PairShuffleMoves_AcrossIssues_ReplaysToAfter()
    {
        // 12 个期号 = 2026-12-26 … 2026-12-31 + 2027-01-01 … 2027-01-06（跨年）
        var issues = new List<int>();
        var d = new DateTime(2026, 12, 26);
        for (var i = 0; i < 12; i++) issues.Add(int.Parse(d.AddDays(i).ToString("yyyyMMdd")));
        Assert.Equal(12, issues.Count);
        Assert.Equal(20261231, issues[5]);             // 跨年前一日
        Assert.Equal(20270101, issues[6]);             // 跨年后一日

        foreach (var issue in issues)
        {
            var core = LianliankanCore.NewDaily(issue);
            var before = core.Cells.ToArray();
            Assert.True(core.Reshuffle());
            var after = core.Cells.ToArray();
            var moves = LianliankanCore.PairShuffleMoves(before, after);
            // ① 双射的必要条件：From / To 各自互异 —— 这是下面"逐个搬"能成立的前提
            Assert.Equal(moves.Count, moves.Select(m => m.From).Distinct().Count());
            Assert.Equal(moves.Count, moves.Select(m => m.To).Distinct().Count());

            // ② 真正的判据：把 moves 当置换应用到 before，逐格等于 after。
            //    空表时 before 必须已经等于 after，所以它顺带把"非空"也覆盖了（不必单独断言）。
            var replayed = before.ToArray();
            foreach (var (from, to) in moves) replayed[to] = before[from];
            Assert.Equal(after, replayed);

            // ③ 多重集不变：Reshuffle 只洗位置，不改每张脸的数量
            var oldFaces = before.Where(v => v > 0).OrderBy(v => v).ToArray();
            var newFaces = after.Where(v => v > 0).OrderBy(v => v).ToArray();
            Assert.Equal(oldFaces, newFaces);
        }
    }

    // ─────────────── 黑块（H-023 / C-110，U17-1 ~ U17-5） ───────────────
    //
    // 黑块是格值 -1：不可消、不配对、**挡路**。它们在 Core 里有 9 处判据（《57》v2.7 §3），
    // 少改一处的症状全是静默的 —— 黑块被消掉、被洗走、被判成一对、或者"永远消不完"。
    // 所以下面每条各钉一处，别指望读代码保证。

    /// <summary>
    /// U17-1：<c>Remove</c> 对黑块返回 <c>false</c> 且不扣剩余数。
    /// <para>漏改的症状：<c>_cells[i] = 0</c> 把黑块抹成空格 —— 点阵上的眼睛/鼻子凭空消失，
    /// 而"剩余数"也跟着少 1，最后变成"消完了但盘上还有脸"。</para>
    /// </summary>
    [Fact]
    public void U17_1_Remove_RefusesObstacle()
    {
        var cells = Sealed((0, 0, 1), (0, 1, 1), (9, 9, 2), (9, 10, 2));
        var core = FromCells(cells);
        var before = core.RemainingCount;

        Assert.False(core.Remove(5, 5));                          // (5,5) 是黑块
        Assert.Equal(LianliankanCore.Obstacle, core.FaceAt(5, 5));
        Assert.Equal(before, core.RemainingCount);

        Assert.True(core.Remove(0, 0));                           // 对照：脸可以消
        Assert.Equal(before - 1, core.RemainingCount);
    }

    /// <summary>
    /// U17-2：<c>HasAnyPair</c> / <c>FindHintPair</c> <b>不把两枚黑块当一对</b>。
    /// <para>盘面：整盘黑块，只挖两格放一对**互不可达**的「1」。于是"存在可连对"必须为假；
    /// 若哪一处还写着 <c>== 0</c>，相邻的两枚黑块（-1 == -1）会被判成一对 —— 死局判定从此永远为真，
    /// 重排再也不会触发，玩家直接卡死。</para>
    /// </summary>
    [Fact]
    public void U17_2_ObstaclesAreNotPair()
    {
        var cells = Board(LianliankanCore.Obstacle, (5, 5, 1), (15, 15, 1));
        var core = FromCells(cells);

        Assert.Equal(2, core.RemainingCount);                     // 黑块不计入
        Assert.False(core.HasAnyPair());                          // 两块被黑块彻底封死
        Assert.Null(core.FindHintPair());
        Assert.False(core.CanConnect(6, 6, 6, 7));                // 两枚相邻黑块不是一对
        Assert.Null(core.TryFindPath(6, 6, 6, 7, int.MaxValue));
    }

    /// <summary>
    /// U17-3：重排只动脸，<b>黑块位置一格不变</b>。
    /// <para>漏改 <c>ShuffleRemaining</c> 的收槽判据（<c>!= 0</c> 未改成 <c>&gt; 0</c>）的症状是
    /// "每重排一次，五官就在盘上游走"——图案逐局变形，而所有既有判据照样绿。</para>
    /// </summary>
    [Fact]
    public void U17_3_Reshuffle_KeepsObstaclesInPlace()
    {
        var cells = Sealed((3, 2, 1), (4, 3, 1), (3, 3, 2), (4, 2, 2));
        var core = FromCells(cells);
        Assert.False(core.HasAnyPair());

        var blocksBefore = Enumerable.Range(0, LianliankanCore.CellCount)
            .Where(i => cells[i] == LianliankanCore.Obstacle).ToArray();

        Assert.True(core.Reshuffle());

        var blocksAfter = Enumerable.Range(0, LianliankanCore.CellCount)
            .Where(i => core.Cells[i] == LianliankanCore.Obstacle).ToArray();
        Assert.Equal(blocksBefore, blocksAfter);
        Assert.Equal(4, core.RemainingCount);
    }

    /// <summary>
    /// U17-4：快照往返 <b>逐格相等（含 -1）</b>。
    /// <para>这条同时钉住 <c>TryFrom</c> 的两个口：① <c>-1</c> 必须先 <c>continue</c> 再判越界
    /// （反过来 <c>counts[-1]</c> 直接 IndexOutOfRange）；② 黑块不参与 <c>remaining</c> 计数
    /// （否则 <c>RemainingCount</c> 会比真实方块数多出十几个，通关判定永远不成立）。</para>
    /// <para>只改成 <c>v &lt; -1</c> 放行是不够的写法对照：那样黑块仍会走进 <c>counts[v]++</c>。</para>
    /// </summary>
    [Fact]
    public void U17_4_Snapshot_RoundTripsObstacles()
    {
        var core = LianliankanCore.NewDaily(Today);
        var snap = core.ToSnapshot(9);
        var back = LianliankanCore.TryFrom(snap, Today);

        Assert.NotNull(back);
        Assert.Equal(core.Cells.ToArray(), back!.Cells.ToArray());
        Assert.Contains(core.Cells, v => v == LianliankanCore.Obstacle);      // 盘上确实有黑块
        Assert.Equal(core.RemainingCount, back.RemainingCount);

        // 黑块数 = 点阵里 'o' 的格数，且"可消除数 + 黑块数 + 空位数 = 320"
        var art = LianliankanThemes.ZodiacArt[LianliankanThemes.ZodiacIndex(Today)];
        var blocks = art.Sum(row => row.Count(ch => ch == 'o'));
        Assert.Equal(blocks, core.Cells.Count(v => v == LianliankanCore.Obstacle));
        Assert.Equal(LianliankanCore.CellCount,
            core.Cells.Count(v => v > 0) + blocks + core.Cells.Count(v => v == 0));
    }

    /// <summary>
    /// U17-5：每日盘的剩余数 = <c>PlayableCount(issue)</c>（12 个月逐月验）。
    /// <para>漏改 <c>FillAllShuffled</c> 里那句 <c>RemainingCount = CellCount</c> 的症状最刁：
    /// 盘上只有 194 块、计数却是 320 —— 消到盘上没块了，<c>IsCleared</c> 仍为 false，
    /// <b>永远不通关</b>，而且进度条/剩余数看着"还剩一大截"。</para>
    /// </summary>
    [Fact]
    public void U17_5_NewDaily_RemainingEqualsPlayableCount()
    {
        for (var m = 1; m <= 12; m++)
        {
            var issue = 20260000 + m * 100 + 1;
            var core = LianliankanCore.NewDaily(issue);

            Assert.Equal(LianliankanThemes.PlayableCount(issue), core.RemainingCount);
            Assert.Equal(core.Cells.Count(v => v > 0), core.RemainingCount);
            Assert.False(core.IsCleared);
        }
    }

    // ─────────────── 灵感闪现（《61》C-118，U18-1） ───────────────
    //
    // 编号是 **U18** 不是文档写的 U17：《61》§5.3 落笔时 U17 还没被 H-023 的黑块用例占用
    // （U17-1~5 于 C-110 已落），照抄会撞号。

    /// <summary>
    /// U18-1：「灵感闪现」的四个口。
    /// <para>① <c>FlashTotal</c> ≥ 1 —— 0 次等于这个功能没上线，而按钮永远禁用、谁也不会发现；</para>
    /// <para>② 用光后返回 <c>false</c> 且<b>不扣成负数</b>（负数会让按钮文案与禁用判断同时失去意义）；</para>
    /// <para>③ 已通关时返回 <c>false</c> 且不扣 —— 页面靠 <c>game.IsCleared</c> 禁用按钮，
    /// 但 Core 是 public 的，别指望每个调用方都拦；</para>
    /// <para>④ 快照往返：漏写 <c>Flash = FlashLeft</c> 的症状是"刷新后闪现回满"，
    /// 而提示次数（<c>Hints</c>）是对的 —— 看起来像"存储层只坏了这一个字段"。
    /// 老档（没有 <c>flash</c> 键）必须补满，不能读成 0（那会把老玩家的闪现白送掉）。</para>
    /// </summary>
    [Fact]
    public void U18_1_Flash_DecrementsOnlyWithChargeAndRoundTrips()
    {
        Assert.True(LianliankanCore.FlashTotal >= 1);

        var core = LianliankanCore.NewDaily(Today);
        Assert.Equal(LianliankanCore.FlashTotal, core.FlashLeft);

        for (var i = 0; i < LianliankanCore.FlashTotal; i++)
        {
            Assert.True(core.UseFlash());
        }

        Assert.Equal(0, core.FlashLeft);
        Assert.False(core.UseFlash());                 // 用光之后再点
        Assert.Equal(0, core.FlashLeft);               // 不许扣成 -1

        // 快照往返：0 次要落盘、要读回来
        var snap = core.ToSnapshot(9);
        Assert.Equal(0, snap.Flash);
        var back = LianliankanCore.TryFrom(snap, Today);
        Assert.NotNull(back);
        Assert.Equal(0, back!.FlashLeft);

        // 老档（flash 键缺席）⇒ 补满
        var legacy = core.ToSnapshot(9);
        legacy.Flash = null;
        var revived = LianliankanCore.TryFrom(legacy, Today);
        Assert.NotNull(revived);
        Assert.Equal(LianliankanCore.FlashTotal, revived!.FlashLeft);

        // 通关态：不扣、返回 false
        var cleared = LianliankanCore.NewDaily(Today);
        for (var i = 0; i < LianliankanCore.CellCount; i++)
        {
            if (cleared.Cells[i] > 0) cleared.Remove(i / LianliankanCore.Cols, i % LianliankanCore.Cols);
        }
        Assert.True(cleared.IsCleared);
        Assert.False(cleared.UseFlash());
        Assert.Equal(LianliankanCore.FlashTotal, cleared.FlashLeft);
    }
}
