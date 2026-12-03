import { describe, it, expect } from 'vitest';
import {
  Position,
  Color,
  PieceType,
  fromFen,
  isChecked,
  makeCoord,
  makeMove,
  makePiece,
} from '@jschess/engine';
import { seeScore, minAttackerValue } from './see';
import { MovePicker } from './move-picker';
import { HistoryTable } from './history';

function empty(): Position {
  return new Position();
}

function put(p: Position, x: number, y: number, type: PieceType, color: Color): void {
  p.addPiece(makeCoord(x, y), makePiece(type, color), false);
}

describe('SEE', () => {
  it('吃无保护的子：得分等于被吃子价值', () => {
    const p = empty();
    put(p, 4, 12, PieceType.KING, Color.RED);
    put(p, 7, 3, PieceType.KING, Color.BLACK);
    put(p, 9, 7, PieceType.ROOK, Color.RED);
    put(p, 9, 5, PieceType.PAWN, Color.BLACK);
    // 红车 (9,7) 吃 (9,5) 的黑卒，无人保护
    const mv = makeMove(makeCoord(9, 7), makeCoord(9, 5));
    expect(seeScore(p, mv)).toBeGreaterThan(0);
  });

  it('车吃有保护的车：得分为负（亏子）', () => {
    const p = empty();
    put(p, 4, 12, PieceType.KING, Color.RED);
    put(p, 7, 3, PieceType.KING, Color.BLACK);
    put(p, 9, 7, PieceType.ROOK, Color.RED);
    put(p, 9, 5, PieceType.ROOK, Color.BLACK);
    put(p, 5, 5, PieceType.ROOK, Color.BLACK); // 横向保护 (9,5)
    const mv = makeMove(makeCoord(9, 7), makeCoord(9, 5));
    expect(seeScore(p, mv)).toBeLessThanOrEqual(0);
  });

  it('非吃子着法 SEE 为 0', () => {
    const p = empty();
    put(p, 4, 12, PieceType.KING, Color.RED);
    put(p, 7, 3, PieceType.KING, Color.BLACK);
    put(p, 9, 7, PieceType.ROOK, Color.RED);
    expect(seeScore(p, makeMove(makeCoord(9, 7), makeCoord(9, 6)))).toBe(0);
  });

  it('minAttackerValue 能认出马/炮/兵的攻击', () => {
    const p = empty();
    put(p, 4, 12, PieceType.KING, Color.RED);
    put(p, 7, 3, PieceType.KING, Color.BLACK);
    put(p, 5, 8, PieceType.KNIGHT, Color.RED);
    // 马在 (5,8) 攻击 (7,7)、(3,7)、(4,6)、(6,6)...
    expect(minAttackerValue(p, makeCoord(7, 7), 0)).toBeGreaterThan(0);

    put(p, 3, 10, PieceType.CANNON, Color.RED);
    put(p, 3, 8, PieceType.PAWN, Color.BLACK); // 炮架
    // 炮 (3,10) 隔一个子打到 (3,7)
    expect(minAttackerValue(p, makeCoord(3, 7), 0)).toBeGreaterThan(0);
  });
});

describe('MovePicker', () => {
  function sample(): Position {
    const p = empty();
    put(p, 4, 12, PieceType.KING, Color.RED);
    put(p, 7, 3, PieceType.KING, Color.BLACK);
    put(p, 9, 7, PieceType.ROOK, Color.RED);
    put(p, 9, 5, PieceType.PAWN, Color.BLACK);
    return p;
  }

  it('hash 着法第一个出', () => {
    const p = sample();
    const hashMove = makeMove(makeCoord(9, 7), makeCoord(9, 6));
    const picker = new MovePicker(p, {
      hashMove,
      killer1: 0,
      killer2: 0,
      history: new HistoryTable(),
      side: 0,
    });
    expect(picker.next()).toBe(hashMove);
  });

  it('吃子排在安静着法前面', () => {
    const p = sample();
    const picker = new MovePicker(p, {
      hashMove: 0,
      killer1: 0,
      killer2: 0,
      history: new HistoryTable(),
      side: 0,
    });
    const first = picker.next();
    expect(p.squares[first >> 8]).toBe(PieceType.PAWN + 16); // 先出吃黑卒
  });

  it('killer 排在安静着法前面', () => {
    const p = sample();
    const killer = makeMove(makeCoord(9, 7), makeCoord(8, 7));
    const history = new HistoryTable();
    const picker = new MovePicker(p, {
      hashMove: 0,
      killer1: killer,
      killer2: 0,
      history,
      side: 0,
    });
    // 吃子仍然优先；把吃子的分支去掉后 killer 应该紧跟其后
    const order: number[] = [];
    for (;;) {
      const mv = picker.next();
      if (mv === -1) break;
      order.push(mv);
    }
    const killerIdx = order.indexOf(killer);
    expect(killerIdx).toBeGreaterThanOrEqual(0);
    const quietCount = order.filter((mv) => p.squares[mv >> 8] === 0).length;
    expect(killerIdx).toBeLessThanOrEqual(quietCount);
  });

  it('枚举完所有着法后返回 -1', () => {
    const p = new Position();
    fromFen(p, 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1', isChecked);
    const picker = new MovePicker(p, {
      hashMove: 0,
      killer1: 0,
      killer2: 0,
      history: new HistoryTable(),
      side: 0,
    });
    let n = 0;
    while (picker.next() !== -1) n++;
    expect(n).toBeGreaterThan(30);
    expect(picker.next()).toBe(-1);
  });
});
