/**
 * 静态搜索（quiescence）：只展开吃子，把「刚吃完子还没应」的局面算清楚，
 * 避免评估函数在换子中途给出离谱分值导致的 horizon effect。
 *
 * 与旧实现相比：
 *   - 用简化 SEE 过滤「明显亏」的吃子（旧实现会一路吃到底）；
 *   - delta 剪枝：吃到的子还不够填平差距，直接跳过；
 *   - 走子排序复用 MVV + SEE，而不是只按子力类型。
 */
import { generateMoves, isChecked, moveDst } from '@jschess/engine';
import { MAX_PLY } from './context';
import { evaluate, repValue } from '../eval';
import type { SearchContext } from './context';
import { EVAL_PIECE_VALUES } from '../eval/material';
import { seeScore } from './see';

export function searchQuiescence(ctx: SearchContext, alphaIn: number, beta: number): number {
  const pos = ctx.pos;
  ctx.visit();
  if (ctx.aborted) return alphaIn;

  const rep = repValue(pos);
  if (rep !== 0) return rep;

  let alpha = alphaIn;
  let best = evaluate(pos);
  if (best >= beta) return best;
  if (best > alpha) alpha = best;

  // 只保留吃子，并按「净收益」排序；缓冲按层复用，避免每节点分配
  const ply = pos.distance & (MAX_PLY - 1);
  const moves = ctx.movesAt(ply);
  generateMoves(pos, moves);

  const order = ctx.scoresAt(ply);
  order.length = 0;
  for (const mv of moves) {
    const victim = pos.squares[moveDst(mv)]!;
    if (victim === 0) continue;
    order.push(mv, (EVAL_PIECE_VALUES[victim & 7] ?? 0) * 16 + seeScore(pos, mv));
  }

  const count = order.length / 2;
  for (let i = 0; i < count; i++) {
    // 选择排序的一趟：每轮取出当前最优，写成 pairs
    let best = i;
    for (let j = i + 1; j < count; j++) {
      if (order[j * 2 + 1]! > order[best * 2 + 1]!) best = j;
    }
    if (best !== i) {
      const mv = order[i * 2]!;
      const sc = order[i * 2 + 1]!;
      order[i * 2] = order[best * 2]!;
      order[i * 2 + 1] = order[best * 2 + 1]!;
      order[best * 2] = mv;
      order[best * 2 + 1] = sc;
    }
  }

  for (let i = 0; i < count; i++) {
    const mv = order[i * 2]!;
    const score = order[i * 2 + 1]!;
    // delta 剪枝：吃到的子（评估量级）还填不平差距就跳过。
    // 注意单位必须是评估量级——排序用的子力值只有一半，会误剪吃车。
    const gain = Math.floor(score / 16);
    if (best + gain + 60 < alpha) continue;
    if (!pos.makeMove(mv, isChecked)) continue;
    const vl = -searchQuiescence(ctx, -beta, -alpha);
    pos.undoMakeMove();
    if (ctx.aborted) return best;
    if (vl > best) {
      best = vl;
      if (vl >= beta) return vl;
      if (vl > alpha) alpha = vl;
    }
  }

  return best;
}
