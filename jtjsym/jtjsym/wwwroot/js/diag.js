/* D-47 / C-133：浏览器侧 JS.Error 采集。
 * 异常不经过服务端，线上 stdoutLogEnabled 又关闭 —— 这里把 message + stack 经
 * DotNet.invokeMethodAsync 推给进程级静态 JsErrorSink.ReportFromJs，按需人工拉 /diagjs。
 *
 * 三条约束：
 * ① 同一 message 1 分钟内只推 1 次、页面生命周期内最多推 20 条，避免异常风暴打死 circuit；
 * ② ES5 only（var / function / Object.create(null)），与 _Layout 诊断条同口径，别让自己成为新的报错源；
 * ③ 推送失败静默：circuit 死了本来就推不进去，那类异常走服务端日志。
 */
(function () {
    var THROTTLE_MS = 60000;
    var MAX_PUSH = 20;
    var lastAt = Object.create(null);
    var pushed = 0;

    function report(message, stack) {
        if (pushed >= MAX_PUSH) return;

        var msg = String(message || '');
        if (!msg) return;

        var now = Date.now();
        if (lastAt[msg] && now - lastAt[msg] < THROTTLE_MS) return;
        lastAt[msg] = now;
        pushed++;

        try {
            if (window.DotNet && typeof window.DotNet.invokeMethodAsync === 'function') {
                // 静态 [JSInvokable] 方法，不依赖任何 circuit 级组件引用。
                var p = window.DotNet.invokeMethodAsync(
                    'jtjsym', 'ReportFromJs', msg, String(stack || ''), location.pathname);
                if (p && typeof p.catch === 'function') p.catch(function () { });
            }
        } catch (e) {
            // 采集链路自身绝不抛错。
        }
    }

    window.addEventListener('error', function (e) {
        // 资源加载错误（img/script 404）没有 message，不占用 JS.Error 配额。
        if (e && e.message) {
            report(e.message, e.error && e.error.stack ? e.error.stack : '');
        }
    });

    window.addEventListener('unhandledrejection', function (e) {
        var reason = e && e.reason;
        var msg = reason && reason.message ? reason.message : reason;
        var stack = reason && reason.stack ? reason.stack : '';
        report(msg, stack);
    });
})();
