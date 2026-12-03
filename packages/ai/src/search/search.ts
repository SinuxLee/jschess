/**
 * Alpha-beta 搜索引擎。
 *
 * Uses iterative deepening, transposition table, null-move pruning,
 * move ordering (hashMove > MVV captures > killers > history), and
 * quiescence search on captures only. Stateless between calls — the
 * caller holds the Position; the Search only owns its hash + history.
 */
import {
  MATE_VALUE,
  WIN_VALUE,
  NULL_OKAY_MARGIN,
  NULL_SAFE_MARGIN,
  generateMoves,
  isChecked,
  evaluate,
  repValue,
  mateValue,
  type Position,
} from '@jschess/engine';
import { HashTable, HASH_ALPHA, HASH_BETA, HASH_EXACT } from './hashtable';
import { MoveSort, HistoryTable } from './movesort';

const LIMIT_DEPTH = 64;

/** 一次搜索的可观测结果，bench / 对比工具据此判断「到底算到了几层」。 */
export interface SearchStats {
  /** 访问的节点数（_searchFull + _searchQuiet 各算一个）。 */
  readonly nodes: number;
  /** 完整跑完的迭代深度；0 表示一层都没跑完。 */
  readonly depth: number;
  /** 根节点的分值（走棋方视角）。 */
  readonly score: number;
  readonly elapsedMs: number;
}

export class Search {
  private readonly _pos: Position;
  private readonly _hash = new HashTable();
  private readonly _history = new HistoryTable();
  private readonly _killers: Array<[number, number]>;
  bestMove = 0;
  private _nodes = 0;
  private _completedDepth = 0;
  private _score = 0;
  private _elapsedMs = 0;
  /** 软截止（决定是否再开一层）与硬截止（打断当前层）。 */
  private _softDeadline = Infinity;
  private _hardDeadline = Infinity;
  private _aborted = false;
  /** 当前这层迭代得到的根着法；只有整层跑完才提交给 bestMove。 */
  private _rootBest = 0;

  constructor(pos: Position) {
    this._pos = pos;
    this._killers = [];
    for (let i = 0; i < LIMIT_DEPTH; i++) this._killers.push([0, 0]);
  }

  /** 上一次 searchMain 的统计，供 bench / 难度标定使用。 */
  get stats(): SearchStats {
    return {
      nodes: this._nodes,
      depth: this._completedDepth,
      score: this._score,
      elapsedMs: this._elapsedMs,
    };
  }

  searchMain(maxDepth: number, millis?: number): number {
    const startedAt = Date.now();
    this.bestMove = 0;
    this._nodes = 0;
    this._completedDepth = 0;
    this._score = 0;
    this._aborted = false;
    this._rootBest = 0;
    let vl = 0;
    const limit = maxDepth || LIMIT_DEPTH;
    const budget = millis !== undefined && millis > 0 ? millis : Infinity;
    // 留 10% 收尾余量：宁可少开一层，也别超出玩家能感知的等待
    this._softDeadline = budget === Infinity ? Infinity : startedAt + budget;
    // 允许 15% 收尾余量：硬停在毫秒级反而会砍掉快要算完的一层
    this._hardDeadline = budget === Infinity ? Infinity : startedAt + budget * 1.15;
    this._hash.clear();
    this._history.clear();
    for (let i = 0; i < LIMIT_DEPTH; i++) {
      this._killers[i]![0] = 0;
      this._killers[i]![1] = 0;
    }
    this._pos.distance = 0;
    let lastIterationMs = 0;
    for (let depth = 1; depth <= limit; depth++) {
      // 下一层大约要 2 倍时间；宁可恶猜一点——真超了由硬截止兜底，
      // 而保守跳过会白白浪费剩余的预算（小预算档尤其明显）
      if (Date.now() + lastIterationMs * 2 >= this._softDeadline) break;
      const iterationStart = Date.now();
      this._rootBest = 0;
      const score = this._searchRoot(depth);
      // 被打断的层不可信：既不能提交着法，也不能记深度
      if (this._aborted) break;
      vl = score;
      this._completedDepth = depth;
      this._score = vl;
      if (this._rootBest !== 0) this.bestMove = this._rootBest;
      if (vl > WIN_VALUE || vl < -WIN_VALUE) break;
      lastIterationMs = Date.now() - iterationStart;
      if (Date.now() >= this._softDeadline) break;
      this._history.decay();
    }
    // 预算再紧也要给一个能落子的着法：depth 1 都没跑完时 bestMove 会是 0，
    // 上层（worker / match）会把它当成「引擎坏了」
    if (this.bestMove === 0) this.bestMove = this._fallbackMove();
    this._elapsedMs = Date.now() - startedAt;
    return vl;
  }

  /** 第一个合法着法，作为极端情况下的兜底。 */
  private _fallbackMove(): number {
    for (const mv of generateMoves(this._pos)) {
      if (this._pos.makeMove(mv, isChecked)) {
        this._pos.undoMakeMove();
        return mv;
      }
    }
    return 0;
  }

