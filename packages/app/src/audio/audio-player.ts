/**
 * AudioPlayer：把 GameStore 的事件流桥接到浏览器音频。
 * 构造时订阅，close() 时退订。播放失败（自动播放策略、文件缺失）直接吞掉，
 * 音效只是装饰。
 *
 * 事件 → 音效：
 *   moveApplied     capture ? CAPTURE : MOVE
 *   capture         CAPTURE
 *   check           CHECK
 *   gameOver        MATE（分胜负） / DRAW（和棋）
 *   illegalAttempt  ILLEGAL
 *   restart         NEWGAME
 *   select          CLICK
 *   retract         MOVE
 *   stateChanged    静音
 */
import { WAV, outcomeWinner, type GameEvent, type WavId } from '@jschess/engine';
import type { GameStore } from '@jschess/game';
import { SOUND_URLS } from './sounds';

export class AudioPlayer {
  private readonly _unsub: () => void;
  private _enabled = true;

  constructor(store: GameStore) {
    this._unsub = store.subscribe((e) => this._onEvent(e));
  }

  setEnabled(on: boolean): void {
    this._enabled = on;
  }

  close(): void {
    this._unsub();
  }

  private _onEvent(e: GameEvent): void {
    if (!this._enabled) return;
    switch (e.type) {
      case 'moveApplied':
        this._play(e.capture ? WAV.CAPTURE : WAV.MOVE);
        return;
      case 'capture':
        this._play(WAV.CAPTURE);
        return;
      case 'check':
        this._play(WAV.CHECK);
        return;
      case 'gameOver':
        this._play(outcomeWinner(e.outcome) === null ? WAV.DRAW : WAV.MATE);
        return;
      case 'illegalAttempt':
        this._play(WAV.ILLEGAL);
        return;
      case 'restart':
        this._play(WAV.NEWGAME);
        return;
      case 'select':
        this._play(WAV.CLICK);
        return;
      case 'retract':
        this._play(WAV.MOVE);
        return;
      case 'restored':
        // 恢复存档不是新开一局，保持安静
        return;
      case 'stateChanged':
        return;
    }
  }

  private _play(wav: WavId): void {
    try {
      const audio = new Audio(SOUND_URLS[wav]);
      void audio.play().catch(() => {});
    } catch {
      // swallow synchronous failures (e.g. quota); audio is cosmetic
    }
  }
}
