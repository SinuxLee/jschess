/**
 * 残局知识：不靠搜索也知道的几条常识。
 *
 *   - 没有攻子（车马炮兵）的一方赢不了，别为了「子力相等」硬拖；
 *   - 对方只剩士象将而自己有车/炮/兵 → 是胜势，越把对方将帅逼到角落越好；
 *   - 单车/单炮对孤将：将帅距离越近越容易成杀（象棋没有「五十步」规则帮忙）。
 *
 * 这些只是**倾向**，不是残局库；精确胜负仍交给搜索。
 *
 * 子力统计直接读 `Position.pieceCount`（走子时增量维护），不再扫盘。
 */
import { getX, getY, type Position } from '@jschess/engine';

const KNIGHT = 3;
const ROOK = 4;
const CANNON = 5;
const PAWN = 6;

function attackersOf(c: Int8Array, base: number): number {
  return c[base + ROOK]! + c[base + CANNON]! + c[base + KNIGHT]! + c[base + PAWN]!;
}

/** 将帅曼哈顿距离；缺帅返回 9（当作「很远」，不给加分）。 */
function kingDistance(pos: Position): number {
  if (pos.kingRed < 0 || pos.kingBlack < 0) return 9;
  return (
    Math.abs(getX(pos.kingRed) - getX(pos.kingBlack)) +
    Math.abs(getY(pos.kingRed) - getY(pos.kingBlack))
  );
}

/**
 * 残局加减分（某一方视角）。返回 0 表示「没有特别结论，交给搜索」。
 */
export function endgameTerm(pos: Position, side: 0 | 1): number {
  const c = pos.pieceCount;
  const mine = attackersOf(c, side * 7);
  const theirs = attackersOf(c, ((side ^ 1) as 0 | 1) * 7);

  // 双方都没有攻子：理论和棋，别为了「多一个士」乱走
  if (mine === 0 && theirs === 0) return 0;

  // 自己没有攻子：赢不了，权重上压低（避免把局面走成「子力相等但必和」）
  if (mine === 0) return -45;

  // 对方没有攻子：自己是胜势，越接近对方将帅越好
  if (theirs === 0) {
    const base = side * 7;
    const rooks = c[base + ROOK]!;
    let score = 30 + Math.max(0, 7 - kingDistance(pos)) * 8;
    // 车兵 / 单车这类基本杀法再加一点，避免在成杀前随手兑子
    if (rooks >= 1) score += 18;
    if (rooks === 0 && c[base + CANNON]! === 0 && c[base + KNIGHT]! === 0 && c[base + PAWN]! <= 1) {
      score -= 25; // 单兵对孤将多半赢不了
    }
    return score;
  }

  return 0;
}
