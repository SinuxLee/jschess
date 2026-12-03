import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import ResultCard from './ResultCard.svelte';
import { makeStore } from '../test-utils/store';

/** 一步杀：红车 i9→g9，黑将被将死。 */
const MATE_FEN = '3k1R3/9/9/9/9/9/9/9/9/3K5 w - - 0 1';
const MATE_MV = 13880;

async function mateOnce(mode: 0 | 2 = 2) {
  const handle = makeStore({ fen: MATE_FEN, mode });
  const onRestart = vi.fn();
  const onOpenSettings = vi.fn();
  render(ResultCard, { store: handle.store, onRestart, onOpenSettings });
  await handle.store.applyHumanMove(MATE_MV);
  flushSync();
  return { ...handle, onRestart, onOpenSettings };
}

describe('ResultCard', () => {
  it('对局进行中不显示', () => {
    const { store } = makeStore();
    render(ResultCard, { store, onRestart: vi.fn(), onOpenSettings: vi.fn() });
    flushSync();
    expect(document.querySelector('.result-card')).toBeNull();
  });

  it('双人对弈显示「红方胜」与总步数', async () => {
    await mateOnce(2);
    expect(screen.getByText('红方胜')).toBeTruthy();
    expect(screen.getByText('黑方被将死 · 共 1 步')).toBeTruthy();
  });

  it('人机对局用第一人称，次要按钮是换难度', async () => {
    await mateOnce(0);
    expect(screen.getByText('你赢了')).toBeTruthy();
    expect(screen.getByText('将死对方 · 共 1 步')).toBeTruthy();
    expect(screen.getByText('换个难度')).toBeTruthy();
  });

  it('点「再来一局」会重开并收起卡片', async () => {
    const { onRestart } = await mateOnce(2);
    await fireEvent.click(screen.getByText('再来一局'));
    expect(onRestart).toHaveBeenCalledOnce();
    await waitFor(() => expect(document.querySelector('.result-card')).toBeNull());
  });

  it('点次要按钮只打开设置，不直接重开', async () => {
    const { onOpenSettings, onRestart } = await mateOnce(0);
    await fireEvent.click(screen.getByText('换个难度'));
    expect(onOpenSettings).toHaveBeenCalledOnce();
    expect(onRestart).not.toHaveBeenCalled();
  });

  it('Esc 可以收起', async () => {
    await mateOnce(2);
    await fireEvent.keyDown(window, { key: 'Escape' });
    flushSync();
    expect(document.querySelector('.result-card')).toBeNull();
  });

  it('收起后下一局终局会重新弹出', async () => {
    const { store } = await mateOnce(2);
    await fireEvent.keyDown(window, { key: 'Escape' });
    flushSync();
    expect(document.querySelector('.result-card')).toBeNull();

    store.restart(MATE_FEN);
    await store.applyHumanMove(MATE_MV);
    flushSync();
    expect(screen.getByText('红方胜')).toBeTruthy();
  });

  it('点「看复盘」进入复盘并收起卡片', async () => {
    const { store } = await mateOnce(2);
    await fireEvent.click(screen.getByText('看复盘'));
    flushSync();
    expect(store.reviewing).toBe(true);
    expect(document.querySelector('.result-card')).toBeNull();
  });

  it('复盘翻页时卡片不会重新弹出来', async () => {
    const { store } = await mateOnce(2);
    await fireEvent.click(screen.getByText('看复盘'));
    store.reviewTo(0);
    flushSync();
    expect(store.state.plies).toBe(0);
    expect(document.querySelector('.result-card')).toBeNull();
  });
});
