/**
 * 终局判定：将死、困毙、长将、重复局面。
 *
 * 中国象棋规则要点：
 *   - 将死（checkmate）：被将军且无合法着法，被将方负。
 *   - 困毙（stalemate）：未被将军但无合法着法，**无着可走方负**（与国象判和不同）。
 *   - 长将（perpetual check）：同一局面重复达到阈值，且循环内一方每步都在将军，
 *     该方负。
 *   - 其余重复局面（长捉、长跟等）按和棋处理。
 *
 * 判定发生在每步棋之后，调用方保证 `pos` 是「刚走完一手」的状态。
 */
import { generateMoves, isChecked } from './movegen';
import type { Position } from './position';

export type GameOutcome =
  | { readonly kind: 'checkmate'; readonly winner: 0 | 1 }
  | { readonly kind: 'stalemate'; readonly winner: 0 | 1 }
  | { readonly kind: 'perpetual-check'; readonly winner: 0 | 1 }
  | { readonly kind: 'repetition' };

/** 同一局面（zobrist key+lock）出现多少次触发重复判定。 */
export const REPETITION_LIMIT = 3;

/** 当前走棋方是否还有合法着法（会临时走子再撤销）。 */
export function hasLegalMove(pos: Position): boolean {
  for (const mv of generateMoves(pos)) {
    if (pos.makeMove(mv, isChecked)) {
      pos.undoMakeMove();
      return true;
    }
  }
  return false;
}

/**
 * 第 `index` 条着法是哪一方走的。
 * 栈顶那条由「当前走棋方的对手」走出，向前按半步交替。
 */
function moverOf(pos: Position, index: number, length: number): 0 | 1 {
  const lastMover = (1 - pos.sdPlayer) as 0 | 1;
  return (length - 1 - index) % 2 === 0 ? lastMover : pos.sdPlayer;
}

/**
 * 重复局面判定。返回 null 表示重复次数还不够。
 *
 * 循环窗口取「凑满 limit 次的那一段」，在窗口内看双方是否每步都在将军：
 * 只有一方全程将军 → 该方长将判负；否则和棋。
 */
function repetitionOutcome(pos: Position, limit: number): GameOutcome | null {
  const stack = pos.moveStack;
  const len = stack.length;

  // 从近到远找出「上一步之前的局面 == 当前局面」的位置；吃子或空着后不可能再重复
  const earlier: number[] = [];
  for (let i = len - 1; i >= 1; i--) {
    const entry = stack[i]!;
    if (entry.mv === 0 || entry.captured > 0) break;
    if (entry.prevKey === pos.zobristKey && entry.prevLock === pos.zobristLock) {
      earlier.push(i);
    }
  }

  // 当前局面本身算一次，所以还需要 limit-1 次历史出现
  if (earlier.length < limit - 1) return null;

  const start = earlier[limit - 2]!;
  let redMoves = 0;
  let blackMoves = 0;
  let redAllCheck = true;
  let blackAllCheck = true;

  for (let i = start; i < len; i++) {
    const entry = stack[i]!;
    if (entry.mv === 0) return { kind: 'repetition' };
    if (moverOf(pos, i, len) === 0) {
      redMoves++;
      if (!entry.inCheck) redAllCheck = false;
    } else {
      blackMoves++;
      if (!entry.inCheck) blackAllCheck = false;
    }
  }

  if (redMoves > 0 && redAllCheck && !blackAllCheck) {
    return { kind: 'perpetual-check', winner: 1 };
  }
  if (blackMoves > 0 && blackAllCheck && !redAllCheck) {
    return { kind: 'perpetual-check', winner: 0 };
  }
  return { kind: 'repetition' };
}

/**
 * 判定当前局面的终局状态；未结束返回 null。
 * 会临时走子来检测合法着法，结束后局面恢复原样。
 */
export function adjudicate(pos: Position, limit: number = REPETITION_LIMIT): GameOutcome | null {
  if (!hasLegalMove(pos)) {
    const winner = (pos.sdPlayer === 0 ? 1 : 0) as 0 | 1;
    return pos.inCheck() ? { kind: 'checkmate', winner } : { kind: 'stalemate', winner };
  }
  return repetitionOutcome(pos, limit);
}

/** 终局归属方；和棋返回 null。 */
export function outcomeWinner(outcome: GameOutcome): 0 | 1 | null {
  return 'winner' in outcome ? outcome.winner : null;
}
