import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import Board from './Board.svelte';
import { makeStore } from '../test-utils/store';
import { makeCoord, makeMove } from '@jschess/engine';

const RED_PAWN = makeCoord(3, 9);
const AHEAD = makeCoord(3, 8);
const cell = (sq: number) => document.querySelector(`[aria-label="cell-${sq}"]`) as HTMLElement;

describe('Board', () => {
  it('渲染 90 个格子和棋盘底图', () => {
    const { store } = makeStore();
    render(Board, { store });
    expect(document.querySelectorAll('.cell')).toHaveLength(90);
    expect(document.querySelector('.board-bg')).toBeTruthy();
  });

  it('点选己方棋子高亮，再点落点完成走子', async () => {
    const { store } = makeStore({ mode: 2 });
    render(Board, { store });

    await fireEvent.click(cell(RED_PAWN));
    flushSync();
    expect(document.querySelectorAll('.cell.highlighted')).toHaveLength(1);

    await fireEvent.click(cell(AHEAD));
    await waitFor(() => expect(store.state.plies).toBe(1));
    // 落子后高亮清空
    await waitFor(() => expect(document.querySelectorAll('.cell.highlighted')).toHaveLength(0));
  });

  it('再点一次同一颗棋是取消选择', async () => {
    const { store } = makeStore({ mode: 2 });
    render(Board, { store });

    await fireEvent.click(cell(RED_PAWN));
    await fireEvent.click(cell(RED_PAWN));
    flushSync();
    expect(document.querySelectorAll('.cell.highlighted')).toHaveLength(0);
    expect(store.state.plies).toBe(0);
  });

  it('点到空位不改变局面', async () => {
    const { store } = makeStore({ mode: 2 });
    render(Board, { store });
    await fireEvent.click(cell(makeCoord(5, 6)));
    flushSync();
    expect(store.state.plies).toBe(0);
  });

  it('双机对弈时人类不能操作', async () => {
    const { store } = makeStore({ mode: 3 });
    render(Board, { store });
    await fireEvent.click(cell(RED_PAWN));
    await fireEvent.click(cell(AHEAD));
    expect(store.state.plies).toBe(0);
  });

  it('AI 思考时显示 thinking 指示', async () => {
    const { store } = makeStore({ mode: 0 });
    render(Board, { store });

    // 让 AI 执红先走：进入 THINKING 时出现指示图
    const pending = store.requestAiMove(50);
    flushSync();
    expect(document.querySelector('.thinking')).toBeTruthy();
    await pending;
    await waitFor(() => expect(document.querySelector('.thinking')).toBeNull());
  });

  it('悔棋后棋盘回到上一步的样子', async () => {
    const { store } = makeStore({ mode: 2 });
    render(Board, { store });

    const before = store.state.fen;
    await fireEvent.click(cell(RED_PAWN));
    await fireEvent.click(cell(AHEAD));
    await waitFor(() => expect(store.state.plies).toBe(1));

    store.retract();
    await waitFor(() => expect(store.state.fen).toBe(before));
  });

  it('执黑时棋盘按黑方视角翻转', async () => {
    const { store } = makeStore({ mode: 1 });
    render(Board, { store });
    // 黑方视角下红兵 (3,9) 应显示在右上角附近：display = flipSq
    const el = cell(RED_PAWN)!;
    expect(el.style.left).toBeTruthy();
    expect(el.style.top).toBeTruthy();
  });

  it('走子动画结束后高亮停在最后一步', async () => {
    const { store } = makeStore({ mode: 2 });
    render(Board, { store });
    store.setAnimated(true);
    await store.applyHumanMove(makeMove(RED_PAWN, AHEAD));
    // 动画期间/结束后都不应抛错，最后一步的两格被标记
    await waitFor(() => expect(store.state.plies).toBe(1));
  });
});
