/**
 * 着法选择器：按「越可能剪枝的越先出」排序，惰性出子（每次取当前最优，O(n)）。
 *
 * 分层（分越高越先出）：
 *   hash 着法 > 吃子（MVV-LVA）> killer 1/2 > 安静着法（history）
 *
 * **排序不再调用 SEE。** 实测（v0.8.0，中局 d7）SEE 每个吃子 1.2~2.2µs，
 * 一趟搜索里被调用 3.5 万次，占搜索总耗时 38.5%；而它换来的排序质量补不回
 * 这笔开销——换成纯 MVV-LVA 后中局 1 秒从 d9 涨到 d11。
 * 「别去搜明显亏子的吃子」这件事交给 qsearch 的 delta 剪枝与主搜索的窗口判断。
 */
import { generateEvasions, generateMoves, moveDst, moveSrc, type Position } from '@jschess/engine';
import { PIECE_VALUES } from '../eval/material';
import type { HistoryTable } from './history';

/** 分档常量，留足间距让同档内还能按子力/经验值细分。 */
const SCORE_HASH = 1 << 30;
const SCORE_CAPTURE = 1 << 20;
const SCORE_KILLER_1 = 1 << 19;
const SCORE_KILLER_2 = 1 << 18;
const SCORE_COUNTER = 1 << 17;
const SCORE_QUIET_MAX = 1 << 16;

export interface MovePickerOptions {
  readonly hashMove: number;
  readonly killer1: number;
  readonly killer2: number;
  /** 「对方上一步这么走后，我通常这么回」——没有就传 0。 */
  readonly counterMove?: number;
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
    // 被将时全部合法着法都是应将——用专用生成器能少生成 3/4 的候选
    if (pos.inCheck()) generateEvasions(pos, moves);
    else generateMoves(pos, moves);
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
        // MVV-LVA：先吃大子；同价值时用便宜的子去吃（「兵吃车」排最前）。
        // 用排序量级的子力值（车 90）就够，不必上评估量级。
        const victim = PIECE_VALUES[target & 7] ?? 0;
        const attacker = PIECE_VALUES[pos.squares[moveSrc(mv)]! & 7] ?? 0;
        this._scores[i] = SCORE_CAPTURE + victim * 16 - attacker;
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
      if (mv === opts.counterMove) {
        this._scores[i] = SCORE_COUNTER;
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
