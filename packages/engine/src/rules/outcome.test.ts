import { describe, it, expect } from 'vitest';
import { Position } from './position';
import { fromFen, toFen } from './fen';
import { isChecked } from './movegen';
import { makeCoord, makeMove } from '../primitives';
import { adjudicate, hasLegalMove, outcomeWinner, REPETITION_LIMIT } from './outcome';

const load = (fen: string): Position => {
  const p = new Position();
  fromFen(p, fen, isChecked);
  return p;
};
const sq = (x: number, y: number) => makeCoord(x, y);

/** 依次走完一串着法，返回每步之后的 adjudicate 结果。 */
function playAll(pos: Position, moves: Array<[number, number]>) {
  return moves.map(([from, to]) => {
    const ok = pos.makeMove(makeMove(from, to), isChecked);
    expect(ok).toBe(true);
    return adjudicate(pos);
  });
}

describe('adjudicate — 终局判定', () => {
  it('开局无终局，且检测过程不改变局面', () => {
    const p = load('rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1');
    const before = toFen(p);
    expect(adjudicate(p)).toBeNull();
    expect(toFen(p)).toBe(before);
    expect(hasLegalMove(p)).toBe(true);
  });

  it('将死：被将军且无合法着法，对方胜', () => {
    // 车 i4 -> g4 将死黑将
    const p = load('3k1R3/9/9/9/9/9/9/9/9/3K5 w - - 0 1');
    expect(p.makeMove(makeMove(sq(8, 3), sq(6, 3)), isChecked)).toBe(true);
    expect(p.inCheck()).toBe(true);
    expect(adjudicate(p)).toEqual({ kind: 'checkmate', winner: 0 });
  });

  it('困毙：未被将军但无子可走，无着方可走方负', () => {
    // 黑将 e1 被红双车封死所有逃格，但自身未受将军
    const p = load('4k4/3R1R3/9/9/9/9/9/9/9/1K7 b - - 0 1');
    expect(p.inCheck()).toBe(false);
    expect(hasLegalMove(p)).toBe(false);
    expect(adjudicate(p)).toEqual({ kind: 'stalemate', winner: 0 });
  });

  it('长将：一方循环将军，重复达标后判该方负', () => {
    const p = load('4k4/9/9/9/9/3R5/9/9/9/1K7 w - - 0 1');
    const d8 = sq(6, 8);
    const e8 = sq(7, 8);
    const e1 = sq(7, 3);
    const d1 = sq(6, 3);

    // 两轮将军循环（8 个半回合）后局面第三次出现
    const outs = playAll(p, [
      [d8, e8],
      [e1, d1],
      [e8, d8],
      [d1, e1],
      [d8, e8],
      [e1, d1],
      [e8, d8],
      [d1, e1],
    ]);

    expect(outs.slice(0, 7).every((o) => o === null)).toBe(true);
    expect(outs[7]).toEqual({ kind: 'perpetual-check', winner: 1 });
  });

  it('重复局面但双方都没将军 → 和棋', () => {
    const p = load('4k4/9/9/9/9/R8/9/9/9/1K7 w - - 0 1');
    const a8 = sq(3, 8);
    const a9 = sq(3, 9);
    const e1 = sq(7, 3);
    const d1 = sq(6, 3);

    const outs = playAll(p, [
      [a8, a9],
      [e1, d1],
      [a9, a8],
      [d1, e1],
      [a8, a9],
      [e1, d1],
      [a9, a8],
      [d1, e1],
    ]);

    expect(outs.at(-1)).toEqual({ kind: 'repetition' });
    expect(outs.slice(0, 7).every((o) => o === null)).toBe(true);
  });

  it('重复阈值可配置：limit=2 时第二次出现即判和', () => {
    const p = load('4k4/9/9/9/9/R8/9/9/9/1K7 w - - 0 1');
    const a8 = sq(3, 8);
    const a9 = sq(3, 9);
    const e1 = sq(7, 3);
    const d1 = sq(6, 3);

    p.makeMove(makeMove(a8, a9), isChecked);
    p.makeMove(makeMove(e1, d1), isChecked);
    p.makeMove(makeMove(a9, a8), isChecked);
    p.makeMove(makeMove(d1, e1), isChecked);
    expect(adjudicate(p, 3)).toBeNull();
    expect(adjudicate(p, REPETITION_LIMIT - 1)).toEqual({ kind: 'repetition' });
  });

  it('吃子会重置重复计数：吃子之前的局面不再参与判断', () => {
    const p = load('4k4/9/9/9/9/R8/9/9/9/1K7 w - - 0 1');
    // 手工在 a9 放一枚黑卒，车吃掉它之后历史被截断
    p.squares[sq(3, 9)] = 16 + 6;
    p.makeMove(makeMove(sq(3, 8), sq(3, 9)), isChecked);
    expect(p.captured()).toBe(true);
    expect(adjudicate(p, 2)).toBeNull();
  });

  it('outcomeWinner 区分数胜负与和棋', () => {
    expect(outcomeWinner({ kind: 'checkmate', winner: 1 })).toBe(1);
    expect(outcomeWinner({ kind: 'stalemate', winner: 0 })).toBe(0);
    expect(outcomeWinner({ kind: 'perpetual-check', winner: 0 })).toBe(0);
    expect(outcomeWinner({ kind: 'repetition' })).toBeNull();
  });
});
