/**
 * History Table —「这个着法以前造成过剪枝」的经验值。
 *
 * 按 (走棋方, src, dst) 索引：同一对格子在不同轮次含义完全不同，旧实现只按
 * `mv & 0xffff` 索引，把两方混在一起，是明显的错误来源。
 */
export class HistoryTable {
  /** 2 方 × 256 × 256。 */
  private readonly _table = new Int32Array(2 * 65536);

  private static index(mv: number, side: number): number {
    return ((side & 1) << 16) | (mv & 0xffff);
  }

  clear(): void {
    this._table.fill(0);
  }

  /** 每层迭代后整体减半，让新经验压过旧经验。 */
  decay(): void {
    for (let i = 0; i < this._table.length; i++) this._table[i] = this._table[i]! >> 1;
  }

  add(mv: number, depth: number, side = 0): void {
    const i = HistoryTable.index(mv, side);
    this._table[i] = this._table[i]! + (1 << Math.min(depth, 20));
  }

  get(mv: number, side = 0): number {
    return this._table[HistoryTable.index(mv, side)]!;
  }

  /** 热路径用：直接拿底层数组，避免每次调用都算下标。 */
  get table(): Int32Array {
    return this._table;
  }
}
