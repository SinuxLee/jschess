# jschess · 中国象棋

浏览器里下的中国象棋：人机对战、双人对弈、四档让子，AI 搜索跑在 Web Worker 里不卡界面。
桌面三栏、手机单列，棋盘始终按窗口大小等比缩放，不会被裁切。

在线试玩：https://sinuxlee.github.io/jschess/

## 结构

| 包                      | 职责                                               |
| ----------------------- | -------------------------------------------------- |
| `packages/engine`       | 棋盘规则、走法生成、FEN、Zobrist、子力表（纯逻辑） |
| `packages/ai`           | alpha-beta 搜索、置换表、开局库                    |
| `packages/game`         | 对局编排：状态机、事件、AI 传输协议                |
| `packages/app`          | Svelte 5 + Vite 前端，含 Worker 入口与音效         |
| `tools/headless-battle` | 无头自对弈，验证引擎链路                           |

依赖单向：`app → game → ai → engine`，规则见 `docs/ARCHITECTURE.md`。

## 开发

需要 Bun 1.3（版本见 `package.json` 的 `packageManager`）；Node 26 只用于编辑器工具链，
构建与测试都由 Bun 执行。

```bash
bun install
bun run dev        # http://localhost:5173/jschess/
bun run test
bun run build
```

## 发布

推 tag `vX.Y.Z`，GitHub Actions 会跑检查、测试、构建并发布到 GitHub Pages。
改代码前请先读 `AGENTS.md`。
