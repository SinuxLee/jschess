/**
 * Countermove 表：记录「对方走 X 之后，我通常用 Y 回」。
 *
 * 与历史表的区别：历史表记「这个着法在任意局面下都好用」，countermove 记的是
 * **针对上一步的具体回应**。象棋里这类对应关系很强（炮二平五 → 马8进7），
 * 而杀法之外的安静着法本来就难排序，多一路信息几乎总是正收益。
 *
 * 索引：`(走棋方, 对方上一步的 from, 对方上一步的 to)`。
 */
export class CounterMoveTable {
  /** 2 方 × 256 × 256，与历史表同构。 */
  private readonly _table = new Int32Array(2 * 65536);

  private static index(prev: number, side: number): number {
    return ((side & 1) << 16) | (prev & 0xffff);
  }

  get(prev: number, side: number): number {
    if (prev === 0) return 0;
    return this._table[CounterMoveTable.index(prev, side)]!;
  }

  add(prev: number, mv: number, side: number): void {
    if (prev === 0) return;
    this._table[CounterMoveTable.index(prev, side)] = mv;
  }

  clear(): void {
    this._table.fill(0);
  }
}
