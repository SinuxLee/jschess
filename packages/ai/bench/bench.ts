#!/usr/bin/env bun
/**
 * 搜索基准：固定局面 + 固定预算，输出完成的深度、节点数、NPS。
 *
 * 用法：`bun run bench`（在 packages/ai 下），或 `bun run bench --json`。
 * **不进 CI**：单次几秒到几十秒，且结果受机器影响；CI 只跑 `search.test.ts`
 * 那种「能算出来且合法」的冒烟。
 *
 * 改搜索/评估前后各跑一次，把输出贴进 PR 或记忆，别凭感觉说变快了。
 */
import { Position, fromFen, isChecked } from '@jschess/engine';
import { Search } from '../src/search';
import { SAMPLE_FENS } from '../src/test-utils/positions';

const INITIAL = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
/** 简单残局：单车对单将，考验残局收敛。 */
const ROOK_ENDGAME = '4k4/9/9/9/9/9/9/9/9/3K1R3 w - - 0 1';

interface Case {
  readonly name: string;
  readonly fen: string;
}

const CASES: readonly Case[] = [
  { name: '开局', fen: INITIAL },
  { name: '中局 A', fen: SAMPLE_FENS[0]! },
  { name: '中局 B', fen: SAMPLE_FENS[3]! },
  { name: '残局', fen: ROOK_ENDGAME },
];

const BUDGETS = [50, 300, 1000] as const;

function run(fen: string, budget: number) {
  const pos = new Position();
  fromFen(pos, fen, isChecked);
  const search = new Search(pos);
  search.searchMain(64, budget);
  return { ...search.stats, mv: search.bestMove };
}

// 预热：第一发搜索要等 JIT，不然 50ms 档会被误记成「只算到 1 层」
{
  const pos = new Position();
  fromFen(pos, INITIAL, isChecked);
  new Search(pos).searchMain(4, 200);
}

const rows: Array<Record<string, unknown>> = [];
for (const c of CASES) {
  for (const budget of BUDGETS) {
    const r = run(c.fen, budget);
    rows.push({
      case: c.name,
      budget,
      depth: r.depth,
      nodes: r.nodes,
      ms: r.elapsedMs,
      knps: Math.round(r.nodes / Math.max(1, r.elapsedMs)),
      mv: r.mv,
    });
  }
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  const pad = (v: unknown, n: number): string => String(v).padEnd(n);
  console.log(
    `${pad('局面', 8)}${pad('预算', 7)}${pad('深度', 6)}${pad('节点', 11)}${pad('耗时', 8)}${pad('kNPS', 7)}着法`,
  );
  for (const r of rows) {
    console.log(
      `${pad(r.case, 8)}${pad(`${r.budget}ms`, 7)}${pad(r.depth, 6)}${pad(r.nodes, 11)}${pad(`${r.ms}ms`, 8)}${pad(r.knps, 7)}${r.mv}`,
    );
  }
}
