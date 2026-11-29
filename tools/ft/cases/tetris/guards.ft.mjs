// 俄罗斯方块守卫与工程静态（原「H / H-001」组，C-88 迁入）：暂停期难度守卫 + HTTPS 重定向
// 编号：FT-36
// 来源：2026-11-17 批 C 域迁移（C-84~C-91，《49》§3）。用例体逐字搬迁，只改两处：
//   group 由批次名改为所在域目录名（FT-66 要求）、BASE 常量改为 getBase()（--base 仍由根入口 setBase）。

import { ft } from '../../runner/index.mjs';
import { readSrc } from '../../runner/static.mjs';


ft('FT-36', 'tetris', 'H-001 暂停期难度守卫 + H-012 HTTPS 重定向归位（静态守卫）', async () => {
  const t = readSrc('jtjsym/jtjsym/Pages/MyPage/Tetris.razor');
  const p = readSrc('jtjsym/jtjsym/Program.cs');
  const slice = (s, from, len) => { const i = s.indexOf(from); return i < 0 ? '' : s.slice(i, i + len); };
  const devBlock = slice(p, 'if (!app.Environment.IsDevelopment())', 700);
  const facts = {
    pauseStopsDifficulty: /difficultyTimer\?\.Stop\(\)/.test(slice(t, 'void PauseGame', 700)),
    resumeStartsDifficulty: /difficultyTimer\?\.Start\(\)/.test(slice(t, 'void ResumeGame', 700)),
    increaseGuardHasPaused: /isPaused/.test(slice(t, 'private void IncreaseDifficulty', 400)),
    httpsInsideDevGuard: /UseHttpsRedirection\(\)/.test(devBlock),
    httpsOutsideDevGuard: (() => {
      const i = p.indexOf('UseHttpsRedirection()'); const b = p.indexOf('if (!app.Environment.IsDevelopment())');
      return i >= 0 && (b < 0 || i < b);
    })(),
    tris26TimeoutRaised: /test\.setTimeout\(\s*240_000/.test(readSrc('tools/e2e/tests/tris.spec.mjs')),
  };
  return {
    pass: facts.pauseStopsDifficulty && facts.resumeStartsDifficulty && facts.increaseGuardHasPaused
      && facts.httpsInsideDevGuard && !facts.httpsOutsideDevGuard && facts.tris26TimeoutRaised,
    expect: 'PauseGame 停难度计时器、ResumeGame 重启、IncreaseDifficulty 有 isPaused 守卫；UseHttpsRedirection 仅非开发环境启用；TRIS-26 解锁时同步抬超时',
    actual: { facts, runtimeNote: '14077 启动日志未再出现 "Failed to determine the https port"，H-012 的直接可观测证据' },
  };
});
