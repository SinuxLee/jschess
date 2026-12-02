import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import Toast from './Toast.svelte';
import type { GameStore } from '@jschess/game';
import type { GameEvent, GameOutcome } from '@jschess/engine';

/** Toast 依赖 store.subscribe 与 store.state，用假 store 精确控制事件。 */
class FakeStore {
  private readonly _handlers = new Set<(e: GameEvent) => void>();
  /** computer：-1 不用电脑，0 AI 执红，1 AI 执黑，2 双机。plies 为半回合数。 */
  constructor(
    private _computer: -1 | 0 | 1 | 2 = 1,
    private _plies = 20,
  ) {}
  get state() {
    return { computer: this._computer, plies: this._plies };
  }
  subscribe(fn: (e: GameEvent) => void): () => void {
    this._handlers.add(fn);
    return () => this._handlers.delete(fn);
  }
  emit(e: GameEvent): void {
    for (const fn of this._handlers) fn(e);
    flushSync();
  }
}

function setup(computer: -1 | 0 | 1 | 2 = 1) {
  const store = new FakeStore(computer);
  render(Toast, { store: store as unknown as GameStore });
  return store;
}

describe('Toast', () => {
  it('将军时提示将军', () => {
    const store = setup();
    store.emit({ type: 'check', side: 0, wav: 'check' });
    expect(screen.getByText('将军！')).toBeTruthy();
  });

  it('玩家走错与 AI 出错给不同提示', () => {
    const store = setup();
    store.emit({ type: 'illegalAttempt', reason: 'illegal move', wav: 'illegal' });
    expect(screen.getByText('这步不能走')).toBeTruthy();
  });

  it('送将单独提示', () => {
    const store = setup();
    store.emit({ type: 'illegalAttempt', reason: 'self-check', wav: 'illegal' });
    expect(screen.getByText('不能送将')).toBeTruthy();
  });

  it('AI 返回非法着法时不把锅甩给玩家', () => {
    const store = setup();
    store.emit({ type: 'illegalAttempt', reason: 'ai returned illegal move', wav: 'illegal' });
    expect(screen.getByText('AI 出错了，请重新走一步')).toBeTruthy();
  });

  it.each<[GameOutcome, -1 | 0 | 1 | 2, string]>([
    [{ kind: 'checkmate', winner: 0 }, 1, '你赢了 · 将死对方'],
    [{ kind: 'checkmate', winner: 0 }, 0, '你输了 · 被将死'],
    [{ kind: 'stalemate', winner: 1 }, -1, '黑方胜 · 红方困毙'],
    [{ kind: 'perpetual-check', winner: 0 }, 2, '红方胜 · 黑方长将判负'],
    [{ kind: 'repetition' }, 1, '和棋 · 三次重复'],
  ])('终局文案：%j（computer=%i）→ %s', (outcome, computer, text) => {
    const store = setup(computer);
    store.emit({ type: 'gameOver', outcome, wav: 'mate' });
    expect(screen.getByText(text)).toBeTruthy();
  });
});
