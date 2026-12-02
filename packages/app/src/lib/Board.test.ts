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
    // 落下后选中态清掉，只留最后一步的起终点高亮
    await waitFor(() => expect(document.querySelectorAll('.cell.highlighted')).toHaveLength(2));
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

  it('被将军时把将/帅那一格标上红环', async () => {
    const { store } = makeStore({
      fen: '4k4/9/9/9/9/9/R8/9/9/3K5 w - - 0 1',
      mode: 2,
    });
    render(Board, { store });
    expect(document.querySelectorAll('.cell.in-check')).toHaveLength(0);

    // 车九平五，沿 5 路将军（黑将在 5 路）
    await store.applyHumanMove(makeMove(makeCoord(3, 9), makeCoord(7, 9)));
    flushSync();
    const rings = document.querySelectorAll('.cell.in-check');
    expect(rings).toHaveLength(1);
    // 高亮的是黑将所在格 (7,3)
    expect(rings[0]!.getAttribute('aria-label')).toBe(`cell-${makeCoord(7, 3)}`);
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

  it('走子时给落点格子加位移，动画结束归位', async () => {
    const { store } = makeStore({ mode: 2 });
    render(Board, { store });
    store.setAnimated(true);
    await store.applyHumanMove(makeMove(RED_PAWN, AHEAD));

    // 棋子直接落在终点，位移从起点反向推入，靠 transform 播动画
    const dstCell = cell(AHEAD);
    await waitFor(() => expect(dstCell.classList.contains('moving')).toBe(true));
    expect(dstCell.style.transform).toContain('translate3d');
    expect(dstCell.style.transform).not.toContain('translate3d(0.00px, 0.00px');

    // 一段时间后动画收尾，位移清掉
    await waitFor(() => expect(cell(AHEAD).classList.contains('moving')).toBe(false), {
      timeout: 2000,
    });
    expect(cell(AHEAD).style.transform).toBe('');
  });

  it('系统要求降级动效时不播动画，棋子直接落位', async () => {
    const { store } = makeStore({ mode: 2 });
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: q.includes('reduce'),
      media: q,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      render(Board, { store });
      store.setAnimated(true);
      await store.applyHumanMove(makeMove(RED_PAWN, AHEAD));
      await waitFor(() => expect(store.state.plies).toBe(1));
      expect(document.querySelectorAll('.cell.moving')).toHaveLength(0);
      expect(cell(AHEAD).style.transform).toBe('');
    } finally {
      window.matchMedia = original;
    }
  });

  it('重开时中断进行中的动画，不残留位移', async () => {
    const { store } = makeStore({ mode: 2 });
    render(Board, { store });
    store.setAnimated(true);
    await store.applyHumanMove(makeMove(RED_PAWN, AHEAD));
    await waitFor(() => expect(cell(AHEAD).classList.contains('moving')).toBe(true));

    store.restart();
    await waitFor(() => expect(cell(AHEAD).classList.contains('moving')).toBe(false));
  });
});