  private _searchRoot(depth: number): number {
    const pos = this._pos;
    let alpha = -MATE_VALUE;
    const beta = MATE_VALUE;
    const hashResult = this._hash.get(
      pos.zobristKey,
      pos.zobristLock,
      depth,
      alpha,
      beta,
      pos.distance,
    );
    const moves = generateMoves(pos);
    const sort = new MoveSort(
      moves,
      pos,
      hashResult.mv,
      this._killers[pos.distance]!,
      this._history.table,
    );
    let bestMove = 0;
    let mv: number;
    while ((mv = sort.next()) !== -1) {
      if (!pos.makeMove(mv, isChecked)) continue;
      const vl = -this._searchFull(-beta, -alpha, depth - 1, false);
      pos.undoMakeMove();
      if (vl > alpha) {
        alpha = vl;
        bestMove = mv;
        if (alpha >= beta) break;
      }
    }
    if (bestMove !== 0 && !this._aborted) {
      this._rootBest = bestMove;
      this._hash.set(
        pos.zobristKey,
        pos.zobristLock,
        depth,
        HASH_EXACT,
        alpha,
        bestMove,
        pos.distance,
      );
    }
    return alpha;
  }

  /** 每 1024 个节点看一次表：这是「不超预算」的唯一保证。 */
  private _checkTime(): void {
    if (this._aborted) return;
    if ((this._nodes & 1023) === 0 && Date.now() >= this._hardDeadline) this._aborted = true;
  }

  private _searchFull(alphaIn: number, beta: number, depthIn: number, nullOk: boolean): number {
    this._nodes++;
    this._checkTime();
    if (this._aborted) return alphaIn;
    const pos = this._pos;
    let alpha = alphaIn;
    let depth = depthIn;
    if (depth <= 0) return this._searchQuiet(alpha, beta);
    const rep = repValue(pos);
    if (rep !== 0) return rep;
    const hashResult = this._hash.get(
      pos.zobristKey,
      pos.zobristLock,
      depth,
      alpha,
      beta,
      pos.distance,
    );
    if (hashResult.hit) return hashResult.vl;
    if (nullOk && !pos.inCheck() && pos.distance > 0) {
      const vlNull = evaluate(pos);
      if (vlNull >= beta + NULL_OKAY_MARGIN) {
        pos.nullMove(isChecked);
        const vl = -this._searchFull(-beta, 1 - beta, depth - 3, false);
        pos.undoNullMove();
        if (vl >= beta) {
          if (vl >= WIN_VALUE) return beta;
          if (vlNull >= beta + NULL_SAFE_MARGIN) return vl;
          depth--;
        }
      }
    }
    const moves = generateMoves(pos);
    const sort = new MoveSort(
      moves,
      pos,
      hashResult.mv,
      this._killers[pos.distance]!,
      this._history.table,
    );
    let hashFlag = HASH_ALPHA;
    let bestMove = 0;
    let bestVl = -MATE_VALUE;
    let mv: number;
    while ((mv = sort.next()) !== -1) {
      if (!pos.makeMove(mv, isChecked)) continue;
      const vl = -this._searchFull(-beta, -alpha, depth - 1, true);
      pos.undoMakeMove();
      if (vl > bestVl) {
        bestVl = vl;
        if (vl >= beta) {
          hashFlag = HASH_BETA;
          bestMove = mv;
          if (pos.squares[mv >> 8]! === 0) {
            const k = this._killers[pos.distance]!;
            if (k[0] !== mv) {
              k[1] = k[0]!;
              k[0] = mv;
            }
          }
          this._history.add(mv, depth);
          break;
        }
        if (vl > alpha) {
          hashFlag = HASH_EXACT;
          alpha = vl;
          bestMove = mv;
        }
      }
    }
    if (bestVl === -MATE_VALUE) return mateValue(pos);
    if (this._aborted) return bestVl;
    this._hash.set(
      pos.zobristKey,
      pos.zobristLock,
      depth,
      hashFlag,
      bestVl,
      bestMove,
      pos.distance,
    );
    return bestVl;
  }

  private _searchQuiet(alphaIn: number, beta: number): number {
    this._nodes++;
    this._checkTime();
    if (this._aborted) return alphaIn;
    const pos = this._pos;
    let alpha = alphaIn;
    const rep = repValue(pos);
    if (rep !== 0) return rep;
    let vl = evaluate(pos);
    if (vl >= beta) return vl;
    if (vl > alpha) alpha = vl;
    const allMoves = generateMoves(pos);
    const capMoves = allMoves.filter((mv) => pos.squares[mv >> 8]! !== 0);
    capMoves.sort((a, b) => (pos.squares[b >> 8]! & 7) - (pos.squares[a >> 8]! & 7));
    for (const mv of capMoves) {
      if (!pos.makeMove(mv, isChecked)) continue;
      const childVl = -this._searchQuiet(-beta, -alpha);
      pos.undoMakeMove();
      if (childVl > vl) {
        vl = childVl;
        if (vl >= beta) return vl;
        if (vl > alpha) alpha = vl;
      }
    }
    return vl;
  }
}
