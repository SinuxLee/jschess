/**
 * 残局知识：不靠搜索也知道的几条常识。
 *
 *   - 没有攻子（车马炮兵）的一方赢不了，别为了「子力相等」硬拖；
 *   - 对方只剩士象将而自己有车/炮/兵 → 是胜势，越把对方将帅逼到角落越好；
 *   - 单车/单炮对孤将：将帅距离越近越容易成杀（象棋没有「五十步」规则帮忙）。
 *
 * 这些只是**倾向**，不是残局库；精确胜负仍交给搜索。
 */
import { PieceType, getX, getY, sideTag, type Position } from '@jschess/engine';

export interface EndgameMaterial {
  /** 车马炮兵的总数。 */
  readonly attackers: number;
  readonly rooks: number;
  readonly cannons: number;
  readonly knights: number;
  readonly pawns: number;
  readonly advisors: number;
  readonly bishops: number;
  readonly kingSq: number;
}

export function endgameMaterial(pos: Position, side: 0 | 1): EndgameMaterial {
  const tag = sideTag(side);
  let attackers = 0;
  let rooks = 0;
  let cannons = 0;
  let knights = 0;
  let pawns = 0;
  let advisors = 0;
  let bishops = 0;
  let kingSq = 0;

  for (let y = 3; y <= 12; y++) {
    for (let x = 3; x <= 11; x++) {
      const sq = (y << 4) | x;
      const pc = pos.squares[sq]!;
      if (pc === 0 || (pc & tag) === 0) continue;
      switch (pc & 7) {
        case PieceType.KING:
          kingSq = sq;
          break;
        case PieceType.ADVISOR:
          advisors++;
          break;
        case PieceType.BISHOP:
          bishops++;
          break;
        case PieceType.ROOK:
          rooks++;
          attackers++;
          break;
        case PieceType.CANNON:
          cannons++;
          attackers++;
          break;
        case PieceType.KNIGHT:
          knights++;
          attackers++;
          break;
        case PieceType.PAWN:
          pawns++;
          attackers++;
          break;
      }
    }
  }

  return { attackers, rooks, cannons, knights, pawns, advisors, bishops, kingSq };
}

function kingDistance(pos: Position, a: EndgameMaterial, b: EndgameMaterial): number {
  if (a.kingSq === 0 || b.kingSq === 0) return 9;
  return Math.abs(getX(a.kingSq) - getX(b.kingSq)) + Math.abs(getY(a.kingSq) - getY(b.kingSq));
}

/**
 * 残局加减分（某一方视角）。返回 0 表示「没有特别结论，交给搜索」。
 */
export function endgameTerm(pos: Position, side: 0 | 1): number {
  const mine = endgameMaterial(pos, side);
  const theirs = endgameMaterial(pos, (side ^ 1) as 0 | 1);

  // 双方都没有攻子：理论和棋，别为了「多一个士」乱走
  if (mine.attackers === 0 && theirs.attackers === 0) return 0;

  // 自己没有攻子：赢不了，权重上压低（避免把局面走成「子力相等但必和」）
  if (mine.attackers === 0) return -45;

  // 对方没有攻子：自己是胜势，越接近对方将帅越好
  if (theirs.attackers === 0) {
    const dist = kingDistance(pos, mine, theirs);
    let score = 30 + Math.max(0, 7 - dist) * 8;
    // 车兵 / 单车这类基本杀法再加一点，避免在成杀前随手兑子
    if (mine.rooks >= 1) score += 18;
    if (mine.rooks === 0 && mine.cannons === 0 && mine.knights === 0 && mine.pawns <= 1) {
      score -= 25; // 单兵对孤将多半赢不了
    }
    return score;
  }

  return 0;
}
