/**
 * GameStore — 对局编排：持有 Position、驱动 IDLE/ANIMATING/THINKING 状态机、
 * 记录历史、向 AI 请求着法，并把一切变化以 GameEvent 广播出去。
 * 渲染、音效、Worker 生命周期由 app 层订阅事件自行处理。
 */
import {
  Position,
  fromFen,
  toFen,
  isChecked,
  generateMoves,
  moveDst,
  moveSrc,
  adjudicate,
  outcomeWinner,
  chineseMove,
  WAV,
  type GameEvent,
  type GameOutcome,
} from '@jschess/engine';
import { EventBus } from './events';
import { GamePhase, canTransition, type GameState } from './state';
import { AIWorkerClient } from './ai-client/worker-client';

const INITIAL_FEN = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

/**
 * 三档难度的「时间 + 深度」双约束，下标与 Level 对齐。
 *
 * 只卡时间是不够的：同一档在快机器上会算到更深，玩家换台电脑就觉得难度变了。
 * 加上深度上限后，难度是**可复现**的；时间上限只是防止慢机器卡太久。
 */
export interface AILimit {
  readonly millis: number;
  readonly depth: number;
}

export const AI_LIMITS: readonly [AILimit, AILimit, AILimit] = [
  { millis: 60, depth: 6 }, // 入门：能看到一步吃子和简单杀
  { millis: 400, depth: 12 }, // 业余：中局战术基本不漏
  { millis: 1600, depth: 32 }, // 专业：只受时间限制
];

/** 三档难度的思考预算（ms），下标与 Level 对齐。 */
export const AI_MILLIS: readonly [number, number, number] = [
  AI_LIMITS[0].millis,
  AI_LIMITS[1].millis,
  AI_LIMITS[2].millis,
];

/** 开局 FEN，下标与 Handicap 对应：0=不让子 1=让左马 2=让双马 3=让九子。 */
export const STARTUP_FEN: readonly [string, string, string, string] = [
  'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1',
  'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKAB1R w - - 0 1',
  'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/R1BAKAB1R w - - 0 1',
  'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/9/1C5C1/9/RN2K2NR w - - 0 1',
];

export type AIMode = 0 | 1 | 2 | 3;
export type Level = 0 | 1 | 2;
export type Handicap = 0 | 1 | 2 | 3;

type StateLabel = 'idle' | 'animating' | 'thinking';

function phaseLabel(phase: GamePhase): StateLabel {
  return phase.toLowerCase() as StateLabel;
}

/**
 * 模式下标 → AI 执哪一方：
 *   0 我先走   → 1（AI 执黑）
 *   1 电脑先走 → 0（AI 执红，UI 翻转棋盘）
 *   2 不用电脑 → -1
 *   3 双机对弈 → 2（两侧都由 AI 走）
 */
function computerFromMode(mode: AIMode): -1 | 0 | 1 | 2 {
  switch (mode) {
    case 0:
      return 1;
    case 1:
      return 0;
    case 2:
      return -1;
    case 3:
      return 2;
  }
}

export interface GameStoreOptions {
  readonly ai: AIWorkerClient;
  readonly initialFen?: string;
  readonly mode?: AIMode;
  readonly level?: Level;
  readonly handicap?: Handicap;
  readonly animated?: boolean;
}

export interface GameStoreSnapshot extends GameState {
  readonly mode: AIMode;
  readonly level: Level;
  readonly handicap: Handicap;
  readonly animated: boolean;
  /** -1 no-AI, 0 AI red, 1 AI black, 2 dual-AI. */
  readonly computer: -1 | 0 | 1 | 2;
  /** 终局结果；未结束为 null。 */
  readonly outcome: GameOutcome | null;
  /** 每一手的著法（中式记谱），下标对齐 ply-1。 */
  readonly notations: readonly string[];
  /** 着法历史（打包后的 mv），用于存档恢复。 */
  readonly history: readonly number[];
  /** 本局起始 FEN（让位局不同），存档需要。 */
  readonly startFen: string;
  /** 当前走棋方是否被将军（棋盘据此把将/帅标红）。 */
  readonly inCheck: boolean;
  /** 是否处于终局复盘态（棋盘显示历史局面，不接受落子）。 */
  readonly reviewing: boolean;
}

