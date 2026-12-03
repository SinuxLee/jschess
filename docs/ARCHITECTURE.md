# JSChess Architecture

## Packages

```
app ─► game ─► ai ─► engine
```

| Package           | Single question it answers                                 | DOM? | Framework? |
| ----------------- | ---------------------------------------------------------- | ---- | ---------- |
| `@jschess/engine` | "What are the legal moves? How is this position valued?"   | no   | no         |
| `@jschess/ai`     | "Given a position, what's the best move?"                  | no   | no         |
| `@jschess/game`   | "How is a match played — state, history, AI coordination?" | no   | no         |
| `@jschess/app`    | "How does the user see and interact with the game?"        | yes  | Svelte 5   |

## Inviolable Rules

1. **Dependencies flow downward only.** An arrow in the diagram above means "may import from". Upward or sideways imports are CI failures.
2. **The Worker boundary is plain-data only.** Only `string`, `number`, `boolean`, and plain-object payloads cross `AITransport`. `Position` class instances never cross. Use `PositionSnapshot` or a FEN string.
3. **Reactivity in `game/` is `EventTarget`**, not Svelte runes, not external signal libraries. Keeps `game/` framework-independent.
4. **The Web Worker entry file lives in `@jschess/app`.** Vite's worker resolution needs `new Worker(new URL(...))` to be statically resolvable from the importing source. The worker code itself is trivial — it just loads `@jschess/ai` and handles one message type.
5. **Audio is event-driven.** `GameStore` emits `move`, `capture`, `check`, `mate`. `app/audio-player.ts` subscribes and plays WAV files. Muting = unsubscribe.

## Boundaries Enforcement (4 layers)

1. `package.json` `dependencies` — compile-time gate (workspace protocol).
2. `exports` field — hides internals not meant for other packages.
3. `eslint-plugin-import` + `no-restricted-imports` — pattern rules on top of 1+2.
4. `scripts/check-boundaries.sh` in CI — plain grep that can't be silenced by `eslint-disable`.

## 终局判定（`engine/rules/outcome.ts`）

每走完一手，`GameStore` 调一次 `adjudicate(pos)`，返回 null 或下面四种之一：

| 结果              | 触发条件                                    | 判罚                                   |
| ----------------- | ------------------------------------------- | -------------------------------------- |
| `checkmate`       | 被将军且无合法着法                          | 被将方负                               |
| `stalemate`       | **未被**将军但无合法着法                    | 无着可走方负（象棋的困毙是负，不是和） |
| `perpetual-check` | 同一局面出现 3 次，且循环内一方每步都在将军 | 长将方负                               |
| `repetition`      | 同一局面出现 3 次，其余情形                 | 和棋                                   |

实现要点：重复检测只看 `moveStack`，遇到吃子或空着就截断（不可逆着法之后不可能再回到前局面）；
判断「谁在将军」用半步奇偶推 `mover`，不额外存状态。

终局后 `GameStore.isOver` 为 true：不再向 AI 索要着法、不接受落子；悔棋/跳步会清掉该状态。

## 复盘（`GameStore.enterReview/reviewTo`）

终局后可以只读回看，实现在 `GameStore` 里而不是 UI 层，保持「一处状态」：

- `_history` / `_notations` 是**完整记录**，复盘不改它们；`_plies` 变成游标。
- `reviewTo(n)` 从 `startFen` 重放前 n 手（O(n)，n < 200，比逐手 undo 简单且不会算错），
  发一个 `review` 事件让棋盘换局面。非复盘态下 `jumpToPly` 仍然会截断后续着法。
- 复盘期间 `isOver` 仍为 true：落子、AI、`retract` 全部拒绝；`exitReview()` 回到终局局面。
- 自动播放只是 `ReviewBar` 里的 `setInterval` 调 `reviewStep(1)`，不进 store。

## 中文记谱（`engine/notation/chinese.ts`）

`chineseMove(pos, mv)` 把着法翻成中式记谱（`炮二平五` / `马八进七` / `前兵进一`）。

- 必须传**走这步之前**的 `pos`：前/后要看同纵线还有没有同名子。
- 纵线映射：红方 `file = 12 - x`（从红方右侧数），黑方 `file = x - 2`。
- 数字：红方汉字、黑方阿拉伯数字；车炮兵将帅的进/退写步数，马相仕写目标纵线。
- 记谱由 `GameStore` 在落子时算好并存在 `state.notations` 里，UI 只负责显示。

## 搜索（`ai/search`）

分层组合，`Search` 只做编排：

