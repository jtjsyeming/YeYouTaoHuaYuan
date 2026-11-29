// 状态行取数样本：[文本, 期望行尾数字]。覆盖新旧文案与多位数边界。
export const WORDING_SAMPLES = [
  ['本次功德：0', 0],
  ['本次功德：10', 10],
  ['本次功德：105', 105],
  ['次数: 7', 7],
  ['本次功德：', -1],
];

// 2048 存档合法性边界档位（阶段 2 迁入 game2048 用例时使用）。
export const SCORE_CAPS = { maxReachable: 33792, fakeScore: 33790 };
