// 开跑自检的"记账"半边（P-176 / 《67》§3.6）。
//
// ⚠ **只落盘，不碰退出码。** 这是《67》v2.2 §F3 的核心结论：
//   Playwright 1.64.1 在 `lib/cli/testActions.js` 里跑完 `runAllTestsWithConfig` 之后，
//   会**显式**调 `gracefullyProcessExitDoNotHang(0/1)` —— reporter 的 `onEnd` 在这之后才被等，
//   所以 `process.exitCode = 3` 一定被 `processExit(0)` 盖掉，那条守卫**永远不触发**。
//   退出码只能由外层 `run-all.mjs` 自己判、自己退。
//
// 落盘位置：`os.tmpdir()`，不是 `E:/tmp/…`（v2.2 §F4：字面 'E:/tmp/x' 在 Linux 上会被当成
//   相对路径，在**工作目录**里建一个叫 `E:` 的目录，CI 与任何非 Windows 机器都会踩）。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** 默认路径（单独用 reporter 时）；run-all.mjs 会给每轮子进程注入 PW_COUNT_FILE 覆盖它。 */
export const COUNT_FILE = path.join(os.tmpdir(), 'jtjsym-pw-count.json');

/**
 * 本轮真正落盘的位置。⚠ 不能固定一个文件：并发/先后两轮跑批会互相读到对方的记账
 * （实测：长跑用 --reporter=line 覆盖了配置里的 reporter，结果读到了另一轮短跑的 1/1，
 * 把 228 条的长跑报成"计划 1 条"）。由 run-all 每轮注入独立路径，Reporter 侧只读 env。
 */
export const countFile = () => process.env.PW_COUNT_FILE || COUNT_FILE;

export default class CountReporter {
  onBegin(config, suite) {
    // allTests() 是所有项目 + 所有文件的计划总数，已按 grepInvert / testMatch 过滤过。
    try {
      this.total = suite.allTests().length;
    } catch {
      this.total = -1; // 拿不到就记 -1：run-all 只认 total > 0，不会把"不知道"当成"跑过了"
    }
    this.seen = 0;
  }

  onTestEnd(test, result) {
    this.seen++;
    // P-176 §5.4 失败归因：只有带时间戳的失败列表才能和"站点中断区间"求交。
    // 只记 expected=unexpected 的真失败；skipped/flaky 重试成功的不算。
    if (result.status === 'failed') {
      this.failures ??= [];
      this.failures.push({ title: test.title, at: Date.now() });
    }
  }

  onEnd() {
    try {
      fs.writeFileSync(
        countFile(),
        JSON.stringify({
          pid: process.pid,
          total: this.total,
          seen: this.seen,
          failures: this.failures ?? [],
          at: new Date().toISOString(),
        }),
        'utf8',
      );
    } catch {
      /* 写不进去就别让跑批因此变红：run-all 读到"没有文件"会按"未验证"处理 */
    }
  }
}
