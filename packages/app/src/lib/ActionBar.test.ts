import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import ActionBar from './ActionBar.svelte';
import { makeStore } from '../test-utils/store';
import { makeCoord, makeMove } from '@jschess/engine';

describe('ActionBar', () => {
  it('三个操作按钮都在，开局时悔棋不可点', () => {
    const { store } = makeStore();
    render(ActionBar, { store, onRestart: () => {}, onOpenSettings: () => {} });

    const retract = screen.getByRole('button', { name: '悔棋' }) as HTMLButtonElement;
    expect(retract.disabled).toBe(true);
    expect(screen.getByRole('button', { name: '重新开始' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '设置' })).toBeTruthy();
  });

  it('有棋可悔时按钮可用并触发悔棋', async () => {
    const { store } = makeStore({ mode: 2 });
    render(ActionBar, { store, onRestart: () => {}, onOpenSettings: () => {} });

    await store.applyHumanMove(makeMove(makeCoord(3, 9), makeCoord(3, 8)));
    flushSync();

    const retract = screen.getByRole('button', { name: '悔棋' }) as HTMLButtonElement;
    expect(retract.disabled).toBe(false);
    await fireEvent.click(retract);
    expect(store.state.plies).toBe(0);
  });

  it('重新开始与设置走回调', async () => {
    const { store } = makeStore();
    const onRestart = vi.fn();
    const onOpenSettings = vi.fn();
    render(ActionBar, { store, onRestart, onOpenSettings });

    await fireEvent.click(screen.getByRole('button', { name: '重新开始' }));
    await fireEvent.click(screen.getByRole('button', { name: '设置' }));
    expect(onRestart).toHaveBeenCalledOnce();
    expect(onOpenSettings).toHaveBeenCalledOnce();
  });

  it('AI 思考中悔棋置灰，避免点了没反应', async () => {
    const { store } = makeStore({
      mode: 1,
      moves: [makeMove(makeCoord(3, 9), makeCoord(3, 8))],
    });
    render(ActionBar, { store, onRestart: () => {}, onOpenSettings: () => {} });

    const pending = store.requestAiMove(50);
    flushSync();
    const retract = screen.getByRole('button', { name: '悔棋' }) as HTMLButtonElement;
    expect(retract.disabled).toBe(true);
    expect(retract.title).toBe('AI 正在思考，稍等');

    await pending;
    flushSync();
    expect(retract.disabled).toBe(false);
  });
});
