# AGENTS.md

给接手这个仓库的 coding agent 看的操作说明。**架构铁律在 `docs/ARCHITECTURE.md`，本文件只讲怎么干活。改代码前两个都读。**

## 项目

中国象棋单页应用，浏览器里人机对战 / 双人对弈，AI 搜索跑在 Web Worker 里。
TypeScript + Svelte 5 + Vite，Bun workspace 单仓，部署在 GitHub Pages：
https://sinuxlee.github.io/jschess/

2025 年已从旧的单文件 `js/*.js` 重写为 `packages/*`，旧代码与 `legacy/` 均已删除，
不要在历史提交里往回捞。

## 命令

Bun 版本锁在 `package.json` 的 `packageManager`（1.3.x），CI 从同一处读取；
Node 版本是 26（`.nvmrc` / `engines`），只给编辑器和工具链用，构建与测试都跑在 Bun 上。

```bash
bun install                 # 装依赖，会校验 bun.lock
bun run dev                 # 本地开发 → http://localhost:5173/jschess/

# 质量门禁（CI 与发版跑的是同一条脚本）
bun run verify              # 边界 → 格式 → lint → 类型 → 覆盖率 → 构建，全量
bun run verify:fast         # 同上但跳过覆盖率与构建，改代码时高频用

# 单项
bun run test                # vitest 全量（各包自己的 config）
bun run test:coverage       # 全仓覆盖率统计，阈值 80%
bun run test:watch          # 监听模式，按改动重跑
bun run lint                # eslint
bun run lint:fix            # eslint --fix
bun run typecheck           # tsc + svelte-check
bun run format              # prettier 写入
bun run format:check        # prettier 只检查
bun run check:boundaries    # 包边界检查
bun run build               # 产出 packages/app/dist

# 棋力相关的两条（不进 CI，本地按需跑）
bun run --cwd packages/ai bench   # 固定局面 × 固定预算，输出深度/节点/NPS
bun run --cwd tools/match match --games 100 --millis 300   # 新版 vs 冻结基线，给出得分率与 Elo
```

提交前跑 `bun run verify:fast`，推 tag 前跑 `bun run verify`。
改过依赖必须提交 `bun.lock`，否则 CI 的 `--frozen-lockfile` 直接失败。

## 代码放哪

| 要加的东西              | 位置                                               |
| ----------------------- | -------------------------------------------------- |
| 棋盘规则、FEN、评估     | `packages/engine/src/rules/`                       |
| 搜索、置换表、开局库    | `packages/ai/src/search/`、`packages/ai/src/book/` |
| 对局状态、事件、AI 协议 | `packages/game/src/`                               |
| UI 组件                 | `packages/app/src/lib/`                            |
| Worker 入口             | `packages/app/src/workers/`                        |

测试文件与被测文件同目录，命名 `*.test.ts`。引擎改动优先补 perft、FEN 往返、
Zobrist golden 这类可回归断言，别只写"走一步不报错"。

## 测试与覆盖率

- 逻辑层（engine / ai / game）是纯函数，直接断言输入输出，不 mock 引擎内部。
- 组件用 `@testing-library/svelte` + jsdom；`packages/app/src/test-utils/` 里有
  可编程的 `ScriptedTransport`（假 AI 传输层）和浏览器 API 垫片，别再自己搭一套。
- 组件测试不需要真实样式，`packages/app/vitest.config.ts` 关掉了 preprocess，
  并内联了 `@testing-library/svelte`；这两项动了会因为 rune / vite 环境直接报错。
- 覆盖率阈值卡在 80%（statements / branches / functions / lines），配置在
  `vitest.coverage.config.ts`。不统计：`*.test.ts`、`test-utils/`、`index.ts`
  （纯 re-export）、`main.ts`（启动引导）。
- 测试用的固定数据放各包的 `src/test-utils/`（如 `ai/src/test-utils/positions.ts`
  的中残局样本），**不要**再建 `__fixtures__` 目录、也不要从包入口导出——
  以前那份放在 engine 并被 `export *` 带进运行时包里，纯属多带一份数据。
- 根配置用 `test.projects` 聚合四个包，**没有** `vitest.workspace.ts`
  （vitest 5 不再读它）。新增包要同时加进 `projects`，否则根 `test:coverage` 跑不到它。
- vitest 5 的 v8 覆盖率不再重复统计 svelte 编译产物，语句总数比 3.x 少约三分之一，
  别拿新旧百分比直接对比。
- 新增业务代码必须带测试；覆盖率掉了先补测试，不要下调阈值。
- 棋力改动要能量化：先 `bun run --cwd packages/ai bench` 看深度/节点数，再
  `bun run --cwd tools/match match --games 100` 看得分率。**只报「跑得更快」不算数**，
  要报「同预算下深度 +N」或「对基线得分率 ≥55%」。
- `tools/match/src/baseline/` 是 v0.7.1 搜索的**冻结快照**，只用来做对比基准。
  任何棋力改动都不要去改它，否则以后所有对比都失去意义。
