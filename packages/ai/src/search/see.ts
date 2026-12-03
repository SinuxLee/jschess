/**
 * SEE（Static Exchange Evaluation，简化版）。
 *
 * 完整 SEE 要做「换子序列」递归；这里只回答搜索真正需要的两件事：
 *   1. 这手吃子是不是**净赚**（用于排序与 qsearch 剪枝）；
 *   2. 被吃的格子**是否有人保**。
 *
 * 近似规则：`得分 = 吃到的子 − （目标格被对方保住 ? 我方攻击子的价值 : 0）`。
 * 对排序和「明显亏子的吃子别搜」足够，且比完整 SEE 快一个数量级。
 */
import {
  PieceType,
  getX,
  getY,
  isInFort,
  makeCoord,
  oppTag,
  sideTag,
  type Position,
} from '@jschess/engine';
import { EVAL_PIECE_VALUES } from '../eval/material';

const KING_DELTA = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;
const ADVISOR_DELTA = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
] as const;
const KNIGHT_DELTA = [
  [-1, -2],
  [1, -2],
  [-1, 2],
  [1, 2],
  [-2, -1],
  [-2, 1],
  [2, -1],
  [2, 1],
] as const;

function at(pos: Position, x: number, y: number): number {
  if (x < 3 || x > 11 || y < 3 || y > 12) return -1;
  return pos.squares[makeCoord(x, y)]!;
}

function ofType(pc: number, side: number, type: PieceType): boolean {
  return pc > 0 && pc === sideTag(side) + type;
}

/**
 * 目标格 `sq` 被 `side` 方最小的攻击子价值；没人攻击返回 0。
 * 只看「一步能吃到」，不考虑换子顺序。
 */
export function minAttackerValue(pos: Position, sq: number, side: number): number {
  const x = getX(sq);
  const y = getY(sq);
  let best = 0;
  const take = (pc: number): void => {
    const v = EVAL_PIECE_VALUES[pc & 7] ?? 0;
    if (v < EVAL_PIECE_VALUES[PieceType.KING]! && (best === 0 || v < best)) best = v;
  };

  // 兵/卒：正前方与左右（简化：都当作能攻击，略保守）
  const pawnY = side === 0 ? y + 1 : y - 1;
  const pawn = at(pos, x, pawnY);
  if (pawn > 0 && ofType(pawn, side, PieceType.PAWN)) take(pawn);
  for (const dx of [-1, 1]) {
    const pc = at(pos, x + dx, y);
    if (pc > 0 && ofType(pc, side, PieceType.PAWN)) take(pc);
  }

  // 将/帅
  for (const [dx, dy] of KING_DELTA) {
    const pc = at(pos, x + dx, y + dy);
    if (pc > 0 && ofType(pc, side, PieceType.KING) && isInFort(makeCoord(x + dx, y + dy))) {
      take(pc);
    }
  }

  // 士
  for (const [dx, dy] of ADVISOR_DELTA) {
    const pc = at(pos, x + dx, y + dy);
    if (pc > 0 && ofType(pc, side, PieceType.ADVISOR)) take(pc);
  }

  // 相/象：隔一个空点
  for (const [dx, dy] of ADVISOR_DELTA) {
    const pc = at(pos, x + dx * 2, y + dy * 2);
    if (pc > 0 && ofType(pc, side, PieceType.BISHOP) && at(pos, x + dx, y + dy) === 0) take(pc);
  }

  // 马：注意「蹩马腿」是在马那一侧
  for (const [dx, dy] of KNIGHT_DELTA) {
    const pc = at(pos, x + dx, y + dy);
    if (pc <= 0 || !ofType(pc, side, PieceType.KNIGHT)) continue;
    const legX = x + dx - Math.sign(dx) * (Math.abs(dx) === 2 ? 1 : 0);
    const legY = y + dy - Math.sign(dy) * (Math.abs(dy) === 2 ? 1 : 0);
    if (at(pos, legX, legY) === 0) take(pc);
  }

  // 车/炮：沿四条直线扫
  for (const [dx, dy] of KING_DELTA) {
    let cx = x + dx;
    let cy = y + dy;
    let screen = false;
    while (cx >= 3 && cx <= 11 && cy >= 3 && cy <= 12) {
      const pc = pos.squares[makeCoord(cx, cy)]!;
      if (pc !== 0) {
        if (!screen) {
          if (ofType(pc, side, PieceType.ROOK)) take(pc);
          screen = true;
        } else {
          if (ofType(pc, side, PieceType.CANNON)) take(pc);
          break;
        }
      }
      cx += dx;
      cy += dy;
    }
  }

  return best;
}

/**
 * 简化 SEE 分：正数代表这手吃子净赚，负数代表可能亏。
 * 只用于排序与剪枝，所以不追求换子序列的精确值。
 */
export function seeScore(pos: Position, mv: number): number {
  const src = mv & 0xff;
  const dst = mv >> 8;
  const victim = pos.squares[dst]!;
  if (victim === 0) return 0;

  const victimValue = EVAL_PIECE_VALUES[victim & 7] ?? 0;
  const attackerValue = EVAL_PIECE_VALUES[pos.squares[src]! & 7] ?? 0;
  // 目标格被对方保着吗？oppTag(pos.sdPlayer) 是「对方的棋子标记」
  const defended = minAttackerValue(pos, dst, pos.sdPlayer === 0 ? 1 : 0) > 0;
  return victimValue - (defended ? attackerValue : 0);
}

/** 目标格是否被 `side` 方保护（给评估的「坏子」项用）。 */
export function isDefended(pos: Position, sq: number, side: number): boolean {
  return minAttackerValue(pos, sq, side) > 0;
}

export { oppTag };
