/**
 * Killer Moves — 每个深度上「造成过 beta 剪枝的安静着法」。
 *
 * 按 (ply, side) 分开存：同一层里红黑两侧的安静着法毫无关系，
 * 混着存只会让另一方的着法被错误地提前搜索。
 */
export class KillerTable {
  private readonly _table: Int32Array;

  constructor(maxPly: number) {
    // 每层每方 2 个
    this._table = new Int32Array(maxPly * 2 * 2);
  }

  clear(): void {
    this._table.fill(0);
  }

  private static base(ply: number, side: number): number {
    return ((ply & 0x3f) * 2 + (side & 1)) * 2;
  }

  first(ply: number, side: number): number {
    return this._table[KillerTable.base(ply, side)]!;
  }

  second(ply: number, side: number): number {
    return this._table[KillerTable.base(ply, side) + 1]!;
  }

  add(ply: number, side: number, mv: number): void {
    if (mv === this.first(ply, side)) return;
    const base = KillerTable.base(ply, side);
    this._table[base + 1] = this._table[base]!;
    this._table[base] = mv;
  }
}
