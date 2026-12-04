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

| 模块                                       | 职责                                                                                         |
| ------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `search.ts`                                | 迭代加深、Aspiration Window、根节点、提交 bestMove                                           |
| `alpha-beta.ts`                            | PVS、空着裁剪、静态空着、razoring、futility、LMP、LMR、将军/唯一应将延伸                     |
| `quiescence.ts`                            | 静态搜索：只展开吃子（被将时展开应将），delta 剪枝                                           |
| `move-picker.ts`                           | 分层惰性出子：hash → 吃子（MVV-LVA）→ killer → countermove → history                         |
| `table.ts`                                 | 置换表，按「代」淘汰，跨搜索复用（不再每次清零）                                             |
| `history.ts` / `killers.ts` / `counter.ts` | 经验值：history 按 (走棋方, from, to)、killer 按 (ply, 走棋方)、countermove 按「对方上一步」 |
| `time.ts`                                  | soft/hard 双截止；每 1024 节点检查，剩余 <1/4 预算不开新层                                   |
| `context.ts`                               | 一次搜索共享的状态 + 按层复用的着法/分值缓冲                                                 |

**排序不要用 SEE。** 早期版本给每个吃子算一遍简化 SEE 来分档，实测占搜索总耗时
38.5%（中局 3.5 万次调用），而它换来的排序质量补不回这笔开销——换成纯 MVV-LVA 后
中局 1 秒从 d9 涨到 d11。「别搜明显亏子的吃子」交给 qsearch 的 delta 剪枝。
所以 `see.ts` 已经删掉——留着只会诱使后来的人再把它塞回排序里。

**着法生成分三种入口**（`engine/rules/movegen.ts`），都共享同一套 delta 表：

| 入口               | 用途                                    | 候选数（中局典型） |
| ------------------ | --------------------------------------- | ------------------ |
| `generateMoves`    | 未被将时的全量伪合法着法                | 40~45              |
| `generateCaptures` | qsearch：只出吃子                       | 3~6                |
| `generateEvasions` | 被将时：移帅 / 吃攻击子 / 垫子 / 挪炮架 | 5~8                |

`generateEvasions` 先分析「谁在将」，再用「落点许可表」过滤全量着法——关键是
**炮架的来源格也要放行**（挪走炮架同样解将），漏了这一条会把「有解」判成将死。
`movegen.test.ts` 里有一条用随机走子跑 150 个被将局面、与「全部合法着法」逐一比对。

评估从 `engine` 搬到 `ai/eval`：规则包只回答「什么着法合法」，分值属于搜索语义。
`Position.distance`（搜索层数）仍留在 Position 上——null move 要改棋盘状态，搬出去得不偿失。

## 评估（`ai/eval`）

分三层，按成本从低到高：

| 层  | 内容                                                                          | 成本           |
| --- | ----------------------------------------------------------------------------- | -------------- |
| 1   | 子力 + 位置表（`Position` 增量维护的 `vlRed`/`vlBlack`）                      | 免费           |
| 2   | 结构项：缺士象、双车协同、过河兵（读 `pieceCount` / `crossedPawns` 增量计数） | O(1)           |
| 3   | 王安全：士象贴身、将帅四条射线被车炮直击、敌子逼近（要扫将帅周围）            | 贵，**懒评价** |

| 模块         | 内容                                                                    |
| ------------ | ----------------------------------------------------------------------- |
| `index.ts`   | `evaluate(pos, alpha?, beta?)`：1+2 必算，3 只在分值落在窗口 ±90 内才算 |
| `phase.ts`   | 按子力总量分 开/中/残，给三项配权重                                     |
| `terms.ts`   | 结构项（纯计数，不扫盘）                                                |
| `safety.ts`  | 王安全（扫将帅周围约 40 格）                                            |
| `endgame.ts` | 没有攻子赢不了、对方无攻子的胜势、将帅距离越近越易成杀                  |

**懒评价是「评估能带知识」的前提**：位置项要扫格子，早期版本因此在开局/中局把位置项
整个关掉，等于「搜得深但评估没知识」。现在把便宜的部分（计数）摊到每个叶子，
贵的部分（王安全）只在「比分接近、真要分高低」时才付钱。

`Position` 为此维护了两组增量数据：`pieceCount[侧*7+类型]`、`crossedPawns[侧]`，
以及 `kingRed` / `kingBlack`（`isChecked` 不再扫 256 格找帅，实测 0.46µs → 0.12µs）。

## 开局库（`ai/book`）

## 本地存档（`app/persist.ts`）

| key                | 内容                                | 失效条件                           |
| ------------------ | ----------------------------------- | ---------------------------------- |
| `jschess:settings` | 模式 / 让子 / 水平 / 动画 / 音效    | 字段非法即忽略                     |
| `jschess:game`     | 起始 FEN + 着法历史 + 设置 + 时间戳 | 超过 7 天、不足 2 步、history 非法 |
| `jschess:guide`    | `{ seen: true }`，新手引导看过没有  | 只认 `seen === true`，其余当没看过 |

恢复走 `GameStore.replay(moves)`：遇到非法着法就停，静音发 `restored` 事件
（不是 `restart`，不能播「新开一局」音效）。所有读写包在 try/catch 里，
隐私模式或配额满不影响对局。
