// 视口档位：布局类用例共用，避免每个用例各写一份魔法数字。
export const VIEWPORTS = [
  { name: '320×568', width: 320, height: 568 },
  { name: '375×667', width: 375, height: 667 },
  { name: '1400×1000', width: 1400, height: 1000 },
];

export const DEFAULT_VIEWPORT = { width: 1400, height: 1000 };
