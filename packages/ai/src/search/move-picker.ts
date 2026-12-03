/**
 * 着法选择器：按「越可能剪枝的越先出」排序，惰性出子（每次取当前最优，O(n)）。
 *
 * 分层（分越高越先出）：
 *   hash 着法 > 净赚的吃子 > killer 1/2 > 安静着法（history） > 亏子吃子
 *
 * 与旧实现（MoveSort）的区别：
 *   - 吃子用简化 SEE 分档，亏子的吃子排到最后，而不是一律「吃子优先」；
 *   - killer / history 按走棋方分开；
 *   - 不需要一次排好序，减少一半比较。
 */
import { generateMoves, moveDst, type Position } from '@jschess/engine';
import { PIECE_VALUES } from '../eval/material';
import type { HistoryTable } from './history';
import { seeScore } from './see';

/** 分档常量，留足间距让同档内还能按子力/经验值细分。 */
const SCORE_HASH = 1 << 30;
const SCORE_GOOD_CAPTURE = 1 << 20;
const SCORE_KILLER_1 = 1 << 19;
const SCORE_KILLER_2 = 1 << 18;
const SCORE_QUIET_MAX = 1 << 17;

export interface MovePickerOptions {
  readonly hashMove: number;
  readonly killer1: number;
  readonly killer2: number;
  readonly history: HistoryTable;
  readonly side: number;
}

export class MovePicker {
  private readonly _moves: number[];
  private readonly _scores: number[];
  private _count: number;

  /**
   * `moves` / `scores` 由调用方提供（SearchContext 按层复用）。
   * 不给就自己建，方便测试。
   */
  constructor(pos: Position, opts: MovePickerOptions, moves: number[] = [], scores: number[] = []) {
    generateMoves(pos, moves);
    this._moves = moves;
    this._scores = scores;
    this._scores.length = moves.length;
    this._count = moves.length;

    for (let i = 0; i < moves.length; i++) {
      const mv = moves[i]!;
      const target = pos.squares[moveDst(mv)]!;

      if (mv === opts.hashMove) {
        this._scores[i] = SCORE_HASH;
        continue;
      }

      if (target !== 0) {
        const victim = PIECE_VALUES[target & 7] ?? 0;
        const see = seeScore(pos, mv);
        this._scores[i] = see >= 0 ? SCORE_GOOD_CAPTURE + victim * 16 + see : 1 + victim;
        continue;
      }

      if (mv === opts.killer1) {
        this._scores[i] = SCORE_KILLER_1;
        continue;
      }
      if (mv === opts.killer2) {
        this._scores[i] = SCORE_KILLER_2;
        continue;
      }

      const h = opts.history.get(mv, opts.side);
      this._scores[i] = h > SCORE_QUIET_MAX ? SCORE_QUIET_MAX : h;
    }
  }

  get length(): number {
    return this._count;
  }

  /** 取下一个着法；没有了返回 -1。 */
  next(): number {
    if (this._count === 0) return -1;

    let bestIdx = 0;
    for (let i = 1; i < this._count; i++) {
      if (this._scores[i]! > this._scores[bestIdx]!) bestIdx = i;
    }

    const mv = this._moves[bestIdx]!;
    const last = this._count - 1;
    this._moves[bestIdx] = this._moves[last]!;
    this._scores[bestIdx] = this._scores[last]!;
    this._count--;
    return mv;
  }
}
