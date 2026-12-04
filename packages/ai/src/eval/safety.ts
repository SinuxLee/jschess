/**
 * 王安全：将帅暴露程度。
 *
 * 与结构项不同，这一项**必须看格子**（谁在将帅的线上、敌子离九宫多近），
 * 成本比读几个计数高一个数量级。所以它不参与每个叶子的评估——外层用
 * 「懒评价」判断：分值已经远离窗口时直接跳过（见 eval/index.ts）。
 *
 * 只扫将帅身边，不做全盘威胁分析：象棋的杀法密度太高，全盘威胁分析在
 * 叶子上不划算，交给搜索的将军延伸。
 */
import { PieceType, getX, getY, type Position } from '@jschess/engine';

const KING_DELTA = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

function at(pos: Position, x: number, y: number): number {
  if (x < 3 || x > 11 || y < 3 || y > 12) return -1;
  return pos.squares[((y << 4) | x) as number]!;
}

/**
 * 某一方的将帅安全分（正数 = 安全，负数 = 危险）。
 *
 * 三条判据：
 *   1. 士象贴身保护（每缺一个都是窟窿）；
 *   2. 四条射线被对方车/炮直击（车 -30，炮隔一子 -18）；
 *   3. 敌方攻子在两格内逼近九宫（每个 -6）。
 */
export function kingSafety(pos: Position, side: 0 | 1): number {
  const sq = side === 0 ? pos.kingRed : pos.kingBlack;
  if (sq < 0) return 0;

  const x = getX(sq);
  const y = getY(sq);
  const oppTag = side === 0 ? 16 : 8;
  const ownTag = side === 0 ? 8 : 16;
  let score = 0;

  // 1) 士象是否在身边：士在八邻格（斜走但初始就贴着），象在田字格
  for (const [dx, dy] of [
    [-1, -1],
    [-1, 0],
    [-1, 1],
    [0, -1],
    [0, 1],
    [1, -1],
    [1, 0],
    [1, 1],
  ] as const) {
    const pc = at(pos, x + dx, y + dy);
    if (pc > 0 && pc === ownTag + PieceType.ADVISOR) score += 6;
  }
  for (const [dx, dy] of [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ] as const) {
    const far = at(pos, x + dx * 2, y + dy * 2);
    if (far > 0 && far === ownTag + PieceType.BISHOP) score += 4;
  }

  // 2) 四条射线：车贴线最危险，炮隔子打也是
  for (const [dx, dy] of KING_DELTA) {
    let cx = x + dx;
    let cy = y + dy;
    let screen = false;
    while (cx >= 3 && cx <= 11 && cy >= 3 && cy <= 12) {
      const pc = at(pos, cx, cy);
      if (pc > 0) {
        if (!screen) {
          if (pc === oppTag + PieceType.ROOK) score -= 30;
          screen = true;
        } else {
          if (pc === oppTag + PieceType.CANNON) score -= 18;
          break;
        }
      }
      cx += dx;
      cy += dy;
    }
  }

  // 3) 敌方攻子逼近
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const pc = at(pos, x + dx, y + dy);
      if (pc <= 0 || (pc & oppTag) === 0) continue;
      const type = pc & 7;
      if (type === PieceType.ROOK || type === PieceType.CANNON || type === PieceType.KNIGHT) {
        score -= 6;
      }
    }
  }

  // 钳到 ±60：懒评价要按「最多能翻多少分」留余量，不封顶的话余量得留到 150，
  // 那就等于关掉了懒评价（每个叶子都算）。60 ≈ 两个兵，够表达「危险」。
  return score > 60 ? 60 : score < -60 ? -60 : score;
}

/** 双方的将帅安全差（红方视角）。 */
export function kingSafetyDiff(pos: Position): number {
  return kingSafety(pos, 0) - kingSafety(pos, 1);
}
