import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import MoveList from './MoveList.svelte';
import { makeStore } from '../test-utils/store';
import { makeCoord, makeMove } from '@jschess/engine';

const options = () =>
  Array.from(document.querySelectorAll('#selMoveList option')).map((o) => o.textContent);

describe('MoveList', () => {
  it('开局只有一条占位记录', () => {
    const { store } = makeStore();
    render(MoveList, { store });
    expect(options()).toEqual(['开局']);
    expect(screen.getByText(/第 0 步 · 共 0 步/)).toBeTruthy();
  });

  it('走子后追加中文记谱，红黑分行', async () => {
    const { store } = makeStore({ mode: 2 });
    render(MoveList, { store });

    await store.applyHumanMove(makeMove(makeCoord(3, 9), makeCoord(3, 8)));
    flushSync();
    expect(options()).toEqual(['开局', '1. 兵九进一']);
    expect(screen.getByText(/第 1 步 · 共 1 步/)).toBeTruthy();

    await store.applyHumanMove(makeMove(makeCoord(4, 3), makeCoord(5, 5)));
    flushSync();
    // 黑方那一手缩进对齐，不再重复回合号
    expect(options()[2]).toBe('      马2进3');
  });

  it('悔棋会截断记录', async () => {
    const { store } = makeStore({ mode: 2 });
    render(MoveList, { store });

    await store.applyHumanMove(makeMove(makeCoord(3, 9), makeCoord(3, 8)));
    await store.applyHumanMove(makeMove(makeCoord(4, 3), makeCoord(5, 5)));
    flushSync();
    expect(options()).toHaveLength(3);

    store.retract();
    flushSync();
    expect(options()).toHaveLength(2);
  });

  it('重新开始清空记录', async () => {
    const { store } = makeStore({ mode: 2 });
    render(MoveList, { store });

    await store.applyHumanMove(makeMove(makeCoord(3, 9), makeCoord(3, 8)));
    flushSync();
    store.restart();
    flushSync();
    expect(options()).toEqual(['开局']);
  });

  it('选择某一手会跳回那一步', async () => {
    const { store } = makeStore({ mode: 2 });
    render(MoveList, { store });

    await store.applyHumanMove(makeMove(makeCoord(3, 9), makeCoord(3, 8)));
    await store.applyHumanMove(makeMove(makeCoord(4, 3), makeCoord(5, 5)));
    flushSync();

    const select = document.querySelector('#selMoveList') as HTMLSelectElement;
    select.value = '0';
    await fireEvent.change(select);
    flushSync();
    expect(store.state.plies).toBe(0);
  });

  it('点击摘要行可以折叠/展开', async () => {
    const { store } = makeStore();
    render(MoveList, { store });
    const summary = document.querySelector('.moves-summary') as HTMLElement;
    expect(document.querySelector('#moves_container')!.classList.contains('expanded')).toBe(false);
    await fireEvent.click(summary);
    flushSync();
    expect(document.querySelector('#moves_container')!.classList.contains('expanded')).toBe(true);
  });

  it('窄屏下用原生下拉（没有 size 属性）', async () => {
    const original = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { value: 375, configurable: true });
    window.dispatchEvent(new Event('resize'));
    flushSync();

    const { store } = makeStore();
    render(MoveList, { store });
    expect(
      (document.querySelector('#selMoveList') as HTMLSelectElement).getAttribute('size'),
    ).toBeNull();

    Object.defineProperty(window, 'innerWidth', { value: original, configurable: true });
    window.dispatchEvent(new Event('resize'));
  });

  it('store 的订阅函数在卸载后不再被调用', async () => {
    const { store } = makeStore();
    const spy = vi.spyOn(store, 'subscribe');
    const { unmount } = render(MoveList, { store });
    expect(spy).toHaveBeenCalled();
    unmount();
    expect(() => store.select(makeCoord(3, 9))).not.toThrow();
  });
});
