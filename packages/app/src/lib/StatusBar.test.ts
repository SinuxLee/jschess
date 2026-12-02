import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import StatusBar from './StatusBar.svelte';
import { makeStore } from '../test-utils/store';
import { makeCoord, makeMove } from '@jschess/engine';

describe('StatusBar', () => {
  it('显示轮到谁与步数', () => {
    const { store } = makeStore();
    render(StatusBar, { store });
    expect(screen.getByText('红方走')).toBeTruthy();
    expect(screen.getByText('第 0 步')).toBeTruthy();
  });

  it('走子后同步新状态', async () => {
    const { store } = makeStore({ mode: 2 });
    render(StatusBar, { store });
    await store.applyHumanMove(makeMove(makeCoord(3, 9), makeCoord(3, 8)));
    flushSync();
    expect(screen.getByText('黑方走')).toBeTruthy();
    expect(screen.getByText('第 1 步')).toBeTruthy();
  });
});
