import { describe, it, expect, beforeAll, beforeEach } from 'vitest';

/**
 * ai.worker.ts 是 Worker 入口：导入时注册 message 监听，收到请求后调搜索引擎。
 * 用一个假的 self 把监听抓出来，直接喂消息，验证协议与异常兜底。
 * 模块只会执行一次，所以监听器在 beforeAll 里装好后复用。
 */
type Listener = (ev: MessageEvent) => void;

let handler: Listener | null = null;
let posted: Array<{ id: number; mv?: number; error?: string }> = [];

beforeAll(async () => {
  (globalThis as Record<string, unknown>).self = {
    addEventListener: (kind: string, fn: Listener) => {
      if (kind === 'message') handler = fn;
    },
    postMessage: (msg: { id: number; mv?: number; error?: string }) => {
      posted.push(msg);
    },
  };
  await import('./ai.worker');
});

beforeEach(() => {
  posted = [];
});

async function send(id: number, fen: string, millis = 10, plies = 0): Promise<void> {
  expect(handler).not.toBeNull();
  // handler 现在可能是 async（开局库是异步加载的），要等它跑完再断言
  await handler!({ data: { id, fen, millis, plies } } as MessageEvent);
}

describe('ai.worker', () => {
  it('收到合法局面返回着一个着法', async () => {
    await send(7, 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1');
    expect(posted).toHaveLength(1);
    expect(posted[0]!.id).toBe(7);
    expect(posted[0]!.mv).toBeGreaterThan(0);
  });

  it('局面非法时返回 error 而不是抛出', async () => {
    await send(9, 'not-a-fen');
    expect(posted[0]!.id).toBe(9);
    expect(typeof posted[0]!.error).toBe('string');
  });

  it('同一 Worker 可连续处理多次请求', async () => {
    await send(1, 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1');
    await send(2, '4k4/9/9/9/9/9/9/9/9/4K4 w - - 0 1');
    expect(posted.map((r) => r.id)).toEqual([1, 2]);
  });
});