export class GameStore {
  private readonly _pos = new Position();
  private readonly _ai: AIWorkerClient;
  private readonly _bus = new EventBus();
  private _phase: GamePhase = GamePhase.IDLE;
  private _plies = 0;
  /** Ordered move history (length === _plies after every stable point). */
  private _history: number[] = [];
  /** 与 _history 一一对应的中文记谱，悔棋/跳步时同步增删。 */
  private _notations: string[] = [];
  /** 本局起始 FEN，重开或恢复存档时更新。 */
  private _startFen: string = INITIAL_FEN;
  private _mode: AIMode = 0;
  private _level: Level = 0;
  private _handicap: Handicap = 0;
  private _animated = true;
  /** 终局结果；null 表示对局进行中。终局后不再征询 AI，也不接受落子。 */
  private _outcome: GameOutcome | null = null;
  /**
   * 复盘态：终局后回看历史。此时 `_plies` 是游标而不是记录长度，
   * `_history` / `_notations` 保持完整，退出复盘即回到终局。
   */
  private _reviewing = false;

  constructor(opts: GameStoreOptions) {
    this._ai = opts.ai;
    this._mode = opts.mode ?? 0;
    this._level = opts.level ?? 0;
    this._handicap = opts.handicap ?? 0;
    this._animated = opts.animated ?? true;
    this._startFen = opts.initialFen ?? INITIAL_FEN;
    fromFen(this._pos, this._startFen, isChecked);
  }

  get state(): GameStoreSnapshot {
    return {
      phase: this._phase,
      fen: toFen(this._pos),
      sideToMove: this._pos.sdPlayer === 0 ? 'RED' : 'BLACK',
      plies: this._plies,
      mode: this._mode,
      level: this._level,
      handicap: this._handicap,
      animated: this._animated,
      computer: this._computer,
      outcome: this._outcome,
      notations: this._notations,
      history: this._history,
      startFen: this._startFen,
      inCheck: this._pos.inCheck(),
      reviewing: this._reviewing,
    };
  }

  subscribe(handler: (event: GameEvent) => void): () => void {
    return this._bus.on(handler);
  }

  // --- match setup -------------------------------------------------------

  setMode(mode: AIMode): void {
    this._mode = mode;
  }
  setLevel(level: Level): void {
    this._level = level;
  }
  setHandicap(handicap: Handicap): void {
    this._handicap = handicap;
  }
  setAnimated(on: boolean): void {
    this._animated = on;
  }

  private get _computer(): -1 | 0 | 1 | 2 {
    return computerFromMode(this._mode);
  }

  /** 对局是否已结束（将死 / 困毙 / 长将 / 重复和棋）。 */
  get isOver(): boolean {
    return this._outcome !== null;
  }

  /** 终局结果，未结束时为 null。 */
  get outcome(): GameOutcome | null {
    return this._outcome;
  }

  /** 是否处于复盘态。 */
  get reviewing(): boolean {
    return this._reviewing;
  }

  // --- review ------------------------------------------------------------

  /**
   * 进入复盘。只有终局之后才有效；成功返回 true。
   *
   * 进入后停在终局局面，玩家自己往回翻。`_history` 不动，所以能来回走。
   */
  enterReview(): boolean {
    if (this._outcome === null || this._reviewing) return false;
    this._reviewing = true;
    this._emitReview();
    return true;
  }

  /** 退出复盘，回到终局那一刻的局面。 */
  exitReview(): void {
    if (!this._reviewing) return;
    this._rebuild(this._history.length);
    this._reviewing = false;
    this._emitReview();
  }

  /** 复盘游标跳转：0 = 开局，`history.length` = 终局。不截断着法记录。 */
  reviewTo(ply: number): void {
    if (!this._reviewing) return;
    const target = Math.max(0, Math.min(ply, this._history.length));
    if (target === this._plies) return;
    this._rebuild(target);
    this._emitReview();
  }

  /** 复盘游标前后移动，自动夹在 [0, 记录长度] 内。 */
  reviewStep(delta: number): void {
    this.reviewTo(this._plies + delta);
  }

  /** 从起始局面重放前 `target` 手；重放失败就停在失败处。 */
  private _rebuild(target: number): void {
    fromFen(this._pos, this._startFen, isChecked);
    let applied = 0;
    for (; applied < target; applied++) {
      if (!this._pos.makeMove(this._history[applied]!, isChecked)) break;
    }
    this._plies = applied;
  }

  private _emitReview(): void {
    this._bus.emit({
      type: 'review',
      fen: toFen(this._pos),
      ply: this._plies,
      reviewing: this._reviewing,
    });
  }

  /** True when the current side-to-move is the AI (including dual-AI). */
  shouldAIMove(): boolean {
    if (this.isOver) return false;
    const c = this._computer;
    if (c === 2) return true;
    if (c === -1) return false;
    return this._pos.sdPlayer === c;
  }

  /**
   * 思考预算（毫秒），按难度固定：入门 60 / 业余 400 / 专业 1600。
   *
   * 原来是 10 / 100 / 1000，入门档 10ms 连一层都算不完，专业档 1s 又因为
   * 搜索没有硬截止而实际跑 1.8s。现在搜索守时（见 ai/search 的时间管理），
   * 三档对应大约 d4 / d6 / d7。
   */
  get aiMillis(): number {
    return AI_LIMITS[this._level].millis;
  }

