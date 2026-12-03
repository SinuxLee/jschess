/**
 * 对弈双方的统一接口。
 *
 * `Player` 只承诺「给一个局面和思考预算，返回一个着法」——新版搜索、冻结基线、
 * 以后可能出现的「带开局库的选手」都实现它，match 不需要知道内部结构。
 */
import { Position } from '@jschess/engine';

export interface Player {
  readonly name: string;
  /**
   * 返回该局面下的着法；返回 0 表示没有着法。
   * 实现允许改动 `pos`（搜索需要走子），但必须在返回前还原。
   */
  move(pos: Position, millis: number, depth?: number): number;
}

export type PlayerFactory = () => Player;
