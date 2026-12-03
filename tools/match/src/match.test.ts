import { describe, it, expect } from 'vitest';
import { Position, fromFen, isChecked, makeCoord, makeMove } from '@jschess/engine';
import { INITIAL_FEN, OPENING_LINES, playMatch } from './match';

describe('对阵工具', () => {
  it('所有开局线都是合法着法', () => {
    for (const [i, line] of OPENING_LINES.entries()) {
      const pos = new Position();
      fromFen(pos, INITIAL_FEN, isChecked);
      for (const [x1, y1, x2, y2] of line) {
        const mv = makeMove(makeCoord(x1, y1), makeCoord(x2, y2));
        expect(pos.makeMove(mv, isChecked), `第 ${i} 条开局线 (${x1},${y1})->(${x2},${y2})`).toBe(
          true,
        );
      }
    }
  });

  it('跑两局能给出完整统计，且不出现非法着法', () => {
    const r = playMatch({ games: 2, millis: 10, maxPlies: 20 });
    expect(r.results).toHaveLength(2);
    expect(r.winsA + r.winsB + r.draws).toBe(2);
    expect(r.scoreA).toBeGreaterThanOrEqual(0);
    expect(r.scoreA).toBeLessThanOrEqual(1);
    for (const g of r.results) {
      expect(g.reason).not.toContain('illegal-move');
    }
  }, 60_000);
});
