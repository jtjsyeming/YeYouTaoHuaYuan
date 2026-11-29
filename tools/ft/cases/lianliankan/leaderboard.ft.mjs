// H-018：服务端榜单的两条静态守卫（FT-94 / FT-95）。
// 放在 `lianliankan` 域而不是 `meta`：它们守的是连连看这一个功能的实现边界，
// 不是"工程本身"（对比 `meta/` 的定位，见《49》§3.2）。
import { ft } from '../../runner/index.mjs';
import { readSrc, existsDoc, readDoc } from '../../runner/static.mjs';

// 剥掉行注释与块注释 —— 静态判据被注释满足是本仓库反复踩过的假绿（《50》§4.2）。
const stripComments = src => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .split('\n')
  .map(l => l.replace(/\/\/.*$/, ''))
  .join('\n');

/** 从 `signature` 出现处开始，按花括号配对取出方法体（含签名）。找不到返回空串。 */
const methodBody = (src, signature) => {
  const at = src.indexOf(signature);
  if (at < 0) return '';
  const open = src.indexOf('{', at);
  if (open < 0) return '';
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(at, i + 1);
    }
  }
  return '';
};

const WRITE_CALLS = /CreateDirectory|File\.Write|File\.Move|File\.Delete|Directory\.Delete/;

