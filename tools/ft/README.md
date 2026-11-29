# 自研功能测试（function test）

> 依据：`3测试报告/测试代码规范.md` v1.0（2026-11-08）。新增用例一律按该规范落到 `cases/<功能域>/`。

## 运行

前置：站点已启动（独立于调试实例，避免旧 IL）；`tools/e2e/node_modules` 已装（复用其中的 `@playwright/test`，不新增依赖）。

```bash
# 全量
node tools/ft/functiontest.mjs --base http://localhost:14082 --json tools/ft/results/full.json

# 定向：按编号 / 按功能域
node tools/ft/functiontest.mjs --base http://localhost:14082 --only FT-64,FT-65
node tools/ft/functiontest.mjs --base http://localhost:14082 --group woodfish
node tools/ft/functiontest.mjs --base http://localhost:14082 --group meta      # 元测试（台账/静态/CI/路由/套件资产）
```

判定四档：`pass` 符合预期 / `fail` 明确不符 / `observe` 需人工确认或偶发 / `info` 只登记事实。`--json` 产物写 `results/`，报告正文写文档根 `3测试报告/202611/`。

**退出码**（2026-11-25，《59》批三起）：红数 > 0 ⇒ `1`；用法错（`--only`/`--group` 选不到任何用例）或环境错（站点不可达）⇒ `2`；全绿 ⇒ `0`。`observe` / `info` **不参与**退出码 —— 与"不判红"口径一致，否则偶发项会让门禁变随机红。

## 目录

| 目录 | 职责 | 能否放用例 |
|---|---|---|
| `runner/` | 注册中心、浏览器辅助、静态读取、结果汇总、`visual.mjs`（像素取样 / 强制暗化 / 移动 context，D-39 新增） | 否 |
| `cases/<功能域>/` | 用例正文，一域一目录 | **是，且只能放这里** |
| `cases/<域>/lib*.mjs` | 域内共用 helper（`game2048/lib2048.mjs`、`lovetime/lib-time.mjs`、`woodfish/lib-muyu.mjs`）：域知识不进 `runner/`，但也不能两条用例各抄一份 | 否（不是 `.ft.mjs`，发现器不加载） |
| `fixtures/` | 视口档位、样本数据、常量 | 否 |
| `results/` | JSON / 日志产物 | 否 |
| `functiontest.mjs` | 唯一执行入口：**只剩注册中心接线 + 运行器，0 条用例**（C-84~C-91 起） | 否，禁止再追加 |

## 功能域登记表

| 目录 | 覆盖范围 | 状态 |
|---|---|---|
| `cases/game2048/` | 2048 存档、恢复窗口、内容闸、最高分、骨架化、键盘、伪分、独立实现回放 | **已启用**（FT-01~10、18~23、27~29、32、47、48、50、85） |
| `cases/tetris/` | 俄罗斯方块计时、难度、键盘、最高分与会话档、`<h1>` 后多视口布局、横屏四档 | **已启用**（FT-25、33、36、74、75） |
| `cases/lovetime/` | 恋爱计时日历年月天副行（三行秒数相位、320px、独立反算）、标签可见性 | **已启用**（FT-11、12、13、17、24、30、31） |
| `cases/calendar/` | 日历副行 —— **保留空域**：D-03 的日历副行实际落在 `loveTime` 页，旧用例全在 `lovetime/`，本域目前没有独立内容 | 预留（`FT-66` 的 `RESERVED_EMPTY` 之一） |
| `cases/woodfish/` | 电子木鱼飘字（键盘回退、零往返、生命周期、预渲染）、四向装饰、状态行文案、布局 | **已启用**（FT-56~62、64、65） |
| `cases/minesweeper/` | 扫雷最快时间切档、首点安全、会话恢复 | **已启用**（FT-67 ~ FT-69） |
| `cases/lianliankan/` | 连连看规则遮罩、每日盘、点错反馈、三次提示、消除瞬间图案、降级字牌、资源条目闸、两折可连、连线几何、FLIP 重排、像素可见性四象限 | **已启用**（FT-70 ~ FT-73、FT-79 ~ FT-82、FT-86 ~ FT-88、FT-90 ~ FT-93） |
| `cases/navigation/` | 全站导航、路由可达、参考答案折叠、移动端视口、10 档布局矩阵、控制台异常 | **已启用**（FT-35、41、49、76、77） |
| `cases/docs/` | 文档根、台账、CI、规范落地自检、文档引用与互引、报告归档、门禁跳过清零、首页文案与取数口径 | **已启用**（FT-38、39、40、42、43、44、45、66、78、83、84、89） |
| `cases/meta/` | **元测试**：路由与备案、源码静态巡检、CI 覆盖与治理、台账/提交同步、样式域、改动清单、套件自身资产（不是任何一局游戏） | **已启用**（FT-14/15/16/26/34/37/46/51/52/53/54/55/63） |

