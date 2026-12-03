/**
 * 子力价值表（搜索/评估共用的唯一来源）。
 *
 * 数值沿用 legacy 的 MVV 量级（车 90 / 炮 45 / 马 45 / 兵 10），
 * 既用于吃子排序，也用于 SEE 与残局知识。**改这里会同时影响棋力与排序**。
 */
import { PieceType } from '@jschess/engine';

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

export function pieceValue(type: number): number {
  return PIECE_VALUES[type] ?? 0;
}

export function pieceTypeOf(pc: number): number {
  return pc & 7;
}

export { PieceType };
