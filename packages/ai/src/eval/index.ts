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
import { endgameTerm } from './endgame';
import { phaseOf, weightsOf } from './phase';
import { positionTerms } from './terms';

/**
 * 静态评估。
 *
 * 三个来源：子力 + 位置表（`Position` 增量维护的 vlRed/vlBlack），加上
 * **只在残局启用**的位置项与残局知识。
 *
 * 为什么残局才启用：位置项要扫全盘 90 格，叶子节点上调用一次就吃掉约 1/4 的
 * 节点吞吐，实测会让开局少算一层——少一层比「多几个倾向分」亏得多。
 * 残局盘面稀疏、搜索分支少，扫盘成本低，而残局知识（赢不了 / 必胜）恰恰
 * 是子力表看不出来的部分。
 */
export function evaluate(pos: Position): number {
  const diff = pos.sdPlayer === 0 ? pos.vlRed - pos.vlBlack : pos.vlBlack - pos.vlRed;
  const basic = diff + ADVANCED_VALUE;

  if (phaseOf(pos) !== 'endgame') return basic === 0 ? DRAW_VALUE : basic;

  const weights = weightsOf('endgame');
  const terms = positionTerms(pos, weights.safety);
  const red = pos.vlRed + weights.terms * terms.red + weights.endgame * endgameTerm(pos, 0);
  const black = pos.vlBlack + weights.terms * terms.black + weights.endgame * endgameTerm(pos, 1);
  const endgameDiff = Math.round(red - black);
  const vl = (pos.sdPlayer === 0 ? endgameDiff : -endgameDiff) + ADVANCED_VALUE;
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
