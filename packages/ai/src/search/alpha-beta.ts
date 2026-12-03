/**
 * 主搜索：PVS + 空着裁剪 + LMR + 将军延伸 + 置换表。
 *
 * 这些技巧单个都不复杂，关键是配合：排序好的着法让 PVS/LMR 才有效，
 * 时间检查放在每 1024 节点，保证 `aborted` 时能立刻退出。
 */
import {
  MATE_VALUE,
  NULL_OKAY_MARGIN,
  NULL_SAFE_MARGIN,
  WIN_VALUE,
  isChecked,
  moveDst,
} from '@jschess/engine';
import { evaluate, mateValue, repValue } from '../eval';
import type { SearchContext } from './context';
import { MAX_PLY } from './context';
import { MovePicker } from './move-picker';
import { searchQuiescence } from './quiescence';
import { HASH_ALPHA, HASH_BETA, HASH_EXACT } from './table';

/**
 * 全窗口搜索。
 *
 * 返回值是「走棋方视角」的分值。被 `ctx.aborted` 打断时返回的是不可信值，
 * 调用方（根节点）必须丢弃整层结果。
 */
export function searchFull(
  ctx: SearchContext,
  alphaIn: number,
  beta: number,
  depthIn: number,
  nullOk: boolean,
): number {
  const pos = ctx.pos;
  ctx.visit();
  if (ctx.aborted) return alphaIn;

  let depth = depthIn;
  if (depth <= 0) return searchQuiescence(ctx, alphaIn, beta);

  const rep = repValue(pos);
  if (rep !== 0) return rep;

  const inCheck = pos.inCheck();
  // 将军延伸：被将时的着法必须算清楚，否则容易漏掉杀棋
  if (inCheck && depth < MAX_PLY - 2) depth++;

  const key = pos.zobristKey;
  const lock = pos.zobristLock;
  const distance = pos.distance;
  const hashResult = ctx.tt.get(key, lock, depth, alphaIn, beta, distance);
  if (hashResult.hit) return hashResult.vl;

  let alpha = alphaIn;

  // 空着裁剪：自己先不动，看对方能不能撑住
  if (nullOk && !inCheck && distance > 0) {
    const staticEval = evaluate(pos);
    if (staticEval >= beta + NULL_OKAY_MARGIN) {
      pos.nullMove(isChecked);
      const vl = -searchFull(ctx, -beta, 1 - beta, depth - 3, false);
      pos.undoNullMove();
      if (ctx.aborted) return beta;
      if (vl >= beta) {
        if (vl >= WIN_VALUE) return beta;
        if (staticEval >= beta + NULL_SAFE_MARGIN) return vl;
        depth--;
      }
    }
  }

  const ply = distance & (MAX_PLY - 1);
  const side = pos.sdPlayer;
  const picker = new MovePicker(
    pos,
    {
      hashMove: hashResult.mv,
      killer1: ctx.killers.first(ply, side),
      killer2: ctx.killers.second(ply, side),
      history: ctx.history,
      side,
    },
    ctx.movesAt(ply),
    ctx.scoresAt(ply),
  );

  let flag = HASH_ALPHA;
  let bestVl = -MATE_VALUE;
  let bestMove = 0;
  let searched = 0;

  for (;;) {
    const mv = picker.next();
    if (mv === -1) break;

    const isCapture = pos.squares[moveDst(mv)] !== 0;
    if (!pos.makeMove(mv, isChecked)) continue;
    searched++;
    // makeMove 已经把「对方是否被将军」算进 moveStack，这里取用是免费的。
    // 将军的安静着法不能减深——象棋的杀法几乎都藏在将军里。
    const givesCheck = pos.inCheck();

    let vl: number;
    if (searched === 1) {
      vl = -searchFull(ctx, -beta, -alpha, depth - 1, true);
    } else {
      // 后期安静着法先减深搜（LMR）；超过窗口再补一次全深度
      let reduction = 0;
      if (depth >= 3 && !isCapture && !givesCheck && !inCheck && searched > 3) {
        reduction = searched > 8 && depth >= 5 ? 2 : 1;
      }
      vl = -searchFull(ctx, -alpha - 1, -alpha, depth - 1 - reduction, true);
      if (vl > alpha && reduction > 0) {
        vl = -searchFull(ctx, -alpha - 1, -alpha, depth - 1, true);
      }
      if (vl > alpha && vl < beta) {
        vl = -searchFull(ctx, -beta, -alpha, depth - 1, true);
      }
    }
    pos.undoMakeMove();

    if (ctx.aborted) return bestVl === -MATE_VALUE ? alpha : bestVl;

    if (vl > bestVl) {
      bestVl = vl;
      if (vl >= beta) {
        // 被打断的搜索分值不可信，别把它写进置换表污染下一步
        if (ctx.aborted) return vl;
        if (!isCapture) {
          ctx.killers.add(ply, side, mv);
          ctx.history.add(mv, depth, side);
        }
        ctx.tt.set(key, lock, depth, HASH_BETA, vl, mv, distance);
        return vl;
      }
      if (vl > alpha) {
        alpha = vl;
        bestMove = mv;
        flag = HASH_EXACT;
      }
    }
  }

  if (searched === 0) return mateValue(pos);

  ctx.tt.set(key, lock, depth, flag, bestVl, bestMove, distance);
  return bestVl;
}
