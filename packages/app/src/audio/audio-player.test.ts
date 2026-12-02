import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { WAV } from '@jschess/engine';
import type { GameEvent } from '@jschess/engine';
import { AudioPlayer } from './audio-player';
import { SOUND_URLS } from './sounds';

/** 记录所有被请求播放的音频地址。 */
class FakeAudio {
  static played: string[] = [];
  static shouldThrow = false;
  constructor(public readonly src: string) {
    if (FakeAudio.shouldThrow) throw new Error('quota exceeded');
  }
  play(): Promise<void> {
    FakeAudio.played.push(this.src);
    return Promise.resolve();
  }
}

class FakeStore {
  private readonly _handlers = new Set<(e: GameEvent) => void>();
  subscribe(fn: (e: GameEvent) => void): () => void {
    this._handlers.add(fn);
    return () => this._handlers.delete(fn);
  }
  emit(e: GameEvent): void {
    for (const fn of this._handlers) fn(e);
  }
}

const originalAudio = globalThis.Audio;

beforeEach(() => {
  FakeAudio.played = [];
  FakeAudio.shouldThrow = false;
  globalThis.Audio = FakeAudio as unknown as typeof Audio;
});

afterEach(() => {
  globalThis.Audio = originalAudio;
  vi.restoreAllMocks();
});

describe('AudioPlayer', () => {
  it('按事件播放对应音效', () => {
    const store = new FakeStore();
    const player = new AudioPlayer(store as never);

    store.emit({ type: 'moveApplied', mv: 1, capture: false, wav: WAV.MOVE });
    store.emit({ type: 'capture', mv: 1, wav: WAV.CAPTURE });
    store.emit({ type: 'check', side: 0, wav: WAV.CHECK });
    store.emit({ type: 'restart', fen: '', wav: WAV.NEWGAME });
    store.emit({ type: 'select', sq: 1, wav: WAV.CLICK });
    store.emit({ type: 'retract', plies: 0, undone: 1, reopened: false });
    store.emit({ type: 'illegalAttempt', reason: 'illegal move', wav: WAV.ILLEGAL });

    expect(FakeAudio.played).toEqual([
      SOUND_URLS.move,
      SOUND_URLS.capture,
      SOUND_URLS.check,
      SOUND_URLS.newgame,
      SOUND_URLS.click,
      SOUND_URLS.move,
      SOUND_URLS.illegal,
    ]);
    player.close();
  });

  it('吃子走子播放 CAPTURE，普通走子播放 MOVE', () => {
    const store = new FakeStore();
    new AudioPlayer(store as never);

    store.emit({ type: 'moveApplied', mv: 1, capture: true, wav: WAV.CAPTURE });
    expect(FakeAudio.played).toEqual([SOUND_URLS.capture]);
  });

  it('分胜负播 MATE，和棋播 DRAW', () => {
    const store = new FakeStore();
    new AudioPlayer(store as never);

    store.emit({ type: 'gameOver', outcome: { kind: 'checkmate', winner: 0 }, wav: WAV.MATE });
    store.emit({ type: 'gameOver', outcome: { kind: 'repetition' }, wav: WAV.DRAW });
    expect(FakeAudio.played).toEqual([SOUND_URLS.mate, SOUND_URLS.draw]);
  });

  it('stateChanged 不发声', () => {
    const store = new FakeStore();
    new AudioPlayer(store as never);
    store.emit({ type: 'stateChanged', state: 'idle' });
    expect(FakeAudio.played).toEqual([]);
  });

  it('静音后不再播放，重新开启后恢复', () => {
    const store = new FakeStore();
    const player = new AudioPlayer(store as never);
    player.setEnabled(false);
    store.emit({ type: 'moveApplied', mv: 1, capture: false, wav: WAV.MOVE });
    expect(FakeAudio.played).toEqual([]);

    player.setEnabled(true);
    store.emit({ type: 'moveApplied', mv: 1, capture: false, wav: WAV.MOVE });
    expect(FakeAudio.played).toHaveLength(1);
  });

  it('构造音频失败时静默吞掉异常', () => {
    FakeAudio.shouldThrow = true;
    const store = new FakeStore();
    new AudioPlayer(store as never);
    expect(() =>
      store.emit({ type: 'moveApplied', mv: 1, capture: false, wav: WAV.MOVE }),
    ).not.toThrow();
  });

  it('close 后不再响应事件', () => {
    const store = new FakeStore();
    const player = new AudioPlayer(store as never);
    player.close();
    store.emit({ type: 'moveApplied', mv: 1, capture: false, wav: WAV.MOVE });
    expect(FakeAudio.played).toEqual([]);
  });
});
