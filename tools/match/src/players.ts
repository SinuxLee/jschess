/**
 * 两个内置选手：当前 `@jschess/ai` 的 Search，和冻结在 `./baseline` 的 v0.7.1 快照。
 *
 * 基线之所以是「复制一份」而不是「git checkout 旧版本跑子进程」：match 需要同进程
 * 交替执红、共享同一套引擎代码，子进程方案会让对局调度和着法校验都变复杂。
 * 代价是这 4 个文件以后不再更新——这正是它的用途。
 */
import { Search } from '@jschess/ai';
import { Position } from '@jschess/engine';
import { BaselineSearch } from './baseline/search';
import type { Player } from './player';

/** 当前版本。 */
export function currentPlayer(): Player {
  let search: Search | null = null;
  let bound: Position | null = null;
  return {
    name: 'current',
    move(pos: Position, millis: number, depth = 0): number {
      // 每局都是新 Position；Search 绑在旧局面上会算出别的棋，必须重绑
      if (search === null || bound !== pos) {
        search = new Search(pos);
        bound = pos;
      }
      search.searchMain(depth > 0 ? depth : 64, depth > 0 ? undefined : millis);
      return search.bestMove;
    },
  };
}

/** 冻结的 v0.7.1 基线。 */
export function baselinePlayer(): Player {
  let search: BaselineSearch | null = null;
  let bound: Position | null = null;
  return {
    name: 'baseline',
    move(pos: Position, millis: number, depth = 0): number {
      if (search === null || bound !== pos) {
        search = new BaselineSearch(pos);
        bound = pos;
      }
      search.searchMain(depth > 0 ? depth : 64, depth > 0 ? undefined : millis);
      return search.bestMove;
    },
  };
}
