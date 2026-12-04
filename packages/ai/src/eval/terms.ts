/**
 * 结构项：棋子配置层面的知识，**全部来自 `Position` 的增量计数**，O(1)。
 *
 * 为什么不扫盘：位置项以前要遍历 90 格，实测把 NPS 砍掉约 1/4，导致开局少算
 * 一层——那是净亏。改成「走子时顺手维护计数、评估时读几个数组」之后，
 * 这些知识在每个叶子都算得起，不必再分「只在残局启用」。
 *
 * 这里只放**配置类**知识（谁缺士象、几个过河兵、双车有没有）；「将帅是否危险」
 * 要看格子，放在 safety.ts，由懒评价决定要不要算。
 */
import type { Position } from '@jschess/engine';

const ADVISOR = 1;
const BISHOP = 2;
const KNIGHT = 3;
const ROOK = 4;
const CANNON = 5;
const PAWN = 6;

export function structureTerm(pos: Position, side: 0 | 1): number {
  const c = pos.pieceCount;
  const base = side * 7;
  const advisors = c[base + ADVISOR]!;
  const bishops = c[base + BISHOP]!;
  const rooks = c[base + ROOK]!;
  const knights = c[base + KNIGHT]!;
  const cannons = c[base + CANNON]!;
  const pawns = c[base + PAWN]!;

  // 缺士象：九宫是最后一道防线。残局里士象还能守和，由阶段权重放大。
  let score = (advisors - 2) * 12 + (bishops - 2) * 10;

  // 双车价值高于「两个单车」的线性叠加；车马/车炮搭配也比同子力单打独斗强
  if (rooks >= 2) score += 14;
  if (rooks >= 1 && (knights >= 1 || cannons >= 1)) score += 6;

  // 过河兵才有进攻价值（位置表给的增量太小，这里补上）
  score += pos.crossedPawns[side]! * 12;

  // 没有车炮、马又不多、兵也没了 → 残局基本赢不了，别把子力换光
  if (rooks === 0 && cannons === 0 && pawns === 0 && knights <= 1) score -= 12;

  return score;
}
