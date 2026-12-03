/**
 * 新旧引擎对弈赛。用来回答唯一有意义的问题：这次改动到底变强了还是变弱了。
 *
 * 规则：
 *   - 每局从固定的开局线开始（否则两台确定性引擎会一棋不差地重复同一盘），
 *     并且同一批开局红黑交替，抵消先手优势。
 *   - 双方思考预算相同，超过 `maxPlies` 判和。
 *   - 抛出的非法着法视为该方判负（引擎 bug 不该伪装成和棋）。
 *
 * 输出：得分率与 Elo 差（胜 1 / 和 0.5）。
 */
import {
  Position,
  fromFen,
  isChecked,
  makeCoord,
  makeMove,
  adjudicate,
  outcomeWinner,
} from '@jschess/engine';
import { baselinePlayer, currentPlayer } from './players';
import type { Player, PlayerFactory } from './player';

export const INITIAL_FEN = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

/** 开局线：几手正常开局，只为了让每局不同，不参与评估。 */
export const OPENING_LINES: readonly (readonly [number, number, number, number][])[] = [
  [
    [10, 10, 7, 10], // 炮二平五
    [10, 3, 9, 5], // 马8进7
  ],
  [
    [4, 10, 7, 10], // 炮八平五
    [4, 3, 5, 5], // 马2进3
  ],
  [
    [5, 9, 5, 8], // 兵七进一
    [9, 6, 9, 7], // 卒7进1
  ],
  [
    [4, 12, 5, 10], // 马八进七
    [10, 3, 9, 5], // 马8进7
  ],
  [
    [9, 12, 7, 10], // 相三进五
    [10, 5, 7, 5], // 炮8平5
  ],
  [
    [7, 12, 5, 10], // 相七进五
    [4, 5, 7, 5], // 炮2平5
  ],
];

export interface GameResult {
  readonly winner: 'a' | 'b' | 'draw';
  readonly plies: number;
  readonly reason: string;
  readonly opening: number;
}

export interface MatchResult {
  readonly games: number;
  readonly winsA: number;
  readonly winsB: number;
  readonly draws: number;
  readonly scoreA: number;
  readonly eloDiff: number;
  readonly results: readonly GameResult[];
  readonly elapsedMs: number;
}

export interface MatchOptions {
  readonly games?: number;
  /** 固定深度对比（与时间无关），用来把「棋力」和「时间管理」分开看。 */
  readonly depth?: number;
  readonly millis?: number;
  /** B 方的思考预算；默认与 A 相同。用来做「等墙钟时间」对比。 */
  readonly millisB?: number;
  readonly maxPlies?: number;
  readonly a?: PlayerFactory;
  readonly b?: PlayerFactory;
  /** 进度回调（CLI 用来打印每局结果）。 */
  readonly onGame?: (r: GameResult, index: number) => void;
}

function applyLine(
  pos: Position,
  line: readonly (readonly [number, number, number, number])[],
): void {
  for (const [x1, y1, x2, y2] of line) {
    const mv = makeMove(makeCoord(x1, y1), makeCoord(x2, y2));
    if (!pos.makeMove(mv, isChecked)) {
      throw new Error(`开局面着法非法: (${x1},${y1})->(${x2},${y2})`);
    }
  }
}

/** 打一局。`aIsRed` 决定 A 执红还是执黑。 */
export function playOneGame(
  a: Player,
  b: Player,
  aIsRed: boolean,
  millis: number,
  maxPlies: number,
  lineIndex: number,
  depth = 0,
  millisB = -1,
): GameResult {
  const pos = new Position();
  fromFen(pos, INITIAL_FEN, isChecked);
  applyLine(pos, OPENING_LINES[lineIndex % OPENING_LINES.length]!);

  const red = aIsRed ? a : b;
  const black = aIsRed ? b : a;
  const winnerSide = (side: 0 | 1): 'a' | 'b' => {
    const redWon = side === 0;
    return redWon === aIsRed ? 'a' : 'b';
  };

  let plies = 0;
  while (plies < maxPlies) {
    const mover = pos.sdPlayer === 0 ? red : black;
    const budget = mover === red ? millis : millisB > 0 ? millisB : millis;
    const mv = mover.move(pos, budget, depth);
    if (!mv) {
      return {
        winner: pos.sdPlayer === 0 ? 'b' : 'a',
        plies,
        reason: 'no-move',
        opening: lineIndex,
      };
    }
    if (!pos.makeMove(mv, isChecked)) {
      // 返回非法着法：判该方负，测试里会因此暴露出来
      return {
        winner: pos.sdPlayer === 0 ? 'b' : 'a',
        plies,
        reason: `illegal-move(${mover.name})`,
        opening: lineIndex,
      };
    }
    plies++;

    const outcome = adjudicate(pos);
    if (outcome !== null) {
      const w = outcomeWinner(outcome);
      if (w === null) return { winner: 'draw', plies, reason: outcome.kind, opening: lineIndex };
      return { winner: winnerSide(w), plies, reason: outcome.kind, opening: lineIndex };
    }
  }
  return { winner: 'draw', plies, reason: 'ply-limit', opening: lineIndex };
}

export function playMatch(opts: MatchOptions = {}): MatchResult {
  const games = opts.games ?? 20;
  const millis = opts.millis ?? 100;
  const millisB = opts.millisB ?? millis;
  const maxPlies = opts.maxPlies ?? 300;
  const depth = opts.depth ?? 0;
  const aFactory = opts.a ?? currentPlayer;
  const bFactory = opts.b ?? baselinePlayer;

  const a = aFactory();
  const b = bFactory();
  const results: GameResult[] = [];
  const t0 = Date.now();

  for (let i = 0; i < games; i++) {
    const r = playOneGame(a, b, i % 2 === 0, millis, maxPlies, Math.floor(i / 2), depth, millisB);
    results.push(r);
    opts.onGame?.(r, i);
  }

  const winsA = results.filter((r) => r.winner === 'a').length;
  const winsB = results.filter((r) => r.winner === 'b').length;
  const draws = results.filter((r) => r.winner === 'draw').length;
  const scoreA = (winsA + draws / 2) / games;

  return {
    games,
    winsA,
    winsB,
    draws,
    scoreA,
    eloDiff: eloDiff(scoreA),
    results,
    elapsedMs: Date.now() - t0,
  };
}

/** 得分率 → Elo 差。0 / 1 会被夹到 1/(2n) 级别，避免无穷大。 */
export function eloDiff(score: number, games = 0): number {
  const eps = games > 0 ? 0.5 / games : 0.01;
  const s = Math.min(1 - eps, Math.max(eps, score));
  return Math.round(400 * Math.log10(s / (1 - s)));
}
