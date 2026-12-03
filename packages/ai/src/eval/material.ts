/**
 * 子力价值表（搜索/评估共用的唯一来源）。
 *
 * 数值沿用 legacy 的 MVV 量级（车 90 / 炮 45 / 马 45 / 兵 10），
 * 既用于吃子排序，也用于 SEE 与残局知识。**改这里会同时影响棋力与排序**。
 */
/** 下标与 PieceType 对齐：将 士 相 马 车 炮 兵。 */
export const PIECE_VALUES: readonly number[] = Object.freeze([
  10_000, // KING：不会被真吃，只用来排序兜底
  20, // ADVISOR
  20, // BISHOP
  45, // KNIGHT
  90, // ROOK
  45, // CANNON
  10, // PAWN
]);

/**
 * 评估量级的子力价值（与 `DYNAMIC_CHESS_VALUE` 对齐：车≈200、马炮≈95、兵≈30）。
 *
 * **SEE 与静态搜索的 delta 剪枝必须用这一套**：用排序用的 PIECE_VALUES（车 90）
 * 去估算「吃一个车能涨多少分」，会把收益低估一半，导致连吃车的着法都被剪掉。
 */
export const EVAL_PIECE_VALUES: readonly number[] = Object.freeze([
  10_000,
  20,
  20,
  95,
  200,
  95,
  30,
]);
