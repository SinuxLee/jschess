/**
 * 评估与「和搜索有关的分值」。
 *
 * 这些函数曾经住在 `engine`（规则包）里，但它们是**搜索语义**：置换表的胜负分、
 * 重复局面判罚、将死距离。规则包只该回答「什么着法合法」，不该回答「这个局面值几分」。
 *
 * 约定：所有分值都是**走棋方视角**，正数表示走棋方占优。
 *
 * 评估分三层，按成本从低到高：
 *   1. 子力 + 位置表（`Position` 增量维护的 vlRed / vlBlack）—— 白给；
 *   2. 结构项（士象 / 双车 / 过河兵，读增量计数）—— O(1)；
 *   3. 王安全（要扫将帅周围）—— 贵，由懒评价决定算不算。
 */
import { MATE_VALUE, DRAW_VALUE, ADVANCED_VALUE, WIN_VALUE, type Position } from '@jschess/engine';
import { endgameTerm } from './endgame';
import { PIECE_VALUES } from './material';
import { phaseOf, weightsOf } from './phase';
import { kingSafetyDiff } from './safety';
import { structureTerm } from './terms';

/**
 * 王安全的影响上限（`safety.ts` 里钳到 ±60）。懒评价用它判断「跳过它会不会
 * 改变结论」：只有分值落在窗口 ±LAZY_MARGIN 内才真的去算。
 *
 * 两个数必须同步：余量比钳位小就是**不健全**的——同一局面在不同窗口下会得到
 * 不同的分，搜索会因此抖动。
 */
const LAZY_MARGIN = 60;

/**
 * 静态评估。
 *
 * `alpha` / `beta` 只用于懒评价——传窗口进来时，分值已经远离窗口就跳过王安全。
 * 不传（分析、bench、测试）就老老实实全算。
 */
export function evaluate(
  pos: Position,
  alpha: number = -MATE_VALUE,
  beta: number = MATE_VALUE,
): number {
  const weights = weightsOf(phaseOf(pos));
  const structDiff = weights.struct * (structureTerm(pos, 0) - structureTerm(pos, 1));
  const endDiff = weights.endgame * (endgameTerm(pos, 0) - endgameTerm(pos, 1));
  const baseDiff = pos.vlRed - pos.vlBlack + structDiff + endDiff;

  // 走棋方视角
  const sign = pos.sdPlayer === 0 ? 1 : -1;
  let vl = sign * baseDiff + ADVANCED_VALUE;

  // 懒评价：baseDiff 已经离窗口足够远，加上王安全也翻不过来，就别扫了
  if (vl < beta + LAZY_MARGIN && vl > alpha - LAZY_MARGIN) {
    vl += sign * weights.safety * kingSafetyDiff(pos);
    vl = Math.round(vl);
  }

  return vl === 0 ? DRAW_VALUE : vl;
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
