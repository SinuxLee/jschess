/**
 * 评估与「和搜索有关的分值」。
 *
 * 这些函数曾经住在 `engine`（规则包）里，但它们是**搜索语义**：置换表的胜负分、
 * 重复局面判罚、将死距离。规则包只该回答「什么着法合法」，不该回答「这个局面值几分」。
 *
 * 约定：所有分值都是**走棋方视角**，正数表示走棋方占优。
 */
import { MATE_VALUE, DRAW_VALUE, ADVANCED_VALUE, WIN_VALUE, type Position } from '@jschess/engine';
import { PIECE_VALUES } from './material';

/**
 * 静态评估：子力 + 位置表（由 Position 增量维护的 vlRed / vlBlack）+
 * 先手补偿。S4 会在这里接上可组合的评估项，接口不变。
 */
export function evaluate(pos: Position): number {
  const vl =
    (pos.sdPlayer === 0 ? pos.vlRed - pos.vlBlack : pos.vlBlack - pos.vlRed) + ADVANCED_VALUE;
  return vl === 0 ? DRAW_VALUE : vl;
}

/** 子力总值（双方之和），用于判断开局/中局/残局阶段。 */
export function materialTotal(pos: Position): number {
  return pos.vlRed + pos.vlBlack;
}

/** 单方子力价值（红方视角），残局知识会用到。 */
export function sideMaterial(pos: Position, side: 0 | 1): number {
  return side === 0 ? pos.vlRed : pos.vlBlack;
}

/**
 * 重复局面判罚：往回找同一局面，按「谁在长将」给分。
 * 与 adjudicate 的终局判定是两件事：这里只是让搜索知道「别往这里走」。
 */
export function repValue(pos: Position, recur = 1): number {
  const stack = pos.moveStack;
  const len = stack.length;

  let selfSide = true;
  let repSelf = 0;
  let repOpp = 0;
  let rep = 0;

  for (let i = len - 1; i >= 1; i--) {
    const entry = stack[i]!;
    if (entry.captured > 0 || entry.mv === 0) break;

    if (entry.prevKey === pos.zobristKey && entry.prevLock === pos.zobristLock) {
      rep++;
      if (rep >= recur) {
        return pos.sdPlayer === 0 ? repScore(repSelf, repOpp) : repScore(repOpp, repSelf);
      }
    }

    if (selfSide) {
      repSelf += entry.inCheck ? 2 : 0;
    } else {
      repOpp += entry.inCheck ? 2 : 0;
    }
    selfSide = !selfSide;
  }

  return 0;
}

function repScore(self: number, opp: number): number {
  if (self > opp) return -WIN_VALUE;
  if (opp > self) return WIN_VALUE;
  return -DRAW_VALUE;
}

/** 无着可走时的分值：被将军是将死，否则是困毙（象棋里也是负）。 */
export function mateValue(pos: Position): number {
  return pos.inCheck() ? pos.distance - MATE_VALUE : -DRAW_VALUE;
}

export { PIECE_VALUES };
