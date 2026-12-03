/**
 * Search — 对外只暴露「给局面和预算，返回着法」，内部由若干协作者拼起来：
 *
 *   SearchContext（棋盘 + 置换表 + 历史表 + 杀手表 + 时间）
 *     ├─ alpha-beta.ts   主搜索（PVS / 空着 / LMR / 将军延伸）
 *     ├─ quiescence.ts   静态搜索（只吃子 + SEE 过滤）
 *     ├─ move-picker.ts  着法排序
 *     └─ table.ts        置换表（跨搜索复用，按代淘汰）
 *
 * 根节点负责：迭代加深、Aspiration Window、把「整层跑完」的结果提交为 bestMove。
 * 被硬截止打断的层一律丢弃——宁可少算一层，也不返回半途的分值。
 */
import {
  MATE_VALUE,
  WIN_VALUE,
  generateMoves,
  isChecked,
  moveDst,
  type Position,
} from '@jschess/engine';
import { searchFull } from './alpha-beta';
import { MAX_PLY, SearchContext } from './context';
import { MovePicker } from './move-picker';
import { HASH_BETA, HASH_EXACT } from './table';
import { mateValue } from '../eval';

const LIMIT_DEPTH = MAX_PLY;

/** 一次搜索的可观测结果，bench / 对局工具据此判断「到底算到了几层」。 */
export interface SearchStats {
  /** 访问的节点数（主搜索 + 静态搜索各算一个）。 */
  readonly nodes: number;
  /** 完整跑完的迭代深度；0 表示一层都没跑完。 */
  readonly depth: number;
  /** 根节点分值（走棋方视角）。 */
  readonly score: number;
  readonly elapsedMs: number;
}

export interface RootResult {
  readonly score: number;
  readonly move: number;
}

export class Search {
  private readonly _ctx: SearchContext;
  private _bestMove = 0;
  private _completedDepth = 0;
  private _score = 0;
  private _elapsedMs = 0;

  constructor(pos: Position) {
    this._ctx = new SearchContext(pos);
  }

  get bestMove(): number {
    return this._bestMove;
  }

  get stats(): SearchStats {
    return {
      nodes: this._ctx.nodes,
      depth: this._completedDepth,
      score: this._score,
      elapsedMs: this._elapsedMs,
    };
  }

  searchMain(maxDepth: number, millis?: number): number {
    const startedAt = Date.now();
    const ctx = this._ctx;
    ctx.begin(millis);
    // 每次搜索都要清掉上一次的着法与进度：Search 实例是跨回合复用的，
    // 留着旧着法会在「本回合一层都没算完」时返回上一步的棋（可能非法）
    this._bestMove = 0;
    this._completedDepth = 0;
    this._score = 0;

    const limit = maxDepth || LIMIT_DEPTH;
    let score = 0;

    for (let depth = 1; depth <= limit; depth++) {
      if (!ctx.time.hasRoomForNext()) break;

      ctx.rootBest = 0;
      const r = this._searchRoot(depth, score);

      // 被打断的层不可信：不提交着法、不记深度
      if (ctx.aborted) break;

      score = r.score;
      this._completedDepth = depth;
      if (r.move !== 0) this._bestMove = r.move;

      if (score > WIN_VALUE || score < -WIN_VALUE) break;
      ctx.history.decay();
    }

    // 被打断时的子树结果不可信（虽然写入时已过滤），整表作废最省心
    if (ctx.aborted) ctx.tt.clear();

    // 预算再紧也要给一个能落子的着法（depth 1 都没跑完时 bestMove 会是 0）
    if (this._bestMove === 0) this._bestMove = this._fallbackMove();

    this._score = score;
    this._elapsedMs = Date.now() - startedAt;
    return score;
  }

  /**
   * Aspiration Window：以上一层分值为中心开小窗，失败就加倍放宽。
   * 大多数局面第一轮就能命中，省下的是 PVS 重新搜索的开销。
   */
  private _searchRoot(depth: number, prevScore: number): RootResult {
    const ctx = this._ctx;
    let delta = 40;
    let alpha = depth >= 4 ? prevScore - delta : -MATE_VALUE;
    let beta = depth >= 4 ? prevScore + delta : MATE_VALUE;

    for (let attempt = 0; attempt < 8; attempt++) {
      const r = this._rootWindow(depth, alpha, beta);
      if (ctx.aborted) return r;
      if (r.score <= alpha && alpha > -MATE_VALUE) {
        beta = alpha;
        alpha = Math.max(-MATE_VALUE, alpha - delta);
        delta *= 2;
        continue;
      }
      if (r.score >= beta && beta < MATE_VALUE) {
        beta = Math.min(MATE_VALUE, beta + delta);
        delta *= 2;
        continue;
      }
      return r;
    }
    return this._rootWindow(depth, -MATE_VALUE, MATE_VALUE);
  }

  private _rootWindow(depth: number, alphaIn: number, beta: number): RootResult {
    const ctx = this._ctx;
    const pos = ctx.pos;
    const key = pos.zobristKey;
    const lock = pos.zobristLock;
    const distance = pos.distance;

    const hash = ctx.tt.get(key, lock, depth, alphaIn, beta, distance);
    const ply = distance & (MAX_PLY - 1);
    const picker = new MovePicker(
      pos,
      {
        hashMove: hash.mv,
        killer1: 0,
        killer2: 0,
        history: ctx.history,
        side: pos.sdPlayer,
      },
      ctx.movesAt(ply),
      ctx.scoresAt(ply),
    );

    let alpha = alphaIn;
    let bestMove = 0;
    let bestVl = -MATE_VALUE;
    let searched = 0;
    let flag = HASH_BETA;

    for (;;) {
      const mv = picker.next();
      if (mv === -1) break;

      const isCapture = pos.squares[moveDst(mv)] !== 0;
      if (!pos.makeMove(mv, isChecked)) continue;
      searched++;

      let vl: number;
      if (searched === 1) {
        vl = -searchFull(ctx, -beta, -alpha, depth - 1, true);
      } else {
        vl = -searchFull(ctx, -alpha - 1, -alpha, depth - 1, true);
        if (vl > alpha && vl < beta) vl = -searchFull(ctx, -beta, -alpha, depth - 1, true);
      }
      pos.undoMakeMove();

      if (ctx.aborted) return { score: bestVl === -MATE_VALUE ? alpha : bestVl, move: bestMove };

      if (vl > bestVl) {
        bestVl = vl;
        bestMove = mv;
        if (vl >= beta) {
          if (ctx.aborted) return { score: vl, move: mv };
          ctx.tt.set(key, lock, depth, HASH_BETA, vl, mv, distance);
          if (!isCapture) ctx.history.add(mv, depth, pos.sdPlayer);
          return { score: vl, move: mv };
        }
        if (vl > alpha) {
          alpha = vl;
          flag = HASH_EXACT;
        }
      }
    }

    if (searched === 0) return { score: mateValue(pos), move: 0 };

    ctx.tt.set(key, lock, depth, flag, bestVl, bestMove, distance);
    return { score: bestVl, move: bestMove };
  }

  /** 第一个合法着法，作为极端情况下的兜底。 */
  private _fallbackMove(): number {
    const pos = this._ctx.pos;
    for (const mv of generateMoves(pos)) {
      if (pos.makeMove(mv, isChecked)) {
        pos.undoMakeMove();
        return mv;
      }
    }
    return 0;
  }
}