- 棋力改动要能量化：先 `bun run --cwd packages/ai bench` 看深度/节点数，再
  `bun run --cwd tools/match match --games 100` 看得分率。**只报「跑得更快」不算数**，
  要报「同预算下深度 +N」或「对基线得分率 ≥55%」。
- `tools/match/src/baseline/` 是 v0.7.1 搜索的**冻结快照**，只用来做对比基准。
  任何棋力改动都不要去改它，否则以后所有对比都失去意义。
- 交互回归（多视口、真实点击、截图）用 Playwright 手动跑，不在 CI 里，因为它依赖浏览器环境。

## 部署

- Pages 的 source 是 **GitHub Actions**，不是 `master` 分支根目录。仓库根目录没有
  `index.html`，把 source 改回 "Deploy from a branch" 会 404。
- 发版：推 tag `vX.Y.Z`。`.github/workflows/deploy.yml` 依次跑边界检查、类型检查、
  测试、构建，然后发布 `packages/app/dist`。失败可在 Actions 页面手动
  `workflow_dispatch` 重发。
- `packages/app/vite.config.ts` 的 `base: '/jschess/'` 由 Pages 子路径决定，改成 `/`
  线上静态资源全 404。
- `v*` tag 已在 `github-pages` 环境的部署白名单里，重建环境规则时别漏。
- 依赖更新由 `.github/dependabot.yml` 走 `bun` 生态，小版本/补丁与**大版本各合成一个 PR**。
  **别改回 `npm`**：npm 生态不认 `bun.lock`，生成的 PR 过不了 `--frozen-lockfile`。
  合并依赖 PR 后本地要 `bun install` 再提交 lockfile；`prettier` 升级常连带格式变化，
  CI 报的 `format:check` 是真问题，`bun run format` 即可。
  `typescript` 的 major 已被 ignore：TS 7 会让 svelte-check 4.7 崩（`ts6.js` 里
  `undefined.newLine`），等它支持了再解禁。

## 文档同步（硬性）

同一次提交里把相关文档改掉，不要留"下次补"：

| 改了什么                    | 同步哪里                                       |
| --------------------------- | ---------------------------------------------- |
| 包职责、依赖方向、新增包    | `docs/ARCHITECTURE.md`                         |
| 命令、工具链、Bun/Node 版本 | 本文件「命令」、`readme.md`                    |
| 部署流程、CI、质量门禁      | 本文件「部署」「测试与覆盖率」、`readme.md`    |
| 用户可见功能                | `readme.md`                                    |
| 玩家可见文案                | `packages/app/src/copy.ts` + `docs/UX-COPY.md` |
| 重大取舍（为什么这么分层）  | `docs/ARCHITECTURE.md` 补一节                  |

`readme.md` 面向使用者，本文件面向改代码的人，`docs/ARCHITECTURE.md` 面向架构约束。
三者不互相复制内容。

## Git

- Conventional Commits：`feat(engine): ...`、`fix(app): ...`、`docs: ...`。
- 一个提交只做一件事，重构与功能不混。
- 功能分支 `feature/<主题>`，合回 `master` 后删除。
- `master` 有保护但未强制 PR 评审，本地验证通过即可推。

## 已知坑

- `bun.lock` 与 `package.json` 不同步 → CI `--frozen-lockfile` 失败。
- 棋盘坐标系固定 521×577（`Board.svelte` 的 `BOARD_W/BOARD_H`），组件用 ResizeObserver
  量卡片尺寸后 `transform: scale()` 等比缩放，上限 1.37；改布局别动这两个常量和
  `public/images/*.gif` 的实际尺寸。
- 响应式断点只有一个：`app.css` 里的 900px。桌面三栏（棋谱 / 棋盘 / 菜单）；
  窄屏是另一套交互：顶部 `StatusBar`、可折叠 `MoveList`、固定底部 `ActionBar`、
  设置走 `Controls` 的底部抽屉（`open` / `onClose`，由 App 传）。
  改样式后至少在这两种宽度下各看一眼。
- 棋盘卡片的高度来自 CSS（`height:100%` + `max-height` / `aspect-ratio`），
  不要用 JS 去设它的尺寸，否则会触发 ResizeObserver 的循环。
- Svelte 5 的 `$state(store.state.x)` 只捕获初始值，要双向同步得配 `$effect` +
  `store.subscribe`，`Controls.svelte` 是现成范例。
- 玩家可见文案统一在 `packages/app/src/copy.ts`，组件不写死中文；带变量的句子用
  `fmt()`，有分支的用 helper（`resultCopy` / `illegalText` / `checkText` …）。
  文案与 `docs/UX-COPY.md` 同一次提交一起改，别只改一边。
- `engine`、`ai` 是纯逻辑，不许碰 `window`/`document`/`localStorage`，边界脚本会拦。
- 开局库的键是 **`zobristLock >>> 1`**（校验锁的无符号 31 位），不是 zobristKey。
  早期 JS 的 `position.bookMove()` 就是这么查的，迁移时写错字段导致 12081 条一条都
  命不中；`ai/src/book/probe.test.ts` 里留了回归。改 zobrist 生成会连带打空整本库。
