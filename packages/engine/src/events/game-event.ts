/**
 * WAV — 游戏层发出的音效标识。取稳定字符串，app 层据此映射到音频文件，
 * 不需要知道编码细节。
 */
export const WAV = Object.freeze({
  MOVE: 'move',
  CAPTURE: 'capture',
  CHECK: 'check',
  MATE: 'mate',
  ILLEGAL: 'illegal',
  CLICK: 'click',
  NEWGAME: 'newgame',
  LOSS: 'loss',
  DRAW: 'draw',
} as const);

export type WavId = (typeof WAV)[keyof typeof WAV];

/**
 * GameStore 广播的对局事件。
 *
 * 用 `type` 做判别式；消费方的 switch 必须穷尽所有分支（不要写 default），
 * 这样新增事件时会在类型检查阶段暴露所有待改的消费者。
 *
 * `restart`  重开（播放 NEWGAME）
 * `select`   点选己方棋子（播放 CLICK）
 * `retract`  悔棋/跳转，携带当前剩余步数与本次退了几步，消费方据此重建着法列表
 * `restored` 恢复存档后的局面（静音，不要当成新开一局）
 * `gameOver` 终局（将死/困毙/长将/重复和棋），一次对局只发一次
 */
import type { GameOutcome } from '../rules/outcome';

/**
 * 非法着法的来源，消费方据此给不同文案（玩家走错 vs AI 出错）。
 * 取值是稳定字符串，改动会连带影响 Toast 与测试。
 */
export type IllegalReason = 'illegal move' | 'self-check' | 'ai returned illegal move';

export type GameEvent =
  | { readonly type: 'stateChanged'; readonly state: 'idle' | 'animating' | 'thinking' }
  | {
      readonly type: 'moveApplied';
      readonly mv: number;
      readonly capture: boolean;
      readonly wav: WavId;
    }
  | { readonly type: 'capture'; readonly mv: number; readonly wav: WavId }
  | { readonly type: 'check'; readonly side: 0 | 1; readonly wav: WavId }
  | { readonly type: 'gameOver'; readonly outcome: GameOutcome; readonly wav: WavId }
  | { readonly type: 'illegalAttempt'; readonly reason: IllegalReason; readonly wav: WavId }
  | { readonly type: 'restart'; readonly fen: string; readonly wav: WavId }
  | { readonly type: 'restored'; readonly fen: string; readonly plies: number }
  | { readonly type: 'select'; readonly sq: number; readonly wav: WavId }
  | {
      readonly type: 'retract';
      /** 回退后剩余的步数。 */
      readonly plies: number;
      /** 本次回退了几步（连退 AI 应招时为 2）；跳转局面时为 0。 */
      readonly undone: number;
      /** 是否从终局状态退回（用于提示「可以接着下」）。 */
      readonly reopened: boolean;
    }
  | {
      /** 复盘游标移动（终局后回看，不改变着法记录）。 */
      readonly type: 'review';
      readonly fen: string;
      /** 游标停在第几步（0 = 开局）。 */
      readonly ply: number;
      /** false 表示已经退出复盘，回到终局局面。 */
      readonly reviewing: boolean;
    };
