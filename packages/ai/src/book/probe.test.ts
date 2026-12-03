import { describe, it, expect, beforeEach } from 'vitest';
import { bookKey, mirrorFen, pickWeighted, probeBook, probeBookWith, resetProbeRng } from './probe';
import { loadBook } from './loader';
import { Position, fromFen, generateMoves, isChecked, mirrorMove, toFen } from '@jschess/engine';

const INITIAL = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

function pos(fen = INITIAL): Position {
  const p = new Position();
  fromFen(p, fen, isChecked);
  return p;
}

beforeEach(() => {
  resetProbeRng(20261203);
});

describe('开局库键', () => {
  it('用 zobristLock 的无符号 31 位，而不是 zobristKey', () => {
    const p = pos();
    expect(bookKey(p)).toBe(p.zobristLock >>> 1);
    expect(bookKey(p)).not.toBe(p.zobristKey >>> 0);
  });

  it('开局局面确实在库里（这条就是当初迁移写错键的回归）', async () => {
    const book = await loadBook();
    expect(book.has(bookKey(pos()))).toBe(true);
  });
});

describe('probeBook', () => {
  it('开局能给出一个当前局面合法的着法', async () => {
    const p = pos();
    const mv = await probeBook(p);
    expect(mv).not.toBe(0);
    expect(generateMoves(p)).toContain(mv);
  });

  it('库里没有的局面返回 0', async () => {
    const mv = await probeBook(pos('3k5/9/9/9/9/9/9/9/9/3K1R3 w - - 0 1'));
    expect(mv).toBe(0);
  });

  it('镜像兜底：只有镜像局面在库里时也能命中，且着法翻回原坐标', () => {
    const p = pos();
    const mirroredKey = bookKey(pos(mirrorFen(toFen(p))));
    const mirroredMoves = generateMoves(pos(mirrorFen(toFen(p))));
    const someMove = mirroredMoves[0]!;

    const fake = new Map<number, { mv: number; weight: number }[]>([
      [mirroredKey, [{ mv: someMove, weight: 1 }]],
    ]);
    const back = probeBookWith(fake, p);
    expect(back).not.toBe(0);
    expect(generateMoves(p)).toContain(back);
  });

  it('命中但非法（旧数据/键碰撞）会被过滤', () => {
    const p = pos();
    // 造一条「键正确、着法是这个局面不可能有的」的假数据
    const fake = new Map<number, { mv: number; weight: number }[]>([
      [bookKey(p), [{ mv: (0x00 | (0x01 << 8)) >>> 0, weight: 5 }]],
    ]);
    expect(probeBookWith(fake, p)).toBe(0);
  });

  it('权重为 0 的条目不会被选中', () => {
    expect(pickWeighted([{ mv: 123, weight: 0 }])).toBe(0);
    expect(pickWeighted([])).toBe(0);
  });

  it('同一局面多次探测能出现不同着法（按权重随机）', async () => {
    const p = pos();
    const seen = new Set<number>();
    for (let i = 0; i < 60; i++) seen.add(await probeBook(p));
    expect(seen.size).toBeGreaterThan(1);
  });
});
