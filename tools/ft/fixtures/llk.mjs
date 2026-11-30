// 连连看（H-014 / H-015）浏览器侧键名与「已看过规则」预置样本。
// 规范 §3：常量放 fixtures/，用例不复制魔法字符串。
export const LLK_KEYS = {
  seen: 'jtjsym.llk.rulesSeen',
  best: 'jtjsym.llk.best',
  session: 'jtjsym.llk.session',
};

/** 预置后首访规则遮罩不再出现（等价 helpers.openLlk() 的口径）。 */
export const LLK_SEEN = { [LLK_KEYS.seen]: '1' };

/**
 * 每日盘基本不变式（H-023 / v2.7）。
 *
 * v1.x 是「8 行 × 6 列 = 48 格、24 种头像各 2 张」。v2.7 起盘面固定 20 × 16 = 320 个**格位**，
 * 但一局只有 128~130 个**方块** —— 形状靠"哪些格位铺了方块"拼出来，另有 2~40 个黑块与大片空位。
 * 所以「格位数」与「方块数」是两个量：
 * - `cells` 恒 320（`LianliankanCore.CellCount`），断言可以写死；
 * - `perFaceMin/Max` 是**区间**，不能写死 2 —— 24 张脸按对均分（64 对 ⇒ 16 张 3 对 + 8 张 2 对 = 6/4 张）。
 *   写死具体组合等于把"今天这张点阵"钉进测试，改图必红而红得没意义。
 */
export const LLK_BOARD = { cells: 320, kinds: 24, perFaceMin: 4, perFaceMax: 10 };

/** 会话档键（sessionStorage）——与 LianliankanCore / e2e helpers 同口径。 */
export const LLK_SESSION = 'jtjsym.llk.session';

/** 期号：北京时间（UTC+8）的 yyyyMMdd，与 LianliankanCore.IssueFor 同口径。 */
export const llkTodayIssue = () => {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return Number(d.toISOString().slice(0, 10).replace(/-/g, ''));
};

/** 造一份只剩指定块的盘（其余全 0）。每种头像的张数必须偶数，否则被「成对闸」整档丢弃。 */
export const llkCellsWith = (entries, size = LLK_BOARD.cells) => {
  const cells = new Array(size).fill(0);
  for (const [i, face] of entries) cells[i] = face;
  return cells;
};

/** 一份可直接写进 sessionStorage 的会话档。 */
export const llkSessionPayload = (cells, elapsed = 5) =>
  JSON.stringify({ v: 1, issue: llkTodayIssue(), cells, elapsedSec: elapsed });
