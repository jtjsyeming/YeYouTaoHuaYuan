// C-75（D-36 / P-058）首页数据说明 + C-76（P-045 / P-042）e2e 取数口径：静态看守。
// C-76 的坑：secsOf = mi*60+s 漏小时，59:57→00:00 算出 -3597，红一次单跑又绿白烧 17 分钟。
// helpers.mjs 与 lt.spec.mjs 两处副本必须同步（后者历史原因自带一份，未改成 import）。
import { ft } from '../../runner/index.mjs';
import { readSrc } from '../../runner/static.mjs';

ft('FT-89', 'docs', '首页数据说明与e2e取数口径_改后仍同步', async (browser, ctx) => {
  const index = readSrc('jtjsym/jtjsym/Pages/Index.razor');
  const helpers = readSrc('tools/e2e/tests/helpers.mjs');
  const lt = readSrc('tools/e2e/tests/lt.spec.mjs');

  // H-018 起首页改成两句话：游戏数据在本机、连连看榜单在服务器上 —— 后半句是新增的事实，
  // 一并断言，免得为了过这条只留前半句、把"有服务端榜单"又抹掉。
  const wording = index.includes('游戏数据存在你自己的浏览器里') && index.includes('存在站点服务器上');
  const oldWordingGone = !index.includes('不存任何数据');
  // 取数必须覆盖全部进位位：两处都要有 d*86400 / h*3600，且不能退回 mi*60+s 的漏小时版
  const fullCarry = s => /\*\s*86400/.test(s) && /\*\s*3600/.test(s) && /\*\s*60/.test(s);
  const helpersFull = fullCarry(helpers);
  const ltFull = fullCarry(lt);
  const noShortCut = !/const\s+secsOf\s*=\s*p\s*=>\s*p\.mi\s*\*\s*60\s*\+\s*p\.s\b/.test(helpers)
    && !/const\s+secsOf\s*=\s*p\s*=>\s*p\.mi\s*\*\s*60\s*\+\s*p\.s\b/.test(lt);

  const pass = wording && oldWordingGone && helpersFull && ltFull && noShortCut;
  return {
    pass,
    expect: '首页如实说游戏数据在本机、连连看榜单在服务器上；两处计时取数都算上天数与小时，退回漏小时写法就被抓住',
    actual: { wording, oldWordingGone, helpersFull, ltFull, noShortCut },
  };
});
