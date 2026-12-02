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
  WAV,
  type GameEvent,
  type GameOutcome,
} from '@jschess/engine';
import { EventBus } from './events';
import { GamePhase, canTransition, type GameState } from './state';
import { AIWorkerClient } from './ai-client/worker-client';

const INITIAL_FEN = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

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
}

export class GameStore {
  private readonly _pos = new Position();
  private readonly _ai: AIWorkerClient;
  private readonly _bus = new EventBus();
  private _phase: GamePhase = GamePhase.IDLE;
  private _plies = 0;
  /** Ordered move history (length === _plies after every stable point). */
  private _history: number[] = [];
  private _mode: AIMode = 0;
  private _level: Level = 0;
  private _handicap: Handicap = 0;
  private _animated = true;
  /** 终局结果；null 表示对局进行中。终局后不再征询 AI，也不接受落子。 */
  private _outcome: GameOutcome | null = null;

  constructor(opts: GameStoreOptions) {
    this._ai = opts.ai;
    this._mode = opts.mode ?? 0;
    this._level = opts.level ?? 0;
    this._handicap = opts.handicap ?? 0;
    this._animated = opts.animated ?? true;
    fromFen(this._pos, opts.initialFen ?? INITIAL_FEN, isChecked);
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

  /** True when the current side-to-move is the AI (including dual-AI). */
  shouldAIMove(): boolean {
    if (this.isOver) return false;
    const c = this._computer;
    if (c === 2) return true;
    if (c === -1) return false;
    return this._pos.sdPlayer === c;
  }

  /** Thinking-time budget in ms derived from level (10 / 100 / 1000). */
  get aiMillis(): number {
    return Math.pow(10, this._level + 1);
  }

  // --- actions -----------------------------------------------------------

  /**
   * Restart the game. If `fen` omitted, uses the handicap startup FEN.
   * Emits `{type:'restart', fen, wav:NEWGAME}` for audio cueing.
   */
  restart(fen?: string): void {
    const startup = fen ?? STARTUP_FEN[this._handicap];
    fromFen(this._pos, startup, isChecked);
    this._plies = 0;
    this._history = [];
    this._phase = GamePhase.IDLE;
    this._outcome = null;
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
    const applied = this._pos.makeMove(mv, isChecked);
    if (!applied) {
      this._transition(GamePhase.IDLE);
      this._bus.emit({ type: 'illegalAttempt', reason: 'self-check', wav: WAV.ILLEGAL });
      return false;
    }

    this._plies++;
    this._history.push(mv);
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
      mv = await this._ai.request(fen, millis);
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
    this._pos.makeMove(mv, isChecked);
    this._plies++;
    this._history.push(mv);
    this._emitMoveEvents(mv, captured !== 0);
    this._transition(GamePhase.IDLE);
    return true;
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
   * 悔棋。若悔完轮到 AI（说明 AI 刚应过一手），再退一步，
   * 让人类回到自己上一步之前重新选择。
   */
  retract(): void {
    if (this._plies === 0) return;
    if (this._phase !== GamePhase.IDLE) return;

    this._pos.undoMakeMove();
    this._plies--;
    this._history.pop();

    // If the AI was about to move next, that implies the AI just moved and
    // the turn has flipped back to the human. Undo the AI's move too.
    if (this._plies > 0 && this.shouldAIMove()) {
      this._pos.undoMakeMove();
      this._plies--;
      this._history.pop();
    }

    this._outcome = null;
    this._bus.emit({ type: 'retract', plies: this._plies });
  }

  /**
   * Jump to the board state after exactly `targetPlies` plies have been
   * played. Used by MoveList click-to-rewind. Undoes back to the start, then
   * replays the first `targetPlies` moves from history. Clamps to
   * [0, current plies] and no-ops outside IDLE.
   */
  jumpToPly(targetPlies: number): void {
    if (this._phase !== GamePhase.IDLE) return;
    const target = Math.max(0, Math.min(targetPlies, this._plies));
    if (target === this._plies) return;

    while (this._plies > 0) {
      this._pos.undoMakeMove();
      this._plies--;
    }
    const replay = this._history.slice(0, target);
    this._history = [];
    for (const mv of replay) {
      if (!this._pos.makeMove(mv, isChecked)) break;
      this._plies++;
      this._history.push(mv);
    }
    this._outcome = null;
    this._bus.emit({ type: 'retract', plies: this._plies });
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
