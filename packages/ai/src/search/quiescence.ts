/**
 * 静态搜索（quiescence）：只展开吃子，把「刚吃完子还没应」的局面算清楚，
 * 避免评估函数在换子中途给出离谱分值导致的 horizon effect。
 *
 * 规则：
 *   - 不在被将时「站岗」：被将必须找到应将着法，否则会把「被将死」算成静态分；
 *   - 未被将时只展开吃子（`generateCaptures`），按 MVV-LVA 排序，不调 SEE；
 *   - delta 剪枝：吃到的子还填不平差距就直接跳过；
 *   - 被将的展开只做 `MAX_QSEARCH_CHECKS` 层，再深交给主搜索（那边有将军延伸）。
 */
import {
  MATE_VALUE,
  generateCaptures,
  generateEvasions,
  isChecked,
  moveDst,
} from '@jschess/engine';
import { MAX_PLY } from './context';
import { evaluate, mateValue, repValue } from '../eval';
import type { SearchContext } from './context';
import { EVAL_PIECE_VALUES, PIECE_VALUES } from '../eval/material';

/** 被将时静态搜索最多展开几层（再深容易爆炸，主搜索的将军延伸会接手）。 */
const MAX_QSEARCH_CHECKS = 2;

export function searchQuiescence(
  ctx: SearchContext,
  alphaIn: number,
  beta: number,
  checksLeft = MAX_QSEARCH_CHECKS,
): number {
  const pos = ctx.pos;
  ctx.visit();
  if (ctx.aborted) return alphaIn;

  const rep = repValue(pos);
  if (rep !== 0) return rep;

  const inCheck = pos.inCheck();
  let alpha = alphaIn;
  let best: number;

  if (inCheck) {
    // 被将且已经展开够深：静态分不可信，但也不能无限展开
    if (checksLeft <= 0) return evaluate(pos, alphaIn, beta);
    best = -MATE_VALUE;
  } else {
    best = evaluate(pos, alpha, beta);
    if (best >= beta) return best;
    if (best > alpha) alpha = best;
  }

  // 未被将时只出吃子；被将时出全部应将着法（含移帅、垫子）
  const ply = pos.distance & (MAX_PLY - 1);
  const moves = ctx.movesAt(ply);
  if (inCheck) generateEvasions(pos, moves);
  else generateCaptures(pos, moves);

  // 排序：吃子按 MVV-LVA 排前面；应将的安静着法跟在后面
  const order = ctx.scoresAt(ply);
  order.length = 0;
  for (const mv of moves) {
    const target = pos.squares[moveDst(mv)]!;
    if (target !== 0) {
      const victim = EVAL_PIECE_VALUES[target & 7] ?? 0;
      const attacker = PIECE_VALUES[pos.squares[mv & 0xff]! & 7] ?? 0;
      order.push(mv, victim * 16 - attacker + 1);
    } else {
      order.push(mv, 0);
    }
  }

  const count = order.length / 2;
  for (let i = 0; i < count; i++) {
    // 选择排序的一趟：每轮取出当前最优，写成 pairs
    let pick = i;
    for (let j = i + 1; j < count; j++) {
      if (order[j * 2 + 1]! > order[pick * 2 + 1]!) pick = j;
    }
    if (pick !== i) {
      const mv = order[i * 2]!;
      const sc = order[i * 2 + 1]!;
      order[i * 2] = order[pick * 2]!;
      order[i * 2 + 1] = order[pick * 2 + 1]!;
      order[pick * 2] = mv;
      order[pick * 2 + 1] = sc;
    }
  }

  let legal = 0;
  for (let i = 0; i < count; i++) {
    const mv = order[i * 2]!;
    const gain = EVAL_PIECE_VALUES[pos.squares[moveDst(mv)]! & 7] ?? 0;
    // delta 剪枝：吃到这个子也填不平差距，跳过（被将时不能剪，否则漏杀）
    if (!inCheck && best + gain + 60 < alpha) continue;
    if (!pos.makeMove(mv, isChecked)) continue;
    legal++;
    const vl = -searchQuiescence(ctx, -beta, -alpha, inCheck ? checksLeft - 1 : checksLeft);
    pos.undoMakeMove();
    if (ctx.aborted) return best;
    if (vl > best) {
      best = vl;
      if (vl >= beta) return vl;
      if (vl > alpha) alpha = vl;
    }
  }

  // 被将且一步应将都走不出来 → 将死
  if (inCheck && legal === 0) return mateValue(pos);
  return best;
}
