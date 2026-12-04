/**
 * 一次搜索共享的上下文：棋盘 + 置换表 + 历史表 + 杀手表 + 时间。
 *
 * 这些状态以前散落在 Search 的字段里，谁都可能改；现在集中到一个对象，
 * 搜索函数只接收它（`searchFull(ctx, ...)`），方便单测与以后换实现。
 */
import type { Position } from '@jschess/engine';
import { CounterMoveTable } from './counter';
import { HistoryTable } from './history';
import { KillerTable } from './killers';
import { TranspositionTable } from './table';
import { TimeManager } from './time';

/** 最大搜索层数；也是 killer 表的下标上限。 */
export const MAX_PLY = 64;

/** 每多少个节点检查一次时间。1M 节点/秒时约 1ms 一次。 */
const TIME_CHECK_MASK = 1023;

export class SearchContext {
  readonly pos: Position;
  readonly tt = new TranspositionTable();
  readonly history = new HistoryTable();
  readonly counter = new CounterMoveTable();
  readonly killers = new KillerTable(MAX_PLY);
  readonly time = new TimeManager();

  nodes = 0;
  aborted = false;
  /** 本层迭代得到的根着法（只有整层跑完才提交）。 */
  rootBest = 0;

  constructor(pos: Position) {
    this.pos = pos;
  }

  /** 每访问一个节点调一次；到硬截止就置 aborted，搜索循环自行退出。 */
  visit(): void {
    this.nodes++;
    if ((this.nodes & TIME_CHECK_MASK) === 0 && this.time.expired()) this.aborted = true;
  }

  /** 按层复用的着法/分值缓冲，避免每个节点都 new 数组。 */
  private readonly _moveBuffers: number[][] = [];
  private readonly _scoreBuffers: number[][] = [];

  movesAt(ply: number): number[] {
    const i = ply & (MAX_PLY - 1);
    return (this._moveBuffers[i] ??= []);
  }

  scoresAt(ply: number): number[] {
    const i = ply & (MAX_PLY - 1);
    return (this._scoreBuffers[i] ??= []);
  }

  begin(millis?: number): void {
    this.nodes = 0;
    this.aborted = false;
    this.rootBest = 0;
    this.time.start(millis);
    this.tt.newSearch();
  }
}
