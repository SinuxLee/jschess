import { describe, it, expect } from 'vitest';
import { Position, fromFen, isChecked, generateMoves, adjudicate, moveSrc } from '@jschess/engine';
import { Search } from './search';
import { SAMPLE_FENS } from '../test-utils/positions';

/**
 * 搜索的「不变量」测试——不锁具体着法（那会阻碍棋力提升），只锁不能破的底线：
 * 必胜手必须找到、被将必须应将、任何局面都不能吐出非法着法。
 */
describe('Search 不变量', () => {
  it('一步杀必须走出来', () => {
    const pos = new Position();
    // 车 i9 → g9 将死黑将，唯一杀着
    fromFen(pos, '3k1R3/9/9/9/9/9/9/9/9/3K5 w - - 0 1', isChecked);
    const s = new Search(pos);
    s.searchMain(4, 1000);
    expect(pos.makeMove(s.bestMove, isChecked)).toBe(true);
    const outcome = adjudicate(pos);
    pos.undoMakeMove();
    expect(outcome).not.toBeNull();
    expect(outcome?.kind).toBe('checkmate');
  });

  it('被将军时必须解将', () => {
    // 黑车在 e5 将军红帅（同列），红方必须应将
    const fen = '4k4/9/9/9/4r4/9/9/9/9/4K4 w - - 0 1';
    const pos = new Position();
    fromFen(pos, fen, isChecked);
    expect(pos.inCheck()).toBe(true);

    const s = new Search(pos);
    s.searchMain(4, 1000);
    expect(s.bestMove).not.toBe(0);
    expect(pos.makeMove(s.bestMove, isChecked)).toBe(true);
    expect(pos.inCheck()).toBe(false);
    pos.undoMakeMove();
  });

  it('中残局样本里从不返回非法着法', () => {
    for (const fen of SAMPLE_FENS.slice(0, 6)) {
      const pos = new Position();
      fromFen(pos, fen, isChecked);
      const s = new Search(pos);
      s.searchMain(5, 80);
      expect(generateMoves(pos), `局面 ${fen}`).toContain(s.bestMove);
      expect(moveSrc(s.bestMove)).toBeGreaterThan(0);
    }
  });

  it('统计信息反映真实完成的深度', () => {
    const pos = new Position();
    fromFen(pos, SAMPLE_FENS[0]!, isChecked);
    const s = new Search(pos);
    // 预算要明显小于用例超时，否则机器忙的时候会先超时再断言失败
    s.searchMain(6, 1200);
    expect(s.stats.depth).toBeGreaterThanOrEqual(1);
    expect(s.stats.depth).toBeLessThanOrEqual(6);
    expect(s.stats.nodes).toBeGreaterThan(0);
    expect(s.stats.elapsedMs).toBeGreaterThan(0);
  }, 20_000);
});