  /** 当前难度对应的搜索深度上限。 */
  get aiDepth(): number {
    return AI_LIMITS[this._level].depth;
  }

  // --- actions -----------------------------------------------------------

  /**
   * Restart the game. If `fen` omitted, uses the handicap startup FEN.
   * Emits `{type:'restart', fen, wav:NEWGAME}` for audio cueing.
   */
  restart(fen?: string): void {
    const startup = fen ?? STARTUP_FEN[this._handicap];
    this._startFen = startup;
    fromFen(this._pos, startup, isChecked);
    this._plies = 0;
    this._history = [];
    this._notations = [];
    this._phase = GamePhase.IDLE;
    this._outcome = null;
    this._reviewing = false;
    this._bus.emit({ type: 'stateChanged', state: phaseLabel(this._phase) });
    this._bus.emit({ type: 'restart', fen: toFen(this._pos), wav: WAV.NEWGAME });
  }

  /** Play a CLICK cue + announce selection; no board mutation. */
  select(sq: number): void {
    this._bus.emit({ type: 'select', sq, wav: WAV.CLICK });
  }

  async applyHumanMove(mv: number): Promise<boolean> {
    if (this._phase !== GamePhase.IDLE || this.isOver) return false;

    if (!this._isLegal(mv)) {
      this._bus.emit({ type: 'illegalAttempt', reason: 'illegal move', wav: WAV.ILLEGAL });
      return false;
    }

    this._transition(GamePhase.ANIMATING);
    const captured = this._pos.squares[moveDst(mv)] ?? 0;
    // 记谱要看「走之前」的局面（前/后取决于同线还有没有同名子）
    const notation = chineseMove(this._pos, mv);
    const applied = this._pos.makeMove(mv, isChecked);
    if (!applied) {
      this._transition(GamePhase.IDLE);
      this._bus.emit({ type: 'illegalAttempt', reason: 'self-check', wav: WAV.ILLEGAL });
      return false;
    }

    this._plies++;
    this._history.push(mv);
    this._notations.push(notation);
    this._emitMoveEvents(mv, captured !== 0);
    this._transition(GamePhase.IDLE);
    return true;
  }

  /** 向 AI 要一手；返回是否真的落了子（非法着法 / 空着返回 false）。 */
  async requestAiMove(millis: number): Promise<boolean> {
    if (this._phase !== GamePhase.IDLE) return false;
    this._transition(GamePhase.THINKING);
    const fen = toFen(this._pos);
    let mv: number;
    try {
      mv = await this._ai.request(fen, millis, this._plies, this.aiDepth);
    } catch (err) {
      this._transition(GamePhase.IDLE);
      throw err;
    }
    if (mv === 0 || !this._isLegal(mv)) {
      this._transition(GamePhase.IDLE);
      this._bus.emit({
        type: 'illegalAttempt',
        reason: 'ai returned illegal move',
        wav: WAV.ILLEGAL,
      });
      return false;
    }

    this._transition(GamePhase.ANIMATING);
    const captured = this._pos.squares[moveDst(mv)] ?? 0;
    const notation = chineseMove(this._pos, mv);
    this._pos.makeMove(mv, isChecked);
    this._plies++;
    this._history.push(mv);
    this._notations.push(notation);
    this._emitMoveEvents(mv, captured !== 0);
    this._transition(GamePhase.IDLE);
    this._ponderIfHumanTurn();
    return true;
  }

  /**
   * 人类回合「预热」：用一小段预算先把当前局面算一遍，把结果留在置换表里。
   *
   * 人类走了 AI 主变上的那一手时，AI 下一手能直接多算一层（实测均衡局面
   * 3 个里 2 个 +1 层，节点数不增）。**不缓存着法**，所以不会出现「返回过期着法」；
   * 预算封顶 300ms，人类手快时最多多等这么久。
   */
  private _ponderIfHumanTurn(): void {
    if (this.isOver || this.shouldAIMove() || this._computer === 2) return;
    const millis = Math.min(300, Math.round(this.aiMillis * 0.3));
    if (millis < 20) return;
    void this._ai
      .request(toFen(this._pos), millis, this._plies, 0, 'ponder')
      .catch(() => undefined);
  }

  /**
   * If it's the AI's turn (per mode + side-to-move) and we're IDLE,
   * fire requestAiMove with the level-derived millis budget. No-op otherwise.
   * Safe to call after every applyHumanMove / restart.
   */
  async triggerAIResponse(): Promise<boolean> {
    if (this._phase !== GamePhase.IDLE) return false;
    if (!this.shouldAIMove()) return false;
    return this.requestAiMove(this.aiMillis);
  }

