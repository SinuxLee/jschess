import { describe, it, expect } from 'vitest';
import { Position } from './position';
import { fromFen } from './fen';
import { isChecked } from './movegen';
import { evaluate, repValue, mateValue } from './evaluate';
import { MATE_VALUE, DRAW_VALUE, ADVANCED_VALUE } from '../primitives/constants';
import { makeCoord } from '../primitives/coords';
import { makePiece } from '../primitives/piece';
import { PieceType, Color } from '../primitives/constants';

describe('evaluate', () => {
  it('empty board: returns ADVANCED_VALUE (tempo bonus)', () => {
    const p = new Position();
    expect(evaluate(p)).toBe(ADVANCED_VALUE);
  });

  it('extra red rook: positive when RED to move', () => {
    const p = new Position();
    p.addPiece(makeCoord(7, 10), makePiece(PieceType.ROOK, Color.RED), false);
    expect(evaluate(p)).toBeGreaterThan(0);
  });

  it('symmetry: mirrored kings score ADVANCED_VALUE', () => {
    const p = new Position();
    p.addPiece(makeCoord(4, 10), makePiece(PieceType.KING, Color.RED), false);
    p.addPiece(makeCoord(4, 5), makePiece(PieceType.KING, Color.BLACK), false);
    expect(p.vlRed).toBe(p.vlBlack);
    expect(evaluate(p)).toBe(ADVANCED_VALUE);
  });

  it('mateValue: in check at distance 0 returns -MATE_VALUE', () => {
    const p = new Position();
    p.setIrrev(true);
    expect(mateValue(p)).toBe(-MATE_VALUE);
  });

  it('mateValue: stalemate (not in check) returns -DRAW_VALUE', () => {
    const p = new Position();
    p.setIrrev(false);
    expect(mateValue(p)).toBe(-DRAW_VALUE);
  });

  it('repValue: no history → 0', () => {
    const p = new Position();
    expect(repValue(p)).toBe(0);
  });

  it('repValue: 同一局面重复时给出非零分', () => {
    const p = new Position();
    fromFen(p, '4k4/9/9/9/9/R8/9/9/9/1K7 w - - 0 1', isChecked);
    const a8 = makeCoord(3, 8);
    const a9 = makeCoord(3, 9);
    const e1 = makeCoord(7, 3);
    const d1 = makeCoord(6, 3);
    const cycle: Array<[number, number]> = [
      [a8, a9],
      [e1, d1],
      [a9, a8],
      [d1, e1],
    ];
    for (const [from, to] of cycle) {
      p.makeMove(from | (to << 8), isChecked);
    }
    // 一轮之后回到原局面，搜索侧会把它当作重复分（负值 = 对走棋方不利）
    expect(repValue(p, 1)).not.toBe(0);
    expect(repValue(p, 5)).toBe(0);
  });

  it('repValue: 吃子之前的局面不参与重复判断', () => {
    const p = new Position();
    fromFen(p, '4k4/9/9/9/9/R8/9/9/9/1K7 w - - 0 1', isChecked);
    p.squares[makeCoord(3, 9)] = makePiece(PieceType.PAWN, Color.BLACK);
    p.makeMove(makeCoord(3, 8) | (makeCoord(3, 9) << 8), isChecked);
    expect(repValue(p)).toBe(0);
  });
});
