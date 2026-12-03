import { describe, it, expect } from 'vitest';
import { Search } from './search';
import { Position, fromFen, isChecked, moveDst } from '@jschess/engine';
import { SAMPLE_FENS } from '../test-utils/positions';

/**
 * 搜索冒烟：20 个中残局样本，每个只要求「100ms 内给出一个能落子的着法」。
 * 不要求找到最佳手——样本没有标注答案，硬断言杀法只会把测试变成维护负担。
 */
describe('Search — 中残局样本', () => {
  SAMPLE_FENS.forEach((fen, i) => {
    it(`样本 ${i + 1}：100ms 内给出合法着法`, () => {
      const p = new Position();
      fromFen(p, fen, isChecked);
      const s = new Search(p);
      s.searchMain(8, 100);

      expect(s.bestMove).not.toBe(0);
      expect(p.makeMove(s.bestMove, isChecked)).toBe(true);
      expect(moveDst(s.bestMove)).toBeGreaterThan(0);
      p.undoMakeMove();
    }, 10_000);
  });
});

describe('Search — 开局局面', () => {
  it('时间预算内能给出合法第一手', () => {
    const p = new Position();
    fromFen(p, 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1', isChecked);
    const s = new Search(p);
    s.searchMain(6, 1000);
    expect(s.bestMove).not.toBe(0);
    const applied = p.makeMove(s.bestMove, isChecked);
    expect(applied).toBe(true);
    expect(moveDst(s.bestMove)).toBeGreaterThan(0);
    p.undoMakeMove();
  });
});
