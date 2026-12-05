// 自研功能测试 · 相位（P-160 / 《67》v2.2 §3.6）
//
// 相位决定"在途"算不算红：
//   work      —— 日常开发/跑批。`pending` 不计红（台账还没轮到抄是正常的）。
//   precommit —— 提交前。`pending` 计红（要么回填台账，要么说明为什么在途）。
//   ci        —— 流水线。`pending` 计红，`degraded` 也计红（文档缺席不算通过）。
//
// ⚠ 本文件**不做 git 判断**：FT-78 自己用 `gitOut` 取 HEAD 与日期（判据与相位解耦，
//   这样 FT-78 的红检仍然是"改台账就红"，不需要先伪造相位）。

export const PHASES = ['work', 'precommit', 'ci'];

/** 从 argv 取 `--phase <值>`，缺省 work；非法值抛错（静默回落会把 ci 的严格性吞掉）。 */
export function detectPhase(argv) {
  const i = argv.indexOf('--phase');
  if (i < 0) return 'work';
  const v = argv[i + 1];
  if (!PHASES.includes(v)) {
    throw new Error(`--phase 只能是 ${PHASES.join(' / ')}，收到 "${v ?? '(缺值)'}"`);
  }
  return v;
}

/** 该相位下 `pending` 是否计红。 */
export const pendingIsRed = phase => phase === 'precommit' || phase === 'ci';

/** 该相位下 `degraded > 0` 是否计红（文档根缺席在 CI 上不算通过）。 */
export const degradedIsRed = phase => phase === 'ci';
