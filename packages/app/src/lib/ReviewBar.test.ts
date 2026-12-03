import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import ReviewBar from './ReviewBar.svelte';
import { makeStore } from '../test-utils/store';
import { makeCoord, makeMove } from '@jschess/engine';

/** 与 game-store 测试同一盘 8 手三次重复和棋，用来喂复盘。 */
const DRAW_FEN = '3k5/9/9/9/9/9/9/9/9/5K2R w - - 0 1';
const SHUTTLE = [
  makeMove(makeCoord(11, 12), makeCoord(11, 11)),
  makeMove(makeCoord(6, 3), makeCoord(7, 3)),
  makeMove(makeCoord(11, 11), makeCoord(11, 12)),
  makeMove(makeCoord(7, 3), makeCoord(6, 3)),
];

async function finishedStore() {
  const { store } = makeStore({ fen: DRAW_FEN, mode: 2 });
  for (let round = 0; round < 2; round++) {
    for (const mv of SHUTTLE) await store.applyHumanMove(mv);
  }
  return store;
}

describe('ReviewBar', () => {
  it('没进复盘时什么都不渲染', () => {
    const { store } = makeStore({ mode: 2 });
    render(ReviewBar, { store });
    flushSync();
    expect(document.querySelector('.review-row')).toBeNull();
  });

  it('进复盘后显示游标位置，终点时「下一步」禁用', async () => {
    const store = await finishedStore();
    store.enterReview();
    render(ReviewBar, { store });
    flushSync();

    expect(screen.getByText('8/8 步')).toBeTruthy();
    expect(screen.getByText('下一步').closest('button')!.disabled).toBe(true);
    expect(screen.getByText('上一步').closest('button')!.disabled).toBe(false);
  });

  it('上一步 / 下一步移动游标', async () => {
    const store = await finishedStore();
    store.enterReview();
    render(ReviewBar, { store });
    flushSync();

    await fireEvent.click(screen.getByText('上一步'));
    expect(store.state.plies).toBe(7);
    expect(screen.getByText('7/8 步')).toBeTruthy();

    await fireEvent.click(screen.getByText('下一步'));
    expect(store.state.plies).toBe(8);
  });

  it('开局时「上一步」禁用', async () => {
    const store = await finishedStore();
    store.enterReview();
    store.reviewTo(0);
    render(ReviewBar, { store });
    flushSync();

    expect(screen.getByText('0/8 步')).toBeTruthy();
    expect(screen.getByText('上一步').closest('button')!.disabled).toBe(true);
  });

  it('自动播放逐手前进，到终点自动停', async () => {
    const store = await finishedStore();
    store.enterReview();
    store.reviewTo(5);
    render(ReviewBar, { store });
    flushSync();

    await fireEvent.click(screen.getByText('自动播放'));
    await waitFor(() => expect(store.state.plies).toBe(6), { timeout: 2000 });
    // 到达终点后按钮回到「自动播放」，游标停在最后一手
    await waitFor(() => expect(screen.getByText('自动播放')).toBeTruthy(), { timeout: 3000 });
    expect(store.state.plies).toBe(8);
  });

  it('已经在终点时点播放，会先回到开局再往前走', async () => {
    const store = await finishedStore();
    store.enterReview();
    render(ReviewBar, { store });
    flushSync();
    expect(store.state.plies).toBe(8);

    await fireEvent.click(screen.getByText('自动播放'));
    expect(store.state.plies).toBe(0);
    await waitFor(() => expect(store.state.plies).toBeGreaterThan(0), { timeout: 2000 });
    await fireEvent.click(screen.getByText('暂停'));
  });

  it('退出复盘后控制条消失', async () => {
    const store = await finishedStore();
    store.enterReview();
    render(ReviewBar, { store });
    flushSync();

    await fireEvent.click(screen.getByText('退出复盘'));
    flushSync();
    expect(store.reviewing).toBe(false);
    expect(document.querySelector('.review-row')).toBeNull();
  });
});
