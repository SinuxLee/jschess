import { describe, it, expect } from 'vitest';
import { ZOBRIST, zobristPcIdx } from './zobrist';

/**
 * Zobrist 取值快照测试。锁死 RC4 派生的哈希表，任何对 zobrist.ts 的改动
 * 只要让这里变红，就说明 Node 与浏览器算出的键不再一致，置换表会失效。
 *
 * 期望值于 2026-04-30 用 Node v22 对迁移前实现采样得到。
 */
describe('zobrist — golden values (cross-runtime determinism)', () => {
  it('scalar keys', () => {
    expect(ZOBRIST.playerKey).toBe(1099503838);
    expect(ZOBRIST.playerLock).toBe(1730021002);
  });

  it('corner keyTable entries match', () => {
    expect(ZOBRIST.keyTable[0]![0]).toBe(1838313047);
    expect(ZOBRIST.keyTable[0]![51]).toBe(-2110139350);
    expect(ZOBRIST.keyTable[6]![195]).toBe(-353017946);
    expect(ZOBRIST.keyTable[13]![255]).toBe(-1669942053);
  });

  it('corner lockTable entries match', () => {
    expect(ZOBRIST.lockTable[0]![0]).toBe(-1746154256);
    expect(ZOBRIST.lockTable[13]![255]).toBe(-1039295328);
  });

  it('dimensions: 14 × 256 for both tables', () => {
    expect(ZOBRIST.keyTable.length).toBe(14);
    expect(ZOBRIST.lockTable.length).toBe(14);
    for (let i = 0; i < 14; i++) {
      expect(ZOBRIST.keyTable[i]!.length).toBe(256);
      expect(ZOBRIST.lockTable[i]!.length).toBe(256);
    }
  });

  it('zobristPcIdx: red 8..14 → 0..6, black 16..22 → 7..13', () => {
    expect(zobristPcIdx(8)).toBe(0);
    expect(zobristPcIdx(14)).toBe(6);
    expect(zobristPcIdx(16)).toBe(7);
    expect(zobristPcIdx(22)).toBe(13);
  });
});