  /**
   * 从当前局面重放一段历史，用于恢复存档。
   *
   * 遇到第一手非法着法就停下（存档可能来自旧版本或已损坏），返回实际重放的步数。
   * 不发 restart，避免恢复时播「新开一局」音效；只发一个静音的 restored 让 UI 同步局面。
   */
  replay(moves: readonly number[]): number {
    if (this._phase !== GamePhase.IDLE) return 0;
    this._reviewing = false;
    let applied = 0;
    for (const mv of moves) {
      if (!this._isLegal(mv)) break;
      const notation = chineseMove(this._pos, mv);
      if (!this._pos.makeMove(mv, isChecked)) break;
      this._plies++;
      this._history.push(mv);
      this._notations.push(notation);
      applied++;
    }
    if (applied === 0) return 0;
    this._outcome = adjudicate(this._pos) ?? null;
    this._bus.emit({ type: 'restored', fen: toFen(this._pos), plies: this._plies });
    return applied;
  }

  /**
   * 悔棋。若悔完轮到 AI（说明 AI 刚应过一手），再退一步，
   * 让人类回到自己上一步之前重新选择。
   */
  retract(): void {
    if (this._plies === 0) return;
    if (this._phase !== GamePhase.IDLE) return;
    // 复盘时游标可以往回走，但那是只读的；真要改棋必须先退出复盘
    if (this._reviewing) return;

    const reopened = this.isOver;
    let undone = 0;

    const undoOne = (): void => {
      this._pos.undoMakeMove();
      this._plies--;
      this._history.pop();
      this._notations.pop();
      undone++;
    };

    undoOne();
    // 退完发现轮到 AI（说明 AI 刚应过一手）就再退一步，让人类回到自己上一步之前
    if (this._plies > 0 && this.shouldAIMove()) undoOne();

    this._outcome = null;
    this._bus.emit({ type: 'retract', plies: this._plies, undone, reopened });
  }

  /**
   * Jump to the board state after exactly `targetPlies` plies have been
   * played. Used by MoveList click-to-rewind. Undoes back to the start, then
   * replays the first `targetPlies` moves from history. Clamps to
   * [0, current plies] and no-ops outside IDLE.
   */
  jumpToPly(targetPlies: number): void {
    if (this._phase !== GamePhase.IDLE) return;
    // 复盘里点棋谱是「翻到那一步」，不是「砍掉后面的棋」
    if (this._reviewing) {
      this.reviewTo(targetPlies);
      return;
    }
    const target = Math.max(0, Math.min(targetPlies, this._plies));
    if (target === this._plies) return;

    while (this._plies > 0) {
      this._pos.undoMakeMove();
      this._plies--;
    }
    const replay = this._history.slice(0, target);
    this._history = [];
    this._notations = [];
    for (const mv of replay) {
      const notation = chineseMove(this._pos, mv);
      if (!this._pos.makeMove(mv, isChecked)) break;
      this._plies++;
      this._history.push(mv);
      this._notations.push(notation);
    }
    this._outcome = null;
    this._bus.emit({ type: 'retract', plies: this._plies, undone: 0, reopened: false });
  }

  // --- private -----------------------------------------------------------

  private _emitMoveEvents(mv: number, capture: boolean): void {
    const wav = capture ? WAV.CAPTURE : WAV.MOVE;
    this._bus.emit({ type: 'moveApplied', mv, capture, wav });
    if (capture) this._bus.emit({ type: 'capture', mv, wav: WAV.CAPTURE });

    const outcome = adjudicate(this._pos);
    if (outcome) {
      this._outcome = outcome;
      const isDraw = outcomeWinner(outcome) === null;
      this._bus.emit({ type: 'gameOver', outcome, wav: isDraw ? WAV.DRAW : WAV.MATE });
      return;
    }

    if (this._pos.inCheck()) {
      this._bus.emit({ type: 'check', side: this._pos.sdPlayer as 0 | 1, wav: WAV.CHECK });
    }
  }

  private _transition(next: GamePhase): void {
    if (this._phase === next) return;
    if (!canTransition(this._phase, next)) {
      throw new Error(`illegal transition ${this._phase} -> ${next}`);
    }
    this._phase = next;
    this._bus.emit({ type: 'stateChanged', state: phaseLabel(next) });
  }

  private _isLegal(mv: number): boolean {
    const src = moveSrc(mv);
    const dst = moveDst(mv);
    if (mv === 0 || src === dst) return false;
    const moves = generateMoves(this._pos);
    if (!moves.includes(mv)) return false;
    const ok = this._pos.makeMove(mv, isChecked);
    if (!ok) return false;
    this._pos.undoMakeMove();
    return true;
  }
}
