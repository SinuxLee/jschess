import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import StatusBar from './StatusBar.svelte';
import { makeStore } from '../test-utils/store';
import { makeCoord, makeMove } from '@jschess/engine';
import { COPY, fmt } from '../copy';

describe('StatusBar', () => {
  it('显示轮到谁与步数', () => {
    const { store } = makeStore();
    render(StatusBar, { store });
    expect(screen.getByText('红方走')).toBeTruthy();
    expect(screen.getByText('第 0 步')).toBeTruthy();
  });

  it('AI 思考中给出预计耗时（按难度换算成秒）', async () => {
    // 模式 1：电脑先走；发起请求但不等它回来，保持在 THINKING
    const { store } = makeStore({ mode: 1, level: 2 });
    render(StatusBar, { store });
    const pending = store.triggerAIResponse();
    flushSync();
    // 专业档 1600ms → 约 2 秒
    expect(screen.getByText(fmt(COPY.status.thinkingEta, { sec: 2 }))).toBeTruthy();
    await pending;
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