- `packages/ai/src/index.ts` 必须写 `export * from './book/index'`：目录旁边就是
  `book.json`，写成 `'./book'` 会被解析器优先当成那个 JSON，开局库导出整包消失
  （Vite/Rollup 都这样，表现为 build 报 "probeBook is not exported"）。
- 开局库只在前 16 手启用（worker 里的 `BOOK_MAX_PLIES`），步数由 `AIRequest.plies`
  带过来——worker 只有 FEN，而 `toFen` 的计数器是写死的，数不出步数。
  没有这个上限，双方照库走可能绕进重复局面（worker 拿不到历史，做不了 repStatus）。
- 终局判定集中在 `engine/rules/outcome.ts`（将死 / 困毙 / 长将 / 重复和棋）。
  `GameStore.isOver` 为 true 后 `shouldAIMove()` 与 `applyHumanMove` 都拒绝，
  悔棋/跳步清除。新增终局类型要同时改 `adjudicate` 与 `Toast.svelte` 的文案。
- 评估分三层：子力+位置表（免费）、结构项（读 `pieceCount`/`crossedPawns`，O(1)）、
  王安全（扫将帅周围，贵）。**贵的部分必须走懒评价**（`evaluate(pos, alpha, beta)` 传窗口），
  否则会退回到「为了算位置项而少算一层」的老路。给 `evaluate` 加新项时，
  先问「能不能用增量计数表达」。
- **排序里不要用 SEE**：实测占搜索总耗时 38.5%，换来的排序质量补不回开销；
  pure MVV-LVA 能让中局 1 秒从 d9 涨到 d11。qsearch 用 delta 剪枝兜底。
- `generateEvasions` 的落点许可表必须包含**炮架的来源格**：挪走炮架同样解将，
  漏了会把「有解」判成将死（`movegen.test.ts` 有 150 个局面的逐一比对）。
- LMP 放在 `makeMove` **之前**判断：省一次走子/回退；代价是会把「将军的安静着法」
  也算进配额，所以只在 `depth <= 2` 用。futility 必须在 `searched > 0` 之后才生效，
  否则一个节点可能一步都不搜、被当成将死。
- LMR 不要 reduce **将军的安静着法**（`pos.inCheck()` 在 makeMove 后是免费的）。
  象棋的杀法几乎都藏在将军里，减深会直接漏杀。
- 置换表跨搜索复用（按「代」淘汰），但**搜索被中止时整表清掉**：中止子树的分值
  不可信，留着会污染下一步。`Search` 实例跨回合复用，`searchMain` 开头必须把
  `bestMove` 清零，否则「本回合一层都没跑完」时会返回上一步的棋（可能非法）。
- 复盘是 `GameStore` 的一个态（`enterReview` / `reviewTo` / `exitReview`）：`_history`
  是完整记录、`_plies` 是游标，`reviewTo` 从起点重放，**不能**把记录截断——
  否则往回翻一步就把后面的棋砍了。复盘期间 `isOver` 仍为 true（落子/AI/悔棋全拒绝），
  非复盘的 `jumpToPly` 才会截断。新加复盘相关 UI 时记得窄屏底栏要收起。
- 结算卡「已关闭」只能用 `gameOver` 事件重置：`plies` 一变化就重置会让复盘翻页把卡片
  弹回来；比较 `snap.outcome` 的引用也不行，`snap` 是 `$state` 代理，`===` 不稳。
- 记谱必须用「走这步之前」的局面算（`chineseMove(pos, mv)`），前/后取决于同线
  还有没有同名子；算完存进 `state.notations`，UI 不要再自己拼字符串。
- 存档两个 key：`jschess:settings` / `jschess:game`（见 `app/persist.ts`）。
  恢复用 `store.replay()`，它发的是 `restored` 而不是 `restart`——别让恢复触发
  「新开一局」音效或清空局面。
- 结算卡层级 10000，必须高于浮层提示（9999）：终局那一手若是将军，
  「将军！」会正好压在卡片中央。
- 新手引导（`Guide.svelte`）只认 `jschess:guide` 的 `seen`，**首屏就写**，不等玩家走完；
  步骤由 App 订阅 `select` → `moveApplied` 推进，`guideArmed` 保证不是 AI 的首手
  把引导直接推到第 3 步。别在 `restart` 里重置它；它是棋盘上方的一行（同续局条），
  不要改成浮层——桌面棋盘顶着高度，浮动卡片会盖住玩家自己的棋子。
- 走子动画：棋子**先渲染在终点**，再用 `transform: translate3d` 从起点推入，
  时长与缓动在 `lib/move-animation.ts`（220–360ms，按格数递增）。
  别改回 `setTimeout` 固定步数循环，也别用 `left/top` 做位移——每帧重排，
  手机端会掉帧；连续两步靠 `animToken` 让新动画接管旧的。
