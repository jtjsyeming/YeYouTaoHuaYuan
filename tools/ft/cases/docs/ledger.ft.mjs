// 第 9 轮基线：两份台账与 HEAD 是否同步；顺带登记测试资产规模口径。
import { ft } from '../../runner/index.mjs';
import { readDoc, gitOut } from '../../runner/static.mjs';

ft('FT-78', 'docs', '台账_版本与HEAD_一致且无未提交占位', async (browser, ctx) => {
  const status = readDoc('1代码结构与更新记录/夜游桃花源网站技术栈与代码结构现状.md');
  const log = readDoc('1代码结构与更新记录/更新记录.md');
  const head = gitOut('rev-parse', '--short', 'HEAD');
  const version = /版本：(v\d+\.\d+)/.exec(status)?.[1] ?? null;
  // 只扫「日期条目的标题行」——commit 栏就在那里。旧写法 slice(6,60) 按行号切，
  // 文档一变长就把历史条目的正文扫进来：11-17 第 60 行那句「不写（未提交）」的说明
  // 被当成真占位，hashOk 却已是 true，自相矛盾的假红。标题行才是稳定锚：
  // 实测全部 27 条目标题都已回填、零个（未提交），正文里提这四个字的都是历史叙述。
  const entries = log.split('\n').filter(l => /^## \d{4}-\d{2}-\d{2}\s/.test(l));
  const top = entries.slice(0, 12).join('\n');
  const hashOk = !!head && top.includes(head);
  const pending = (top.match(/（未提交）/g) || []).length;
  // C-84：正则要认加粗 —— 文档里是 `自研 FT 套件（**89 条**`，旧写法 `（(\d+) 条` 永远取不到，
  // 字段长期为 null 的守卫等于没有守卫（FT-55 那边用的是同一处文本，已带 `\*\*`）。
  const ftCountInDoc = /自研 FT 套件（\*{0,2}(\d+) 条/.exec(status)?.[1] ?? null;
  const pass = !!version && hashOk && pending === 0 && head.length >= 7;
  return {
    pass,
    expect: '《现状》有版本号、《更新记录》顶部条目已回填当前 HEAD 的 hash、没有「（未提交）」占位',
    actual: {
      version, head, hashOk, pendingCount: pending, ftCountInDoc,
      note: 'ftCountInDoc 只登记不判：文档里的自研用例条数属历史口径，用于发现文档不同步（P-158 起 FT 已入库到 tools/ft，但该计数仍不设闸）',
    },
  };
});