## 用例 ID 台账

| 区间 | 所在文件 | 说明 |
|---|---|---|
| FT-01 ~ FT-63 | `cases/<10 个域>/` | 历史全量用例（判定口径冻结）：**52 条**由 C-84~C-91 按域迁出根入口，另 11 条已于 C-83 迁入 `meta/`。根入口现为 0 条 |
| FT-64 ~ FT-66 | `cases/woodfish/*.ft.mjs`、`cases/docs/*.ft.mjs` | 2026-11-08 第 8 轮，首批按规范落地的用例 |
| FT-67 ~ FT-78 | `cases/minesweeper/`、`cases/lianliankan/`、`cases/tetris/`、`cases/navigation/`、`cases/docs/` | 2026-11-14 第 9 轮，覆盖 C-52~C-68 共 16 个提交的新功能 |
| FT-79 ~ FT-84 | `cases/lianliankan/`、`cases/docs/` | 2026-11-16 第 10 轮，覆盖 C-69~C-73 的门禁清零、消除跳变、降级字牌与资源条目闸 |
| FT-85 ~ FT-89 | `cases/game2048/`、`cases/lianliankan/`、`cases/docs/` | 2026-11-17 第 12 轮，覆盖 C-74~C-80 的最高分占位、两折可连、连线几何、FLIP 重排与取数口径 |
| FT-90 ~ FT-93 | `cases/lianliankan/` | 2026-11-18 D-33/D-39 漏测补位：首批像素级用例，亮/暗 × 有图/拦图四象限，直接采样屏幕像素判"图案是否真的画出来" |
| FT-01 ~ FT-63 中的 11 条 | `cases/meta/` | C-83（《49》批 C-1）：**不是新增，是迁移** —— FT-14/15/16/26/37/51/52/53/54/55/63 从根入口搬入第 10 个域，`group` 由批次名改为 `meta`；编号与判定口径一律不变 |

编号规则：全局唯一、只增不改不复用；新增从当前最大号 +1。`group` 必须等于所在功能域目录名，由 `runner/index.mjs` 的 `discoverCases()` 自动校验。

## 阶段状态

- 阶段 0（已完成）：目录骨架 + `runner/` + 共享注册中心 + `--group`；`functiontest.mjs` 改为自动发现 `cases/`。
- 阶段 1（已完成）：新增用例进分类目录；截至 2026-11-18 分类目录共 30 条（FT-64~93；FT-90~93 是 2026-11-18 D-39 像素补位，FT-90 曾在设计稿里预留给 z-index 看守但并入 FT-88，故此处真正落地从 90 起连续）。新增视觉类用例一律按规范 §5 C13 / §6.2 走像素证据 + 四象限 + 红检自证。
- 阶段 2（已完成，C-84~C-91）：旧 63 条按域迁出 —— C-83 先搬 11 条元测试进 `meta/`，C-84~C-91 再搬余 **52 条**（game2048 23 / lovetime 7 / woodfish 7 / docs 7 / tetris 3 / navigation 3 / meta 2）。**迁移前后全量 89 条 `id → kind` 逐条相同**（71 pass / 2 fail / 6 observe / 10 info，两条 fail 是"工作区未提交"的必然结果）。
- 阶段 3（已完成，同上）：`functiontest.mjs` 缩为纯入口（74 行：argv 解析 + `discoverCases` + 逐条执行 + 汇总），不再承载任何用例。

## 注意

- **2026-11-28（P-158）起本目录改名入库**：从 `Test/` 迁到 `tools/ft/`，`.gitignore` 只排除 `results/*`（跑批产物），
  因此 `git clean -xdf` 不再会连用例一起删；换机 clone 下来即可跑，不再需要 `git show 7a45c23:…` 取回历史版本。
- 入库的目的只有一个：**让 FT 进 CI**（`.github/workflows/tests.yml` 的两步 function test）。
  C-51（2026-11-08）「整目录不入库」的决定已被本次推翻。
- 判红先排除脚本自身问题（页面已关闭、Razor 实体编码、固定等待、跨调用取样），再登记产品缺陷。
