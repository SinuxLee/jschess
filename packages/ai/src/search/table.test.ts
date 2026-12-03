import { describe, it, expect } from 'vitest';
import { TranspositionTable, HASH_ALPHA, HASH_BETA, HASH_EXACT } from './table';

describe('TranspositionTable', () => {
  it('空表命中失败', () => {
    const t = new TranspositionTable();
    const r = t.get(1, 1, 10, -100, 100, 0);
    expect(r.hit).toBe(false);
    expect(r.mv).toBe(0);
  });

  it('写入后能读回（深度足够）', () => {
    const t = new TranspositionTable();
    t.set(42, 7, 10, HASH_EXACT, 500, 0x1234, 0);
    const r = t.get(42, 7, 10, -1000, 1000, 0);
    expect(r.hit).toBe(true);
    expect(r.vl).toBe(500);
    expect(r.mv).toBe(0x1234);
  });

  it('深度不足时不命中，但仍给出着法提示', () => {
    const t = new TranspositionTable();
    t.set(42, 7, 5, HASH_EXACT, 500, 0x1234, 0);
    const r = t.get(42, 7, 10, -1000, 1000, 0);
    expect(r.hit).toBe(false);
    expect(r.mv).toBe(0x1234);
  });

  it('alpha/beta 边界各自只在窗口内命中', () => {
    const t = new TranspositionTable();
    t.set(1, 1, 10, HASH_ALPHA, -50, 0, 0);
    expect(t.get(1, 1, 10, -50, 100, 0).hit).toBe(true);
    expect(t.get(1, 1, 10, -100, 100, 0).hit).toBe(false);

    t.set(2, 2, 10, HASH_BETA, 150, 0, 0);
    expect(t.get(2, 2, 10, -100, 100, 0).hit).toBe(true);
    expect(t.get(2, 2, 10, -100, 200, 0).hit).toBe(false);
  });

  it('同代更深的条目不会被浅的覆盖', () => {
    const t = new TranspositionTable();
    t.set(42, 7, 10, HASH_EXACT, 500, 0x1111, 0);
    t.set(42, 7, 5, HASH_EXACT, 999, 0x2222, 0);
    const r = t.get(42, 7, 10, -1000, 1000, 0);
    expect(r.vl).toBe(500);
    expect(r.mv).toBe(0x1111);
  });

  it('newSearch 只换代不清表，上一代条目可被覆盖', () => {
    const t = new TranspositionTable();
    t.set(42, 7, 10, HASH_EXACT, 500, 0x1111, 0);
    t.newSearch();
    // 只换代：旧条目还能读到（着法仍有参考价值）
    expect(t.get(42, 7, 10, -1000, 1000, 0).hit).toBe(true);
    // 但允许更浅的新条目覆盖它
    t.set(42, 7, 2, HASH_EXACT, 9, 0x2222, 0);
    expect(t.get(42, 7, 2, -1000, 1000, 0).mv).toBe(0x2222);
  });

  it('clear 清空一切', () => {
    const t = new TranspositionTable();
    t.set(42, 7, 10, HASH_EXACT, 500, 0x1234, 0);
    t.clear();
    expect(t.get(42, 7, 10, -1000, 1000, 0).hit).toBe(false);
  });

  it('将死分会按距离归一化，读写一致', () => {
    const t = new TranspositionTable();
    t.set(9, 9, 8, HASH_EXACT, 9990, 77, 3);
    const r = t.get(9, 9, 8, -20000, 20000, 3);
    expect(r.vl).toBe(9990);
  });
});