| 模块                        | 职责                                                        |
| --------------------------- | ----------------------------------------------------------- |
| `search.ts`                 | 迭代加深、Aspiration Window、根节点、提交 bestMove          |
| `alpha-beta.ts`             | PVS、空着裁剪、LMR、将军延伸、置换表读写                    |
| `quiescence.ts`             | 静态搜索：只展开吃子，SEE + delta 剪枝                      |
| `move-picker.ts`            | 分层惰性出子：hash → 赚的吃子 → killer → history → 亏子吃子 |
| `table.ts`                  | 置换表，按「代」淘汰，跨搜索复用（不再每次清零）            |
| `history.ts` / `killers.ts` | 经验值按 (走棋方, from, to) / (ply, 走棋方) 分开            |
| `see.ts`                    | 简化 SEE：净赚多少 + 目标格是否有人保                       |
| `time.ts`                   | soft/hard 双截止；每 1024 节点检查，剩余 <1/4 预算不开新层  |

评估从 `engine` 搬到 `ai/eval`：规则包只回答「什么着法合法」，分值属于搜索语义。
`Position.distance`（搜索层数）仍留在 Position 上——null move 要改棋盘状态，搬出去得不偿失。

## 搜索（`ai/search`）

分层组合，`Search` 只做编排：

| 模块                        | 职责                                                        |
| --------------------------- | ----------------------------------------------------------- |
| `search.ts`                 | 迭代加深、Aspiration Window、根节点、提交 bestMove          |
| `alpha-beta.ts`             | PVS、空着裁剪、LMR、将军延伸、置换表读写                    |
| `quiescence.ts`             | 静态搜索：只展开吃子，SEE + delta 剪枝                      |
| `move-picker.ts`            | 分层惰性出子：hash → 赚的吃子 → killer → history → 亏子吃子 |
| `table.ts`                  | 置换表，按「代」淘汰，跨搜索复用（不再每次清零）            |
| `history.ts` / `killers.ts` | 经验值按 (走棋方, from, to) / (ply, 走棋方) 分开            |
| `see.ts`                    | 简化 SEE：净赚多少 + 目标格是否有人保                       |
| `time.ts`                   | soft/hard 双截止；每 1024 节点检查，剩余 <1/4 预算不开新层  |

评估从 `engine` 搬到 `ai/eval`：规则包只回答「什么着法合法」，分值属于搜索语义。
`Position.distance`（搜索层数）仍留在 Position 上——null move 要改棋盘状态，搬出去得不偿失。

## 评估（`ai/eval`）

| 模块          | 内容                                                       |
| ------------- | ---------------------------------------------------------- |
| `index.ts`    | `evaluate` = 子力 + 位置表；**残局**再叠加位置项与残局知识 |
| `phase.ts`    | 按子力总量分 开/中/残，给各项配权重                        |
| `terms.ts`    | 士象齐全度、过河兵、双车协同、空线（只在残局权重里用）     |
| `endgame.ts`  | 没有攻子赢不了、对方无攻子的胜势、将帅距离越近越易成杀     |
| `material.ts` | 子力价值表（吃子排序与 SEE 共用）                          |

**为什么位置项只在残局启用**：位置项要扫全盘 90 格，叶子节点上调用就把节点吞吐
砍掉约 1/4，实测导致开局少算一层——少一层比「多几个倾向分」亏得多。残局盘面稀疏、
分支少，扫盘便宜，而「能不能赢」恰恰是子力表看不出来的部分。

## 开局库（`ai/book`）

| 项       | 约定                                                                                 |
| -------- | ------------------------------------------------------------------------------------ |
| 来源     | legacy `BOOK_DAT`（ElephantEye 开局库导出），12081 条 / 10841 个局面                 |
| 键       | `Position.zobristLock >>> 1`；**不是** zobristKey                                    |
| 镜像     | 查不到时把局面左右镜像再查一次，命中着法用 `mirrorMove` 翻回（覆盖近一倍）           |
| 校验     | 命中项必须出现在 `generateMoves(pos)` 里才可用（旧数据/键碰撞会混进来）              |
| 使用范围 | 只在前 16 手；步数由 `AIRequest.plies` 从 game 层带进 worker                         |
| 加载     | 动态 `import('../book.json')`，Vite 拆成独立 chunk（约 88KB gzip），首次命中前不下载 |

命中耗时：加载后 0.1ms 量级；首次含 244KB JSON 解析约 30ms，只发生一次。

## 搜索（`ai/search`）

分层组合，`Search` 只做编排：