ft('FT-94', 'lianliankan', '榜单读路径不写盘且写路径确实建目录（H-018 / C-94）', async () => {
  const raw = readSrc('jtjsym/jtjsym/Services/LianliankanLeaderboard.cs');
  const src = stripComments(raw);

  const get = methodBody(src, 'public async Task<LlkRecord?> GetAsync');
  const range = methodBody(src, 'public async Task<IReadOnlyDictionary<int, LlkRecord>> GetRangeAsync');
  const load = methodBody(src, 'private async Task<Dictionary<int, LlkRecord>> LoadAsync');
  const submit = methodBody(src, 'public async Task<LlkRecord?> SubmitAsync');
  const save = methodBody(src, 'private async Task SaveAsync');
  const probe = methodBody(src, 'public async Task<LlkStorageProbe> EnsureWritableAsync');

  // ① 先证明"取到了方法体"：取不到时下面三条会被空串静默满足 —— 这正是静态判据最常见的假绿。
  const found = [get, range, load, submit, save, probe].map(b => b.length > 0);
  const reads = { GetAsync: get, GetRangeAsync: range, LoadAsync: load };
  const writesInRead = Object.entries(reads).filter(([, body]) => WRITE_CALLS.test(body)).map(([k]) => k);

  // ② 正面锚：写路径必须**仍然**建目录（跑批中途目录会被清，只在构造时建会得到一条查不出原因的假红）
  const saveCreates = /Directory\.CreateDirectory\s*\(\s*_dir\s*\)/.test(save);
  // ③ 正面锚：SubmitAsync 必须真的走 SaveAsync（否则"读路径干净"可以靠"根本没人写"达成）
  const submitSaves = /SaveAsync\s*\(/.test(submit);
  // ④ 正面锚（D-40）：自检**必须真试写**。"只建目录"是不够的 —— 对已存在目录它幂等不抛，
  //    权限不足要等到写文件才炸（实测），只看建目录的自检会把权限故障报成"健康"。
  const probeWrites = /Directory\.CreateDirectory\s*\(\s*_dir\s*\)/.test(probe)
    && /File\.WriteAllTextAsync\s*\(/.test(probe);

  return {
    pass: found.every(Boolean) && writesInRead.length === 0 && saveCreates && submitSaves && probeWrites,
    expect: 'GetAsync / GetRangeAsync / LoadAsync 的方法体（剥注释后）不含任何写盘调用；'
      + 'SaveAsync 里有 Directory.CreateDirectory(_dir)，SubmitAsync 里调 SaveAsync；'
      + 'EnsureWritableAsync 里既有 CreateDirectory 也有 File.WriteAllTextAsync（只建目录不算自检）',
    actual: {
      found,
      writesInRead,
      saveCreates,
      submitSaves,
      probeWrites,
      loadHasFileExists: /File\.Exists\s*\(/.test(load),
    },
  };
});

ft('FT-95', 'lianliankan', '对外文案已改口：不再宣称"无服务端持久化"（H-018 / C-95）', async () => {
  const readme = readSrc('README.md');
  const index = readSrc('jtjsym/jtjsym/Pages/Index.razor');

  // 文档根在仓库外，换机就可能没有 ⇒ **缺席时降级放行**（硬判等于只有原作者机器能过）。
  const docRel = '1代码结构与更新记录/夜游桃花源网站技术栈与代码结构现状.md';
  const hasDoc = existsDoc(docRel);
  const status = hasDoc ? readDoc(docRel) : '';

  const readmeSaysNoPersist = /无服务端持久化/.test(readme);
  const indexSaysBrowserOnly = /只存在你自己的浏览器里/.test(index);
  // 正面锚：README 必须**指得出**那份文件落在哪（改口不是删一句话，而是换成正确的话）
  const readmeNamesFile = /llk-records\.json|llk-data/.test(readme);
  // 文档侧同样是正面锚，不是"有没有那句老话"—— 老话可能只是换个说法还在
  const docMentions = hasDoc ? /llk-records\.json/.test(status) : true;

  return {
    pass: !readmeSaysNoPersist && !indexSaysBrowserOnly && readmeNamesFile && docMentions,
    expect: 'README 不再写"无服务端持久化"且指明了 llk-data / llk-records.json；'
      + '首页简介不再说"数据只存在你自己的浏览器里"；《现状》提到 llk-records.json（文档根缺席时放行）',
    actual: { readmeSaysNoPersist, indexSaysBrowserOnly, readmeNamesFile, docMentions, hasDoc },
  };
});

ft('FT-96', 'lianliankan', '提交失败不再静默、自检只走显式触发（D-40 / C-97 / C-98）', async () => {
  const page = stripComments(readSrc('jtjsym/jtjsym/Pages/MyPage/LianLianKan.razor'));
  const cal = stripComments(readSrc('jtjsym/jtjsym/Pages/MyPage/LlkCalendar.razor'));
  const copy = stripComments(readSrc('jtjsym/jtjsym/Services/LlkCopy.cs'));

  const submitBody = methodBody(page, 'private async Task OnSubmitNameClicked');

  // ① 失败分支必须走常量文案（不是硬编码、也不是"什么都不做"）
  const failsWithCopy = /LlkCopy\.SubmitFailedLocal/.test(submitBody);
  // ② 文案必须**真的渲染**出来：只赋值不渲染，就是换了个地方继续静默
  const rendersError = /class="llk-name-error"[^>]*>\s*@submitError/.test(page);
  // ③ 三处文案都在同一个文件里（C-59：文案散着写付过代价）
  const copyHasAll = /SubmitFailedLocal/.test(copy) && /NotFaster/.test(copy) && /BoardUnavailableFor/.test(copy);
  // ④ 自检只能**显式触发**：日历页里 EnsureWritableAsync 必须出现在 `HasDiag` 判断之后。
  //    挂在渲染路径上就把"纯读页面"变成写页面，U13-6（读路径不写盘）当场变红。
  const probeAt = cal.indexOf('EnsureWritableAsync');
  const diagAt = cal.indexOf('HasDiag(Nav.Uri)');
  const probeExplicitOnly = probeAt > 0 && diagAt > 0 && probeAt > diagAt;
  // ⑤ 徽标读的是进程内结论（上次写入/自检的失败），不是每次渲染都试写
  const badgeFromProbe = /Board\.LastProbe is \{ Ok: false \}/.test(cal);

  return {
    pass: submitBody.length > 0 && failsWithCopy && rendersError && copyHasAll && probeExplicitOnly && badgeFromProbe,
    expect: 'OnSubmitNameClicked 的失败分支用 LlkCopy.SubmitFailedLocal，且模板里把 @submitError 渲染成 .llk-name-error；'
      + 'LlkCopy 三个常量齐；LlkCalendar 的 EnsureWritableAsync 只在 HasDiag 之后调用；徽标读 Board.LastProbe',
    actual: {
      submitBodyFound: submitBody.length > 0,
      failsWithCopy,
      rendersError,
      copyHasAll,
      probeAt,
      diagAt,
      probeExplicitOnly,
      badgeFromProbe,
    },
  };
});
