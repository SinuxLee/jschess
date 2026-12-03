import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import Controls from './Controls.svelte';
import { makeStore } from '../test-utils/store';
import { makeCoord, makeMove } from '@jschess/engine';

const props = (overrides: Record<string, unknown> = {}) => ({
  onRestart: vi.fn(),
  onToggleSound: vi.fn(),
  ...overrides,
});

describe('Controls', () => {
  it('渲染四档模式、让子与水平', () => {
    const { store } = makeStore();
    render(Controls, { store, ...props() });
    expect(screen.getByRole('option', { name: '双机对弈' })).toBeTruthy();
    expect(screen.getByRole('option', { name: '让九子' })).toBeTruthy();
    expect(screen.getByRole('option', { name: '专业' })).toBeTruthy();
  });

  it('改模式即时写回 store，但不自动重开', async () => {
    const { store } = makeStore({ mode: 0 });
    const onRestart = vi.fn();
    render(Controls, { store, ...props({ onRestart }) });

    await fireEvent.change(screen.getByLabelText('谁先走') as HTMLElement, {
      target: { value: '2' },
    });
    flushSync();
    expect(store.state.mode).toBe(2);
    expect(onRestart).not.toHaveBeenCalled();
  });

  it('改水平即时生效并影响思考时长', async () => {
    const { store } = makeStore();
    render(Controls, { store, ...props() });
    await fireEvent.change(screen.getByLabelText('电脑水平') as HTMLElement, {
      target: { value: '2' },
    });
    flushSync();
    expect(store.aiMillis).toBe(1600);
  });

  it('重新开始会回调并关闭抽屉', async () => {
    const { store } = makeStore();
    const onRestart = vi.fn();
    const onClose = vi.fn();
    render(Controls, { store, ...props({ onRestart, onClose, open: true }) });

    await fireEvent.click(screen.getByDisplayValue('重新开始'));
    expect(onRestart).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('悔棋按钮会退一步', async () => {
    const { store } = makeStore({ mode: 2 });
    render(Controls, { store, ...props() });
    await store.applyHumanMove(makeMove(makeCoord(3, 9), makeCoord(3, 8)));
    flushSync();
    await fireEvent.click(screen.getByDisplayValue('悔棋'));
    expect(store.state.plies).toBe(0);
  });

  it('音效开关触发回调', async () => {
    const { store } = makeStore();
    const onToggleSound = vi.fn();
    render(Controls, { store, ...props({ onToggleSound }) });
    await fireEvent.click(screen.getByLabelText('音效'));
    expect(onToggleSound).toHaveBeenCalled();
  });

  it('抽屉打开时带 open 类与关闭按钮', async () => {
    const { store } = makeStore();
    const onClose = vi.fn();
    render(Controls, { store, ...props({ open: true, onClose }) });

    expect(document.querySelector('#game_menu')!.classList.contains('open')).toBe(true);
    const close = screen.getByLabelText('关闭');
    await fireEvent.click(close);
    expect(onClose).toHaveBeenCalledOnce();
  });
});