| 模块                        | 职责                                                        |
| --------------------------- | ----------------------------------------------------------- |
| `search.ts`                 | 迭代加深、Aspiration Window、根节点、提交 bestMove          |
| `alpha-beta.ts`             | PVS、空着裁剪、LMR、将军延伸、置换表读写                    |
| `quiescence.ts`             | 静态搜索：只展开吃子，SEE + delta 剪枝                      |
| `move-picker.ts`            | 分层惰性出子：hash → 赚的吃子 → killer → history → 亏子吃子 |
| `table.ts`                  | 置换表，按「代」淘汰，跨搜索复用（不再每次清零）            |
| `history.ts` / `killers.ts` | 经验值按 (走棋方, from, to) / (ply, 走棋方) 分开            |
| `see.ts`                    | 简化 SEE：净赚多少 + 目标格是否有人保                       |
| `time.ts`                   | soft/hard 双截止；每 1024 节点检查，剩余 <1/4 预算不开新层  |

评估从 `engine` 搬到 `ai/eval`：规则包只回答「什么着法合法」，分值属于搜索语义。
`Position.distance`（搜索层数）仍留在 Position 上——null move 要改棋盘状态，搬出去得不偿失。

## 搜索（`ai/search`）

分层组合，`Search` 只做编排：

| 模块                        | 职责                                                        |
| --------------------------- | ----------------------------------------------------------- |
| `search.ts`                 | 迭代加深、Aspiration Window、根节点、提交 bestMove          |
| `alpha-beta.ts`             | PVS、空着裁剪、LMR、将军延伸、置换表读写                    |
| `quiescence.ts`             | 静态搜索：只展开吃子，SEE + delta 剪枝                      |
| `move-picker.ts`            | 分层惰性出子：hash → 赚的吃子 → killer → history → 亏子吃子 |
| `table.ts`                  | 置换表，按「代」淘汰，跨搜索复用（不再每次清零）            |
| `history.ts` / `killers.ts` | 经验值按 (走棋方, from, to) / (ply, 走棋方) 分开            |
| `see.ts`                    | 简化 SEE：净赚多少 + 目标格是否有人保                       |
| `time.ts`                   | soft/hard 双截止；每 1024 节点检查，剩余 <1/4 预算不开新层  |

评估从 `engine` 搬到 `ai/eval`：规则包只回答「什么着法合法」，分值属于搜索语义。
`Position.distance`（搜索层数）仍留在 Position 上——null move 要改棋盘状态，搬出去得不偿失。

## 评估（`ai/eval`）

| 模块          | 内容                                                       |
| ------------- | ---------------------------------------------------------- |
| `index.ts`    | `evaluate` = 子力 + 位置表；**残局**再叠加位置项与残局知识 |
| `phase.ts`    | 按子力总量分 开/中/残，给各项配权重                        |
| `terms.ts`    | 士象齐全度、过河兵、双车协同、空线（只在残局权重里用）     |
| `endgame.ts`  | 没有攻子赢不了、对方无攻子的胜势、将帅距离越近越易成杀     |
| `material.ts` | 子力价值表（吃子排序与 SEE 共用）                          |

**为什么位置项只在残局启用**：位置项要扫全盘 90 格，叶子节点上调用就把节点吞吐
砍掉约 1/4，实测导致开局少算一层——少一层比「多几个倾向分」亏得多。残局盘面稀疏、
分支少，扫盘便宜，而「能不能赢」恰恰是子力表看不出来的部分。

## 开局库（`ai/book`）

| 项       | 约定                                                                                 |
| -------- | ------------------------------------------------------------------------------------ |
| 来源     | legacy `BOOK_DAT`（ElephantEye 开局库导出），12081 条 / 10841 个局面                 |
| 键       | `Position.zobristLock >>> 1`；**不是** zobristKey                                    |
| 镜像     | 查不到时把局面左右镜像再查一次，命中着法用 `mirrorMove` 翻回（覆盖近一倍）           |
| 校验     | 命中项必须出现在 `generateMoves(pos)` 里才可用（旧数据/键碰撞会混进来）              |
| 使用范围 | 只在前 16 手；步数由 `AIRequest.plies` 从 game 层带进 worker                         |
| 加载     | 动态 `import('../book.json')`，Vite 拆成独立 chunk（约 88KB gzip），首次命中前不下载 |

命中耗时：加载后 0.1ms 量级；首次含 244KB JSON 解析约 30ms，只发生一次。

## 本地存档（`app/persist.ts`）

| key                | 内容                                | 失效条件                           |
| ------------------ | ----------------------------------- | ---------------------------------- |
| `jschess:settings` | 模式 / 让子 / 水平 / 动画 / 音效    | 字段非法即忽略                     |
| `jschess:game`     | 起始 FEN + 着法历史 + 设置 + 时间戳 | 超过 7 天、不足 2 步、history 非法 |
| `jschess:guide`    | `{ seen: true }`，新手引导看过没有  | 只认 `seen === true`，其余当没看过 |

恢复走 `GameStore.replay(moves)`：遇到非法着法就停，静音发 `restored` 事件
（不是 `restart`，不能播「新开一局」音效）。所有读写包在 try/catch 里，
隐私模式或配额满不影响对局。
