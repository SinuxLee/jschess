# jschess · 中国象棋

浏览器里下的中国象棋：人机对战、双人对弈、四档让子，AI 搜索跑在 Web Worker 里不卡界面。
引擎有 1.2 万条开局棋谱，前十个回合秒出；中残局用 PVS 搜索 + 置换表 + 静态搜索，
一秒能算八到十层。难度按「时间 + 深度」双约束，换台电脑也是同一档水平。
桌面三栏、手机单列，棋盘始终按窗口大小等比缩放，不会被裁切。

- 棋谱用中式记谱（`炮二平五`），不是坐标串
- 将死 / 困毙 / 长将 / 三次重复都会判，结束弹结算卡：再来一局或换个难度
- 被将军时将/帅套红环，AI 思考中有提示
- 设置与未下完的局会存本地，刷新后可以接着下
- 第一次进来有三步引导（选子 → 落点 → 走成了），随时能跳过
- 下完能看复盘：上一步 / 下一步 / 自动播放，棋谱点哪步就翻到哪步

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
bun run dev             # http://localhost:5173/jschess/
bun run verify          # 全量门禁：格式 / lint / 类型 / 覆盖率(≥80%) / 构建
bun run verify:fast     # 同上，跳过覆盖率与构建
bun run test:watch      # 改测试时的监听模式
bun run build
```

## 发布

推 tag `vX.Y.Z`，GitHub Actions 会跑与本地相同的 `bun run verify`，然后发布到 GitHub Pages。
改代码前请先读 `AGENTS.md`。
