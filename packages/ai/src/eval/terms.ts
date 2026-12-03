/**
 * 位置评估项：机动性、兵型、王安全、子力协同。
 *
 * 全部在**一次棋盘扫描**里算完，返回「某一方」的加分（另一侧同理再算一次）。
 * 不用对象聚合：每次评估都在叶子上调用，避免为几个数字分配对象。
 *
 * 数值量级对齐位置表：车≈200、马炮≈95、兵≈30。所以「一步机动性 = 1 分」
 * 是合适的——十个自由度抵得上一个兵。
 */
import { PieceType, getX, getY, makeCoord, sideTag, type Position } from '@jschess/engine';

const DIRS: readonly (readonly [number, number])[] = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
];

const KNIGHT_STEPS: readonly (readonly [number, number, number, number])[] = [
  // dx, dy, 马腿 dx, 马腿 dy
  [1, 2, 0, 1],
  [-1, 2, 0, 1],
  [1, -2, 0, -1],
  [-1, -2, 0, -1],
  [2, 1, 1, 0],
  [2, -1, 1, 0],
  [-2, 1, -1, 0],
  [-2, -1, -1, 0],
];

function onBoard(x: number, y: number): boolean {
  return x >= 3 && x <= 11 && y >= 3 && y <= 12;
}

function at(pos: Position, x: number, y: number): number {
  return onBoard(x, y) ? pos.squares[makeCoord(x, y)]! : -1;
}

/** 车：四个方向的空格数 + 能吃到的敌子。 */
function rookTerms(pos: Position, sq: number, self: number): number {
  const tag = sideTag(self);
  const x0 = getX(sq);
  const y0 = getY(sq);
  let score = 0;
  for (const [dx, dy] of DIRS) {
    let x = x0 + dx;
    let y = y0 + dy;
    while (onBoard(x, y)) {
      const pc = at(pos, x, y);
      if (pc === 0) {
        score += 1;
        x += dx;
        y += dy;
        continue;
      }
      if ((pc & tag) === 0) score += 2;
      else score -= 1;
      break;
    }
  }
  return score;
}

/** 炮：空格机动性；隔子能吃到的敌子另算。 */
function cannonTerms(pos: Position, sq: number, self: number): number {
  const tag = sideTag(self);
  const x0 = getX(sq);
  const y0 = getY(sq);
  let score = 0;
  for (const [dx, dy] of DIRS) {
    let x = x0 + dx;
    let y = y0 + dy;
    let screen = false;
    while (onBoard(x, y)) {
      const pc = at(pos, x, y);
      if (!screen) {
        if (pc === 0) {
          score += 1;
        } else {
          screen = true;
        }
      } else if (pc !== 0) {
        if ((pc & tag) === 0) score += 2;
        break;
      }
      x += dx;
      y += dy;
    }
  }
  return score;
}

/** 马：能跳到的点（含蹩腿判定）。 */
function knightTerms(pos: Position, sq: number, self: number): number {
  const tag = sideTag(self);
  const x0 = getX(sq);
  const y0 = getY(sq);
  let score = 0;
  for (const [dx, dy, lx, ly] of KNIGHT_STEPS) {
    if (!onBoard(x0 + dx, y0 + dy)) continue;
    if (at(pos, x0 + lx, y0 + ly) !== 0) continue;
    const target = at(pos, x0 + dx, y0 + dy);
    if (target === -1) continue;
    score += (target & tag) === 0 ? 2 : -1;
  }
  return score;
}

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

/** 王安全：缺士象、暴露的直线、贴脸的敌车/炮。 */
function kingSafety(pos: Position, kingSq: number, self: number): number {
  const opp = self ^ 1;
  const oppTag = sideTag(opp);
  const x0 = getX(kingSq);
  const y0 = getY(kingSq);
  let score = 0;

  for (const [dx, dy] of DIRS) {
    let x = x0 + dx;
    let y = y0 + dy;
    let blockers = 0;
    let found = 0;
    while (onBoard(x, y)) {
      const pc = at(pos, x, y);
      if (pc !== 0) {
        blockers++;
        if (blockers === 1 && (pc & oppTag) !== 0) {
          const type = pc & 7;
          if (type === PieceType.ROOK) found += 22;
          else if (type === PieceType.CANNON) found += 14;
        }
        if (blockers >= 2 && (pc & oppTag) !== 0 && (pc & 7) === PieceType.CANNON) found += 10;
        if (blockers >= 2) break;
      }
      x += dx;
      y += dy;
    }
    // 己方九宫前的直线没有子挡着，容易被竖线车炮打穿
    if (blockers === 0) found += 6;
    score -= found;
  }

  return score;
}

/**
 * 某一方（侧）的位置评估总和。不含子力，子力由 Position 增量维护。
 */
export function sideTerms(pos: Position, self: 0 | 1, safetyWeight: number): number {
  const tag = sideTag(self);
  let score = 0;
  let advisors = 0;
  let bishops = 0;
  let rooks = 0;
  let knights = 0;
  let kingSq = -1;

  for (let y = 3; y <= 12; y++) {
    for (let x = 3; x <= 11; x++) {
      const pc = pos.squares[makeCoord(x, y)]!;
      if (pc === 0 || (pc & tag) === 0) continue;

      switch (pc & 7) {
        case PieceType.KING:
          kingSq = makeCoord(x, y);
          break;
        case PieceType.ADVISOR:
          advisors++;
          break;
        case PieceType.BISHOP:
          bishops++;
          break;
        case PieceType.KNIGHT:
          knights++;
          score += knightTerms(pos, makeCoord(x, y), self);
          break;
        case PieceType.ROOK:
          rooks++;
          score += rookTerms(pos, makeCoord(x, y), self);
          break;
        case PieceType.CANNON:
          score += cannonTerms(pos, makeCoord(x, y), self);
          break;
        case PieceType.PAWN:
          score += pawnTerms(x, y, self);
          break;
      }
    }
  }

  // 缺士象：残局尤其致命
  score -= (2 - advisors) * 14;
  score -= (2 - bishops) * 12;

  // 双车 / 马车协同的轻微加分
  if (rooks >= 2) score += 12;
  if (rooks >= 1 && knights >= 1) score += 4;

  if (kingSq >= 0) score += Math.round(kingSafety(pos, kingSq, self) * safetyWeight);

  return score;
}
