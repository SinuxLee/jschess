import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import Toast from './Toast.svelte';
import type { GameStore } from '@jschess/game';
import type { GameEvent, GameOutcome } from '@jschess/engine';

/** Toast 只依赖 store.subscribe，用假 store 精确控制事件。 */
class FakeStore {
  private readonly _handlers = new Set<(e: GameEvent) => void>();
  subscribe(fn: (e: GameEvent) => void): () => void {
    this._handlers.add(fn);
    return () => this._handlers.delete(fn);
  }
  emit(e: GameEvent): void {
    for (const fn of this._handlers) fn(e);
    flushSync();
  }
}

function setup() {
  const store = new FakeStore();
  render(Toast, { store: store as unknown as GameStore });
  return store;
}

describe('Toast', () => {
  it('将军时提示将军', () => {
    const store = setup();
    store.emit({ type: 'check', side: 0, wav: 'check' });
    expect(screen.getByText('将军！')).toBeTruthy();
  });

  it('非法着法有提示', () => {
    const store = setup();
    store.emit({ type: 'illegalAttempt', reason: 'illegal move', wav: 'illegal' });
    expect(screen.getByText('此步不合法')).toBeTruthy();
  });

  it.each<[GameOutcome, string]>([
    [{ kind: 'checkmate', winner: 0 }, '红方胜！'],
    [{ kind: 'checkmate', winner: 1 }, '黑方胜！'],
    [{ kind: 'stalemate', winner: 1 }, '黑方胜 · 对方困毙'],
    [{ kind: 'perpetual-check', winner: 0 }, '红方胜 · 对方长将'],
    [{ kind: 'repetition' }, '三次重复，和棋'],
  ])('终局文案：%j → %s', (outcome, text) => {
    const store = setup();
    store.emit({ type: 'gameOver', outcome, wav: 'mate' });
    expect(screen.getByText(text)).toBeTruthy();
  });
});
