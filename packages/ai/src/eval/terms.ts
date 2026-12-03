/**
 * 位置评估项：士象齐全度、过河兵、子力协同。
 *
 * 全部在**一次 90 格扫描**里算完，双方各累加一个数。
 *
 * 刻意不做「逐个棋子的完整机动性」：那要沿四条射线数空格，实测把节点吞吐
 * 砍掉一半，搜索少算一层，净亏。机动性的收益交给搜索（多算一层自然看得更远）。
 */
import { PieceType, makeCoord, type Position } from '@jschess/engine';

/** 兵：过河与推进的奖励；越靠近对方九宫越值钱。 */
function pawnTerms(x: number, y: number, self: number): number {
  const crossed = self === 0 ? y <= 7 : y >= 8;
  if (!crossed) return 0;
  let score = 10;
  // 距离对方底线越近越好（红方 y 减小，黑方 y 增大）
  const advance = self === 0 ? 7 - y : y - 8;
  score += Math.max(0, advance) * 4;
  // 边路兵价值低
  if (x === 3 || x === 11) score -= 4;
  return score;
}

export interface TermScores {
  readonly red: number;
  readonly black: number;
}

/** 双方位置项一次算完（90 格扫描，无射线）。 */
export function positionTerms(pos: Position, safetyWeight: number): TermScores {
  let red = 0;
  let black = 0;
  let redAdvisors = 0;
  let blackAdvisors = 0;
  let redBishops = 0;
  let blackBishops = 0;
  let redRooks = 0;
  let blackRooks = 0;
  let redKnights = 0;
  let blackKnights = 0;

  for (let y = 3; y <= 12; y++) {
    for (let x = 3; x <= 11; x++) {
      const pc = pos.squares[makeCoord(x, y)]!;
      if (pc === 0) continue;

      const self: 0 | 1 = pc < 16 ? 0 : 1;
      switch (pc & 7) {
        case PieceType.ADVISOR:
          if (self === 0) redAdvisors++;
          else blackAdvisors++;
          break;
        case PieceType.BISHOP:
          if (self === 0) redBishops++;
          else blackBishops++;
          break;
        case PieceType.ROOK:
          if (self === 0) redRooks++;
          else blackRooks++;
          break;
        case PieceType.KNIGHT:
          if (self === 0) redKnights++;
          else blackKnights++;
          break;
        case PieceType.PAWN: {
          const v = pawnTerms(x, y, self);
          if (self === 0) red += v;
          else black += v;
          break;
        }
      }
    }
  }

  // 缺士象：残局里士象是「能不能守住」的关键
  red -= (2 - redAdvisors) * 14 + (2 - redBishops) * 12;
  black -= (2 - blackAdvisors) * 14 + (2 - blackBishops) * 12;

  // 双车 / 车马协同
  if (redRooks >= 2) red += 12;
  if (blackRooks >= 2) black += 12;
  if (redRooks >= 1 && redKnights >= 1) red += 4;
  if (blackRooks >= 1 && blackKnights >= 1) black += 4;

  // 士象越少，将帅越危险（用「齐全度」近似射线扫描，成本几乎为零）
  red -= Math.round((2 - redAdvisors) * 6 * safetyWeight);
  black -= Math.round((2 - blackAdvisors) * 6 * safetyWeight);

  return { red, black };
}

/** 单侧版本，给测试与残局知识用。 */
export function sideTerms(pos: Position, self: 0 | 1, safetyWeight: number): number {
  const t = positionTerms(pos, safetyWeight);
  return self === 0 ? t.red : t.black;
}
