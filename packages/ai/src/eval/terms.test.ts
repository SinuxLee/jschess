import { describe, it, expect } from 'vitest';
import { Position, fromFen, isChecked, makeCoord, makeMove } from '@jschess/engine';
import { evaluate } from './index';
import { phaseOf } from './phase';
import { endgameTerm } from './endgame';
import { kingSafety } from './safety';
import { structureTerm } from './terms';

const INITIAL = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
const BARE_KINGS = '3k5/9/9/9/9/9/9/9/9/3K5 w - - 0 1';
const ROOK_ENDGAME = '3k5/9/9/9/9/9/9/9/9/3K1R3 w - - 0 1';
const BOTH_ADVISORS = '3aka3/9/9/9/9/9/9/9/9/3AKA3 w - - 0 1';

function pos(fen: string): Position {
  const p = new Position();
  fromFen(p, fen, isChecked);
  return p;
}

describe('阶段判定', () => {
  it('满子是开局，光杆是残局', () => {
    expect(phaseOf(pos(INITIAL))).toBe('opening');
    expect(phaseOf(pos(ROOK_ENDGAME))).toBe('endgame');
  });
});

describe('结构项（读增量计数，不扫盘）', () => {
  it('棋子计数与棋盘一致（走子后仍然对）', () => {
    const p = pos(INITIAL);
    expect(p.pieceCount[3]).toBe(2); // 红马
    expect(p.pieceCount[4]).toBe(2); // 红车
    expect(p.pieceCount[7 + 6]).toBe(5); // 黑卒
    expect(p.pieceCount[0]).toBe(1); // 红帅
    expect(p.pieceCount[7]).toBe(1); // 黑将
  });

  it('吃子后计数减少，撤子后恢复', () => {
    // 将帅必须错开列，否则「飞将」直接让这个局面非法
    const p = pos('1k7/9/9/9/4r4/9/4R4/9/9/3K5 w - - 0 1');
    const before = p.pieceCount.slice();
    // 红车吃黑车：从 (7,9) 到 (7,7)
    const mv = makeMove(makeCoord(7, 9), makeCoord(7, 7));
    expect(p.makeMove(mv, isChecked)).toBe(true);
    expect(p.pieceCount[7 + 4]).toBe(0);
    p.undoMakeMove();
    expect(p.pieceCount.slice()).toEqual(before);
  });

  it('缺士象会被扣分', () => {
    expect(structureTerm(pos(BOTH_ADVISORS), 0)).toBeGreaterThan(structureTerm(pos(BARE_KINGS), 0));
  });

  it('过河兵比未过河的兵值钱', () => {
    const crossed = pos('3k5/9/9/9/4P4/9/9/9/9/3K5 w - - 0 1');
    const home = pos('3k5/9/9/9/9/9/4P4/9/9/3K5 w - - 0 1');
    expect(crossed.crossedPawns[0]).toBe(1);
    expect(home.crossedPawns[0]).toBe(0);
    expect(structureTerm(crossed, 0)).toBeGreaterThan(structureTerm(home, 0));
  });

  it('双车有协同加分，单车没有', () => {
    const one = pos('3k5/9/9/9/9/9/9/9/9/4K1R2 w - - 0 1');
    const two = pos('3k5/9/9/9/9/9/9/9/9/2R1K1R2 w - - 0 1');
    expect(structureTerm(two, 0) - structureTerm(one, 0)).toBeGreaterThanOrEqual(14);
  });
});

describe('王安全', () => {
  it('对方车贴在同一条线上时明显扣分', () => {
    // 红帅在 (6,12)；黑车放在同一列 (6,6)，中间无子
    const safe = pos('3k5/9/9/9/9/9/9/9/9/3K5 w - - 0 1');
    // 黑车与红帅同列（x=6）且中间无子
    const exposed = pos('3k5/9/9/9/9/3r5/9/9/9/3K5 w - - 0 1');
    expect(kingSafety(exposed, 0)).toBeLessThan(kingSafety(safe, 0));
  });

  it('士象贴身比光杆安全', () => {
    expect(kingSafety(pos(BOTH_ADVISORS), 0)).toBeGreaterThan(kingSafety(pos(BARE_KINGS), 0));
  });
});

describe('残局知识', () => {
  it('双方都没攻子：不加不减', () => {
    const p = pos(BARE_KINGS);
    expect(endgameTerm(p, 0)).toBe(0);
    expect(endgameTerm(p, 1)).toBe(0);
  });

  it('单车对孤将：有车一方大优，没车一方为负', () => {
    const p = pos(ROOK_ENDGAME);
    expect(endgameTerm(p, 0)).toBeGreaterThan(0);
    expect(endgameTerm(p, 1)).toBeLessThan(0);
  });

  it('单兵对孤将：加分明显少于单车', () => {
    const rook = pos(ROOK_ENDGAME);
    const pawn = pos('3k5/9/9/9/9/9/4P4/9/9/3K5 w - - 0 1');
    expect(endgameTerm(pawn, 0)).toBeLessThan(endgameTerm(rook, 0));
  });

  it('将帅越近，单车一方加分越高', () => {
    const far = pos('3k5/9/9/9/9/9/9/9/9/3K1R3 w - - 0 1');
    const near = pos('3k5/9/4K4/9/9/9/9/9/9/5R3 w - - 0 1');
    expect(endgameTerm(near, 0)).toBeGreaterThan(endgameTerm(far, 0));
  });
});

describe('evaluate', () => {
  it('子力相等且对称时接近和棋分', () => {
    expect(Math.abs(evaluate(pos(BARE_KINGS)))).toBeLessThan(100);
  });

  it('多一个车明显为正（红先）', () => {
    expect(evaluate(pos(ROOK_ENDGAME))).toBeGreaterThan(120);
  });

  it('同一局面换先手方，分值符号相反（零和）', () => {
    const red = evaluate(pos(ROOK_ENDGAME));
    const black = evaluate(pos(ROOK_ENDGAME.replace(' w ', ' b ')));
    expect(Math.sign(red)).toBe(-Math.sign(black));
  });

  it('满子开局局面双方接近平衡', () => {
    expect(Math.abs(evaluate(pos(INITIAL)))).toBeLessThan(120);
  });

  it('懒评价：分值远离窗口时跳过王安全，但方向不变', () => {
    const p = pos('3k5/9/9/9/9/9/9/9/4r4/3K1R3 w - - 0 1');
    const full = evaluate(p);
    // 窗口开在很远处 → 走懒路径（不算王安全）
    const lazy = evaluate(p, 5000, 6000);
    expect(Math.abs(full - lazy)).toBeLessThanOrEqual(90);
    expect(Math.sign(full)).toBe(Math.sign(lazy));
  });
});
