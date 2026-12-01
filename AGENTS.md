# AGENTS.md

面向接手本仓库的 coding agent（以及未来的自己）。**改代码前先读完本文件**，它描述的是"哪些事必须按这个方式来"。

## 1. 这是什么

中国象棋（象棋）单页应用。浏览器里人机对战 / 双人对弈，象棋搜索跑在 Web Worker 里，不阻塞主线程。

- 语言：TypeScript（严格模式）+ Svelte 5
- 构建：Vite；包管理与脚本：Bun workspace（monorepo）
- 部署：GitHub Pages，地址 https://sinuxlee.github.io/jschess/
- 历史：2025 年从单文件 `js/*.js` 重写为 `packages/*` 单仓架构，`legacy/` 已删除，**不要再从 git 历史里往回捞旧代码**

## 2. 目录与职责

```
packages/engine   规则内核：棋盘/走法生成/FEN/Zobrist/子力表。纯函数，无 DOM、无网络
packages/ai       alpha-beta 搜索 + 置换表 + 开局库(book.json)。只在 Worker 里跑
packages/game     对局编排：GameStore 状态机、事件总线、AI 传输协议(AITransport)
packages/app      Svelte 5 + Vite 前端；Worker 入口、音效、UI 组件
tools/headless-battle   无头自对弈脚本/测试，用来验证引擎不崩
scripts/check-boundaries.sh   包边界静态检查（CI 门禁）
docs/ARCHITECTURE.md          架构与铁律的权威说明
```

依赖方向单向：`app → game → ai → engine`。

## 3. 环境与命令

需要 Bun（版本见 `.nvmrc` / CI 用 1.3.13）。

```bash
bun install                            # 装依赖（会校验 bun.lock）
bun install --frozen-lockfile          # CI 用；本地改依赖后务必提交 bun.lock
bun run dev                            # 开发服务器（packages/app）
bun run typecheck                      # 全包 tsc / svelte-check
bun run test                           # 全包 vitest
bun run lint                           # eslint
bun run format                         # prettier 写入
bun run check:boundaries               # 包边界检查
bun run build                          # 产物在 packages/app/dist
```

**提交前至少跑：`bun run check:boundaries && bun run typecheck && bun run test`**。CI 就是这么卡的，跑不过推上去也是红的。

## 4. 架构建制（违反即返工）

完整版见 `docs/ARCHITECTURE.md`，最容易踩的四条：

1. **依赖只能向下**。`engine` 不许 import 任何兄弟包或 DOM；`game` 不许 import `@jschess/ai`，也不许出现 Svelte runes（`$state/$derived/$effect/$props`）；`app` 只允许在 `packages/app/src/workers/` 里 import `@jschess/ai`（否则搜索器会进主 bundle，Worker 就白拆了）。
   新增跨包 import 前先想清楚方向，改完跑 `bun run check:boundaries`。
2. **Worker 边界只传纯数据**。`AITransport` 上只走 `string | number | boolean | 纯对象`，`Position` 类实例绝不过界，要传就传 FEN 或 `PositionSnapshot`。
3. **`game` 层用 `EventTarget` 做响应式**，不引入 Svelte runes、不引入 signals 库，保持框架无关。
4. **音效由事件驱动**。`GameStore` 发 `move/capture/check/mate` 等事件，`app/audio-player.ts` 订阅播放；静音 = 取消订阅。

新增文件放对目录：引擎规则进 `engine/src/rules/`，搜索进 `ai/src/search/`，对局状态进 `game/src/`，UI 组件进 `app/src/lib/`。测试文件与被测文件同目录，命名 `*.test.ts`。

## 5. 测试

- 每个包独立 `vitest.config.ts`，由 `vitest.workspace.ts` 聚合。
- 引擎改动优先加 `perft` / FEN 往返 / Zobrist golden 这类可回归的断言，别只写"走一步不报错"。
- 动到开局库要保证 `book.json` 与旧 `BOOK_DAT` 的一致性测试仍绿。
- 无头自对弈测试较慢（数秒），但它能抓出状态机死锁，别随手 skip。

## 6. 部署与 GitHub Pages（重要）

- **Pages 的 source 已切到 "GitHub Actions"，不是 `master` 分支根目录。** 仓库根目录没有 `index.html` 了，把 source 改回 "Deploy from a branch" 会直接 404。
- 部署流程：打 tag `vX.Y.Z` 推送 → `.github/workflows/deploy.yml` 会依次跑边界检查、类型检查、测试、构建，然后发布 `packages/app/dist`。也可在 Actions 页面手动 `workflow_dispatch` 重发。
- `packages/app/vite.config.ts` 里 `base: '/jschess/'` 是 Pages 子路径决定的，**不要改成 `/`**，否则线上静态资源全 404。本地 `bun run dev` 也走这个 base，访问 http://localhost:5173/jschess/。
- 发布前本地先 `bun run build` 确认产物正常。

## 7. 文档同步（硬性要求）

改动与以下文件有关时，**同一次提交里把文档一起改**，不要留"下次补"：

| 改了什么 | 要同步的文件 |
|---|---|
| 包职责 / 依赖方向 / 新增包 | `docs/ARCHITECTURE.md`、本文件第 2 节 |
| 命令、脚本、工具链、依赖版本要求 | 本文件第 3 节、`readme.md` |
| 部署方式、Pages 配置、CI 流程 | 本文件第 6 节、`readme.md` 的 Deploy 段 |
| 用户可见功能（模式、让子、水平、交互） | `readme.md` |
| 重大设计取舍 | 在 `docs/superpowers/specs/` 补一份说明 |

`readme.md` 是给使用者的（做什么、怎么跑），本文件是给 agent 的（怎么改、不能碰什么）。两者定位不同，别互相替代。

## 8. Git 约定

- 提交信息用 Conventional Commits：`feat(engine): ...` / `fix(app): ...` / `refactor(game): ...` / `docs: ...` / `test: ...`。
- 一个提交只做一件事；重构与功能改动不要混在一起。
- 分支：功能分支 `feature/<主题>`，合并回 `master` 后删掉，避免长期分叉。
- `master` 受保护但没有强制 PR 评审，本地验证通过即可推。

## 9. 已知坑

- `bun.lock` 与 `package.json` 不同步时，CI 的 `--frozen-lockfile` 会直接失败。改依赖后本地跑一次 `bun install` 并提交锁文件。
- 棋盘坐标与素材尺寸是硬编码还原的（521×577），改布局时同时核对 `Board.svelte` 的坐标换算和 `public/images/*.gif` 的实际尺寸。
- Svelte 5 `$state(store.state.x)` 只会捕获初始值，需要双向同步时要配 `$effect` + `store.subscribe`（`Controls.svelte` 是现成范例）。
- 引擎、AI 都是纯逻辑，禁止为了图方便在 `engine`/`ai` 里读 `window`、`document`、`localStorage`——边界脚本会拦。
