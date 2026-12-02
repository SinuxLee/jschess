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
