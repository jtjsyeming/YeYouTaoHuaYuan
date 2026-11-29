// 自研功能测试 · 共享注册中心
// 规范：3测试报告/测试代码规范.md §3（runner/ 只放机制）、§4（group 必须等于功能域目录名）
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** 全局唯一的用例注册表；旧入口 functiontest.mjs 与 cases/ 下的新用例共用同一份。 */
export const CASES = [];
/** discoverCases 收集到的命名/分组违规，供 cases/docs/ 的自检用例断言。 */
export const VIOLATIONS = [];
/** 已发现的用例文件绝对路径，供自检用例与报告核对。 */
export const DISCOVERED = [];

let baseUrl = 'http://localhost:14075';
export const setBase = u => { baseUrl = u; };
export const getBase = () => baseUrl;

/** 注册一条用例。签名与旧脚本保持一致：ft(id, group, name, fn)，fn(browser, ctx)。 */
export const ft = (id, group, name, fn) => CASES.push({ id, group, name, fn });

/** 递归加载 cases/ 下所有 *.ft.mjs；调用前必须先 setBase()。 */
export async function discoverCases(dir) {
  if (!fs.existsSync(dir)) return [];
  const files = [];
  const walk = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && e.name.endsWith('.ft.mjs')) files.push(p);
    }
  };
  walk(dir);
  files.sort();
  for (const f of files) {
    const before = CASES.length;
    await import(pathToFileURL(f).href);
    const added = CASES.slice(before);
    const expected = path.basename(path.dirname(f));
    for (const c of added) {
      if (c.group !== expected) {
        VIOLATIONS.push({ file: path.relative(dir, f), id: c.id, group: c.group, expected });
      }
    }
    DISCOVERED.push({ file: path.relative(dir, f), ids: added.map(c => c.id) });
  }
  return DISCOVERED;
}
