import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import App from './App.svelte';
import { COPY } from './copy';
import { loadGuideSeen, saveGuideSeen, saveGame } from './persist';

/**
 * App 是唯一把 Worker / Store / Audio 串起来的组件，这里用一个假 Worker 顶掉真实线程，
 * 既能验证装配关系，也不会拉起 worker 构建流程。
 */
class FakeWorker {
  static instances: FakeWorker[] = [];
  /** 下一次请求返回的着法；设成 0 可以模拟 AI 罢工。 */
  static nextReply = 0x5534;
  readonly posted: Array<{ id: number; fen: string; millis: number }> = [];
  terminated = false;
  private readonly _listeners = new Set<(e: MessageEvent) => void>();
  private readonly _reply: number;

  constructor(_url: URL, _opts?: { type?: string }) {
    this._reply = FakeWorker.nextReply;
    FakeWorker.instances.push(this);
  }

  addEventListener(kind: string, fn: (e: MessageEvent) => void): void {
    if (kind === 'message') this._listeners.add(fn);
  }
  removeEventListener(kind: string, fn: (e: MessageEvent) => void): void {
    if (kind === 'message') this._listeners.delete(fn);
  }
  postMessage(req: { id: number; fen: string; millis: number }): void {
    this.posted.push(req);
    queueMicrotask(() => {
      for (const fn of this._listeners)
        fn({ data: { id: req.id, mv: this._reply } } as MessageEvent);
    });
  }
  terminate(): void {
    this.terminated = true;
  }
}

const originalWorker = globalThis.Worker;

beforeEach(() => {
  // 每个用例从干净的存档开始，否则上一个用例存的半局会弹续局条
  localStorage.clear();
  FakeWorker.instances = [];
  FakeWorker.nextReply = 0x5534; // 黑方马 (4,3)->(5,5)：src 0x34 | dst 0x55 << 8
  (globalThis as Record<string, unknown>).Worker = FakeWorker;
});

afterEach(() => {
  (globalThis as Record<string, unknown>).Worker = originalWorker;
  vi.restoreAllMocks();
});

describe('App', () => {
  it('挂载后渲染棋盘、状态条与操作栏', async () => {
    render(App);
    await waitFor(() => expect(document.querySelectorAll('.cell')).toHaveLength(90));
    expect(screen.getByText('中国象棋')).toBeTruthy();
    expect(document.querySelector('#mobile_bar')).toBeTruthy();
    expect(document.querySelector('#selMoveList')).toBeTruthy();
  });

  it('点设置打开抽屉，点遮罩关闭', async () => {
    render(App);
    await waitFor(() => expect(document.querySelector('#mobile_bar')).toBeTruthy());

    await fireEvent.click(screen.getByRole('button', { name: /^设置$/ }));
    flushSync();
    expect(document.querySelector('#game_menu')!.classList.contains('open')).toBe(true);
    expect(document.body.classList.contains('sheet-open')).toBe(true);

    await fireEvent.click(document.querySelector('.sheet-backdrop') as HTMLElement);
    flushSync();
    expect(document.querySelector('#game_menu')!.classList.contains('open')).toBe(false);
    expect(document.body.classList.contains('sheet-open')).toBe(false);
  });

  it('人类走子后自动向 Worker 要一手并落到棋盘上', async () => {
    render(App);
    await waitFor(() => expect(document.querySelectorAll('.cell')).toHaveLength(90));

    const cell = (sq: number) => document.querySelector(`[aria-label="cell-${sq}"]`) as HTMLElement;
    await fireEvent.click(cell(0x93));
    await fireEvent.click(cell(0x83));

    await waitFor(() => expect(FakeWorker.instances[0]!.posted.length).toBeGreaterThan(0));
    // Worker 返回黑方着法后步数应该变成 2
    await waitFor(() => expect(screen.getByText('第 2 步')).toBeTruthy(), { timeout: 3000 });
  });

  it('AI 连续返回非法着法时停止重试，不会死循环', async () => {
    FakeWorker.nextReply = 0;
    render(App);
    await waitFor(() => expect(document.querySelectorAll('.cell')).toHaveLength(90));

    const cell = (sq: number) => document.querySelector(`[aria-label="cell-${sq}"]`) as HTMLElement;
    await fireEvent.click(cell(0x93));
    await fireEvent.click(cell(0x83));

    await waitFor(() => expect(FakeWorker.instances[0]!.posted.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 300));
    // 最多重试 3 次就刹车，步数停在人类的 1 步
    expect(FakeWorker.instances[0]!.posted.length).toBeLessThanOrEqual(3);
    expect(screen.getByText('第 1 步')).toBeTruthy();
  });

  it('卸载时终止 Worker，避免线程泄漏', async () => {
    const { unmount } = render(App);
    await waitFor(() => expect(FakeWorker.instances).toHaveLength(1));
    unmount();
    expect(FakeWorker.instances[0]!.terminated).toBe(true);
  });

  it('首次进入展示新手引导，走完第一步后收起到「知道了」', async () => {
    render(App);
    await waitFor(() => expect(document.querySelectorAll('.cell')).toHaveLength(90));
    expect(screen.getByText(COPY.guide.step1)).toBeTruthy();

    const cell = (sq: number) => document.querySelector(`[aria-label="cell-${sq}"]`) as HTMLElement;
    await fireEvent.click(cell(0x93));
    await waitFor(() => expect(screen.getByText(COPY.guide.step2)).toBeTruthy());

    await fireEvent.click(cell(0x83));
    await waitFor(() => expect(screen.getByText(COPY.guide.step3)).toBeTruthy());

    await fireEvent.click(screen.getByText(COPY.guide.next));
    expect(screen.queryByText(COPY.guide.step3)).toBeNull();
    // 看过就落标记，下次进来不再打扰
    expect(loadGuideSeen()).toBe(true);
  });

  it('看过引导后不再出现', async () => {
    saveGuideSeen();
    render(App);
    await waitFor(() => expect(document.querySelectorAll('.cell')).toHaveLength(90));
    expect(screen.queryByText(COPY.guide.step1)).toBeNull();
  });

  it('有未完成对局时不插播引导', async () => {
    saveGame({
      startFen: 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1',
      history: [0x8393, 0x5534],
      mode: 0,
      handicap: 0,
      level: 0,
      updatedAt: Date.now(),
    });
    render(App);
    await waitFor(() => expect(document.querySelectorAll('.cell')).toHaveLength(90));
    expect(screen.getByText('有一局没下完')).toBeTruthy();
    expect(screen.queryByText(COPY.guide.step1)).toBeNull();
  });
});
