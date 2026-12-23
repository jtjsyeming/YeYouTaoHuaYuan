using System.Collections.Concurrent;
using Microsoft.JSInterop;

namespace jtjsym.Services;

/// <summary>
/// 一条浏览器侧 JS.Error 记录（D-47 / C-133）。
/// <para><see cref="AtUtc"/> 固定 UTC；<see cref="Stack"/> 最多保留前 2000 字符，避免异常风暴把内存撑爆。</para>
/// </summary>
public sealed record JsErrorEntry(DateTimeOffset AtUtc, string Message, string Stack, string Path);

/// <summary>
/// 进程级 JS.Error 环形缓冲（D-47 / C-133）：补上"浏览器侧异常根本不经过服务端"的盲区。
/// <para><b>容量 100，超限丢最旧</b>；<c>ConcurrentQueue</c> 无锁入队，异常采集路径绝不阻塞业务请求。</para>
/// <para><b>构造不做 IO、不抛异常</b>：与 <see cref="LianliankanLeaderboard"/> 同款约定 —— 启动阶段任何失败都不能让站点起不来。</para>
/// <para><b>静态桥接</b>：<see cref="ReportFromJs"/> 供 <c>DotNet.invokeMethodAsync</c> 调用，避免依赖 circuit 级组件引用；
/// circuit 死了推不进去属可接受（那类异常本就走服务端日志）。</para>
/// </summary>
public sealed class JsErrorSink
{
    /// <summary>环形缓冲容量（D-47 / C-133）。</summary>
    public const int Capacity = 100;

    /// <summary>栈截断长度（D-47 / C-133）。</summary>
    public const int StackMaxLength = 2000;

    /// <summary>消息截断长度：防止超长 message 绕过栈截断。</summary>
    private const int MessageMaxLength = 500;

    private readonly ConcurrentQueue<JsErrorEntry> _queue = new();

    /// <summary>进程级单例引用，供静态 JSInvokable 桥接；构造即赋值，不做任何 IO。</summary>
    private static JsErrorSink? _current;

    public JsErrorSink()
    {
        _current = this;
    }

    /// <summary>当前进程里的唯一 sink 实例（单测可另建实例，不影响静态桥接的语义）。</summary>
    public static JsErrorSink? Current => _current;

    /// <summary>
    /// <c>wwwroot/js/diag.js</c> 的推送入口：<c>DotNet.invokeMethodAsync('jtjsym', 'ReportFromJs', msg, stack, path)</c>。
    /// </summary>
    /// <remarks>必须 <c>public static</c> 且带 <see cref="JSInvokableAttribute"/>，否则静态调用找不到注册。</remarks>
    [JSInvokable]
    public static void ReportFromJs(string? message, string? stack, string? path)
    {
        _current?.Push(message, stack, path);
    }

    /// <summary>收一条前端异常：归一 → 截断 → 入队 → 超限丢最旧。</summary>
    public void Push(string? message, string? stack, string? path)
    {
        var msg = string.IsNullOrEmpty(message) ? "(no message)" : message;
        if (msg.Length > MessageMaxLength) msg = msg[..MessageMaxLength];

        var st = stack ?? string.Empty;
        if (st.Length > StackMaxLength) st = st[..StackMaxLength];

        Push(new JsErrorEntry(DateTimeOffset.UtcNow, msg, st, path ?? string.Empty));
    }

    /// <summary>直接入队一条完整记录；容量始终收敛到 <see cref="Capacity"/> 以内。</summary>
    public void Push(JsErrorEntry entry)
    {
        ArgumentNullException.ThrowIfNull(entry);
        _queue.Enqueue(entry);
        while (_queue.Count > Capacity && _queue.TryDequeue(out _)) { }
    }

    /// <summary>清空缓冲（<c>/diagjs?clear=1</c>）。</summary>
    public void Clear() => _queue.Clear();

    /// <summary>
    /// 读取最近 <paramref name="limit"/> 条（按入队顺序：旧→新）。
    /// <para><paramref name="clear"/> 为真时取完即清空；<c>false</c> 时只读、不改动缓冲。</para>
    /// </summary>
    /// <returns>缓冲非空返回 <c>true</c>。</returns>
    public bool TryDrain(int limit, out IReadOnlyList<JsErrorEntry> entries, bool clear = false)
    {
        var all = _queue.ToArray();
        var n = Math.Clamp(limit, 1, Capacity);
        var take = all.Length > n ? all[^n..] : all;
        entries = take;
        if (clear) Clear();
        return take.Length > 0;
    }
}
