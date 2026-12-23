using jtjsym.Services;
using Xunit;

namespace jtjsym.Tests;

/// <summary>
/// D-47 / C-133：<see cref="JsErrorSink"/> 环形缓冲的容量、并发与读取语义（U15-1~U15-3）。
/// <para>每个用例自建独立实例，不碰进程级单例，避免与站点 / 其他用例交叉污染。</para>
/// </summary>
public sealed class JsErrorSinkTests
{
    // U15-1：容量 100，超限丢最旧。
    [Fact]
    public void U15_1_RingBuffer_DropsOldest_BeyondCapacity()
    {
        var sink = new JsErrorSink();
        for (var i = 0; i < JsErrorSink.Capacity + 7; i++)
            sink.Push($"m-{i}", null, "/lianliankan");

        Assert.True(sink.TryDrain(JsErrorSink.Capacity, out var entries));
        Assert.Equal(JsErrorSink.Capacity, entries.Count);
        // 最旧 7 条（m-0 ~ m-6）已丢，起点是 m-7，终点是 m-106。
        Assert.Equal("m-7", entries[0].Message);
        Assert.Equal($"m-{JsErrorSink.Capacity + 6}", entries[^1].Message);
        Assert.All(entries, e => Assert.Equal("/lianliankan", e.Path));
    }

    // U15-2：并发写入不丢；单线程按序写入严格 FIFO。
    [Fact]
    public void U15_2_ConcurrentWrites_NoLoss_And_FifoOrder()
    {
        var sink = new JsErrorSink();
        Parallel.For(0, JsErrorSink.Capacity, i =>
            sink.Push($"c-{i:D3}", $"stack-{i:D3}", "/"));

        Assert.True(sink.TryDrain(JsErrorSink.Capacity, out var concurrently));
        Assert.Equal(JsErrorSink.Capacity, concurrently.Count);
        Assert.Equal(JsErrorSink.Capacity, concurrently.Select(e => e.Message).Distinct().Count());
        Assert.All(concurrently, e => Assert.Equal(e.Message.Replace("c-", "stack-"), e.Stack));

        var ordered = new JsErrorSink();
        for (var i = 0; i < 25; i++) ordered.Push($"o-{i:D3}", null, "/");
        Assert.True(ordered.TryDrain(JsErrorSink.Capacity, out var inOrder));
        Assert.Equal(Enumerable.Range(0, 25).Select(i => $"o-{i:D3}"), inOrder.Select(e => e.Message));
    }

    // U15-3：TryDrain 语义（limit 取最近 N 条、clear 清空、空队列、栈截断、UTC 时间）。
    [Fact]
    public void U15_3_TryDrain_LimitClearTruncationAndUtc()
    {
        var sink = new JsErrorSink();
        Assert.False(sink.TryDrain(10, out var empty));
        Assert.Empty(empty);

        var before = DateTimeOffset.UtcNow;
        sink.Push("boom", new string('S', JsErrorSink.StackMaxLength + 123), "/a");
        sink.Push("second", null, "/b");
        var after = DateTimeOffset.UtcNow;

        // limit 只取最近 N 条，且不改动缓冲（clear=false）。
        Assert.True(sink.TryDrain(1, out var last));
        Assert.Single(last);
        Assert.Equal("second", last[0].Message);
        Assert.True(sink.TryDrain(10, out var all));
        Assert.Equal(2, all.Count);
        Assert.Equal("boom", all[0].Message);
        Assert.Equal(JsErrorSink.StackMaxLength, all[0].Stack.Length);
        Assert.Equal("second", all[1].Message);
        Assert.Equal(string.Empty, all[1].Stack);
        Assert.InRange(all[0].AtUtc, before, after);
        Assert.Equal(TimeSpan.Zero, all[0].AtUtc.Offset);

        // clear=true 取完即清空。
        Assert.True(sink.TryDrain(10, out var drained, clear: true));
        Assert.Equal(2, drained.Count);
        Assert.False(sink.TryDrain(10, out var afterClear));
        Assert.Empty(afterClear);
    }
}
