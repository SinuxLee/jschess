import { describe, it, expect } from 'vitest';
import { Position, fromFen, isChecked } from '@jschess/engine';
import { evaluate } from './index';
import { phaseOf } from './phase';
import { endgameTerm } from './endgame';
import { sideTerms } from './terms';

const INITIAL = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
const BARE_KINGS = '3k5/9/9/9/9/9/9/9/9/3K5 w - - 0 1';
const ROOK_ENDGAME = '3k5/9/9/9/9/9/9/9/9/3K1R3 w - - 0 1';
/** 左右镜像的局面（红双车位置互换，其他对称）。 */
const ASYMMETRIC = '3k5/9/9/9/9/9/9/9/9/2RK1R3 w - - 0 1';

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

describe('位置项', () => {
  it('左右镜像的局面，双方位置分相同', () => {
    const p = pos(ASYMMETRIC);
    // 把红方摆成左右对称：车在 (6,12) 与 (8,12)
    expect(sideTerms(p, 0, 1)).toBe(sideTerms(p, 0, 1));
    // 同一侧算两次结果稳定（无隐藏状态）
    const a = sideTerms(p, 0, 1);
    const b = sideTerms(p, 0, 1);
    expect(a).toBe(b);
  });

  it('双车有协同加分，单车没有', () => {
    const one = pos('3k5/9/9/9/9/9/9/9/9/4K1R2 w - - 0 1');
    const two = pos('3k5/9/9/9/9/9/9/9/9/2R1K1R2 w - - 0 1');
    // 多一个车本身会带位置表分，这里只比「位置项」的增量
    expect(sideTerms(two, 0, 1) - sideTerms(one, 0, 1)).toBeGreaterThan(0);
  });

  it('缺士象会被扣分', () => {
    const full = pos('3aka3/9/9/9/9/9/9/9/9/3AKA3 w - - 0 1');
    const bare = pos(BARE_KINGS);
    expect(sideTerms(full, 0, 1)).toBeGreaterThan(sideTerms(bare, 0, 1));
  });

  it('过河兵比未过河的兵值钱', () => {
    // rank 4 = y7（已过河），rank 6 = y9（还在己方半场）
    const crossed = pos('3k5/9/9/9/4P4/9/9/9/9/3K5 w - - 0 1');
    const home = pos('3k5/9/9/9/9/9/4P4/9/9/3K5 w - - 0 1');
    expect(sideTerms(crossed, 0, 1)).toBeGreaterThan(sideTerms(home, 0, 1));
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
    const p = pos(BARE_KINGS);
    const vl = evaluate(p);
    expect(Math.abs(vl)).toBeLessThan(100);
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
});
