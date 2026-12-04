import { describe, it, expect } from 'vitest';
import { Position } from './position';
import { generateCaptures, generateEvasions, generateMoves, isChecked } from './movegen';
import { fromFen } from './fen';
import { makeCoord } from '../primitives/coords';
import { makePiece } from '../primitives/piece';
import { PieceType, Color } from '../primitives/constants';
import { makeMove, moveDst, moveSrc } from '../primitives/move';

describe('generateMoves — pseudo-legal moves', () => {
  it('lone red rook in empty board: nonzero ray moves, all from source', () => {
    const p = new Position();
    p.addPiece(makeCoord(7, 7), makePiece(PieceType.ROOK, Color.RED), false);
    const moves = generateMoves(p);
    expect(moves.length).toBeGreaterThan(10);
    for (const mv of moves) {
      expect(moveSrc(mv)).toBe(makeCoord(7, 7));
    }
  });

  it('red king in palace: limited to fort-legal destinations', () => {
    const p = new Position();
    p.addPiece(makeCoord(7, 12), makePiece(PieceType.KING, Color.RED), false);
    const moves = generateMoves(p);
    expect(moves.length).toBe(3);
  });
});

describe('isChecked — king safety', () => {
  it('red king attacked by black rook on same file → in check', () => {
    const p = new Position();
    p.addPiece(makeCoord(4, 12), makePiece(PieceType.KING, Color.RED), false);
    p.addPiece(makeCoord(4, 3), makePiece(PieceType.ROOK, Color.BLACK), false);
    expect(isChecked(p)).toBe(true);
  });

  it('red king not attacked when ally blocks → not in check', () => {
    const p = new Position();
    p.addPiece(makeCoord(4, 12), makePiece(PieceType.KING, Color.RED), false);
    p.addPiece(makeCoord(4, 3), makePiece(PieceType.ROOK, Color.BLACK), false);
    p.addPiece(makeCoord(4, 7), makePiece(PieceType.PAWN, Color.RED), false);
    expect(isChecked(p)).toBe(false);
  });

  it('flying kings (same file, no pieces between) → red in check', () => {
    const p = new Position();
    p.addPiece(makeCoord(7, 12), makePiece(PieceType.KING, Color.RED), false);
    p.addPiece(makeCoord(7, 3), makePiece(PieceType.KING, Color.BLACK), false);
    expect(isChecked(p)).toBe(true);
  });
});

describe('generateCaptures — 只出吃子', () => {
  const FENS = [
    'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1',
    '2bakcb2/1n1C1R3/9/4C4/2p1p1p2/9/2N6/6n2/3pAp1r1/4K3c w - - 0 1',
    '4k4/9/9/9/4r4/9/4R4/9/9/3K5 w - - 0 1',
    'r1ea1a3/4kh3/2h1b4/p1p1p3p/6p2/9/P1P1P1P1P/1C2C1H2/9/RHBAKAE1R b - - 0 1',
  ];

  it('与「全量着法里挑吃子」逐条一致（不重不漏）', () => {
    for (const fen of FENS) {
      const p = new Position();
      fromFen(p, fen, isChecked);
      const expected = generateMoves(p).filter((mv) => p.squares[moveDst(mv)]! !== 0);
      const actual = generateCaptures(p);
      expect(actual.length).toBe(new Set(actual).size);
      expect([...actual].sort()).toEqual([...expected].sort());
      for (const mv of actual) expect(p.squares[moveDst(mv)]!).not.toBe(0);
    }
  });

  it('空盘上没有吃子', () => {
    const p = new Position();
    p.addPiece(makeCoord(7, 7), makePiece(PieceType.ROOK, Color.RED), false);
    expect(generateCaptures(p)).toEqual([]);
  });

  it('炮必须隔一子才能吃，直接贴着吃不到', () => {
    const p = new Position();
    p.addPiece(makeCoord(7, 9), makePiece(PieceType.CANNON, Color.RED), false);
    p.addPiece(makeCoord(7, 9 - 4), makePiece(PieceType.ROOK, Color.BLACK), false);
    // 炮与车之间没有炮架 → 不能吃
    expect(generateCaptures(p)).toEqual([]);
    // 中间放一个炮架 → 可以吃
    p.addPiece(makeCoord(7, 7), makePiece(PieceType.PAWN, Color.RED), false);
    expect(generateCaptures(p)).toEqual([makeMove(makeCoord(7, 9), makeCoord(7, 5))]);
  });
});

describe('generateEvasions — 被将时的候选集', () => {
  const legalOf = (p: Position): number[] => {
    const out: number[] = [];
    for (const mv of generateMoves(p)) {
      if (p.makeMove(mv, isChecked)) {
        p.undoMakeMove();
        out.push(mv);
      }
    }
    return out.sort((a, b) => a - b);
  };

  it('在大量被将局面上与「全部合法着法」完全一致', () => {
    // 固定种子的伪随机走子，走到被将的局面就比对一次
    let seed = 12345;
    const rnd = (n: number): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };

    let checked = 0;
    for (let g = 0; g < 8; g++) {
      const p = new Position();
      fromFen(
        p,
        'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1',
        isChecked,
      );
      for (let ply = 0; ply < 120; ply++) {
        if (p.inCheck()) {
          const expected = legalOf(p);
          const evasions = generateEvasions(p);
          const actual: number[] = [];
          for (const mv of evasions) {
            if (p.makeMove(mv, isChecked)) {
              p.undoMakeMove();
              actual.push(mv);
            }
          }
          expect(actual.sort((a, b) => a - b)).toEqual(expected);
          checked++;
          if (checked >= 150) return;
        }
        const moves = legalOf(p);
        if (moves.length === 0) break;
        p.makeMove(moves[rnd(moves.length)]!, isChecked);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
