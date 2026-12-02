import { describe, it, expect } from 'vitest';
import { Position } from '../rules/position';
import { fromFen } from '../rules/fen';
import { isChecked } from '../rules/movegen';
import { makeCoord, getY } from '../primitives/coords';
import { makeMove } from '../primitives/move';
import { PieceType, Color } from '../primitives/constants';
import { makePiece } from '../primitives/piece';
import { chineseMove, fileOf } from './chinese';

const INITIAL = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

function pos(fen = INITIAL): Position {
  const p = new Position();
  fromFen(p, fen, isChecked);
  return p;
}

const at = (x: number, y: number) => makeCoord(x, y);
const mvp = (p: Position, x1: number, y1: number, x2: number, y2: number) =>
  chineseMove(p, makeMove(at(x1, y1), at(x2, y2)));

describe('fileOf', () => {
  it('红方从右往左数，黑方也从自己的右侧数', () => {
    expect(fileOf(11, 0)).toBe(1);
    expect(fileOf(3, 0)).toBe(9);
    expect(fileOf(3, 1)).toBe(1);
    expect(fileOf(11, 1)).toBe(9);
  });
});

describe('chineseMove — 开局常见着法', () => {
  it('红炮平中：炮二平五', () => {
    expect(mvp(pos(), 10, 10, 7, 10)).toBe('炮二平五');
  });

  it('黑炮平中：炮8平5', () => {
    expect(mvp(pos(), 10, 5, 7, 5)).toBe('炮8平5');
  });

  it('进兵：兵九进一 / 卒1进1', () => {
    expect(mvp(pos(), 3, 9, 3, 8)).toBe('兵九进一');
    expect(mvp(pos(), 3, 6, 3, 7)).toBe('卒1进1');
  });

  it('跳马写目标纵线：马八进七 / 马2进3', () => {
    expect(mvp(pos(), 4, 12, 5, 10)).toBe('马八进七');
    expect(mvp(pos(), 4, 3, 5, 5)).toBe('马2进3');
  });

  it('仕与士：仕六进五 / 士4进5', () => {
    expect(mvp(pos(), 6, 12, 7, 11)).toBe('仕六进五');
    expect(mvp(pos(), 6, 3, 7, 4)).toBe('士4进5');
  });

  it('相与象：相七进五 / 象3进5', () => {
    expect(mvp(pos(), 5, 12, 7, 10)).toBe('相七进五');
    expect(mvp(pos(), 5, 3, 7, 5)).toBe('象3进5');
  });

  it('直行子写步数：车九进二 / 车1进2', () => {
    expect(mvp(pos(), 3, 12, 3, 10)).toBe('车九进二');
    expect(mvp(pos(), 3, 3, 3, 5)).toBe('车1进2');
  });
});

describe('chineseMove — 进退平', () => {
  it('后退与横走', () => {
    const p = pos('9/9/9/9/9/9/9/9/9/3K5 w - - 0 1');
    p.squares[at(3, 6)] = makePiece(PieceType.ROOK, Color.RED);
    expect(mvp(p, 3, 6, 3, 9)).toBe('车九退三');
    expect(mvp(p, 3, 6, 6, 6)).toBe('车九平六');
  });

  it('黑方「进」是 y 增大', () => {
    const p = pos('3k5/9/9/9/9/9/9/9/9/9 b - - 0 1');
    p.squares[at(7, 8)] = makePiece(PieceType.ROOK, Color.BLACK);
    expect(mvp(p, 7, 8, 7, 10)).toBe('车5进2');
    expect(mvp(p, 7, 8, 7, 6)).toBe('车5退2');
  });
});

describe('chineseMove — 同线多子用前后', () => {
  it('两条同线兵：前兵 / 后兵', () => {
    const p = pos('9/9/9/P8/9/P8/9/9/9/3K5 w - - 0 1');
    // 红方「前」= 更靠近黑方底线 = y 更小
    expect(getY(at(3, 6))).toBeLessThan(getY(at(3, 8)));
    expect(mvp(p, 3, 6, 3, 5)).toBe('前兵进一');
    expect(mvp(p, 3, 8, 3, 7)).toBe('后兵进一');
  });

  it('黑方「前」= y 更大', () => {
    const p = pos('9/9/9/p8/9/p8/9/9/9/3K5 b - - 0 1');
    expect(mvp(p, 3, 8, 3, 9)).toBe('前卒进1');
    expect(mvp(p, 3, 6, 3, 7)).toBe('后卒进1');
  });

  it('三条同线兵用前中后', () => {
    const p = pos('9/9/9/P8/9/P8/9/P8/9/3K5 w - - 0 1');
    expect(mvp(p, 3, 6, 3, 5)).toBe('前兵进一');
    expect(mvp(p, 3, 8, 3, 7)).toBe('中兵进一');
    expect(mvp(p, 3, 10, 3, 9)).toBe('后兵进一');
  });

  it('同线两炮：后炮平四', () => {
    const p = pos('9/9/9/9/1C7/9/1C7/9/9/3K5 w - - 0 1');
    expect(mvp(p, 4, 9, 8, 9)).toBe('后炮平四');
    expect(mvp(p, 4, 7, 8, 7)).toBe('前炮平四');
  });
});

describe('chineseMove — 兜底', () => {
  it('起点没有棋子时返回空串', () => {
    const p = pos();
    expect(mvp(p, 6, 6, 6, 5)).toBe('');
  });

  it('不同纵线的同兵种不需要前后', () => {
    const p = pos();
    expect(mvp(p, 5, 9, 5, 8)).toBe('兵七进一');
  });
});
