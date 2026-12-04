import { describe, it, expect } from 'vitest';
import { GameStore } from './game-store';
import { GamePhase } from './state';
import { AIWorkerClient } from './ai-client/worker-client';
import type { AITransport } from './ai-client/transport';
import type { AIRequest, AIResponse } from './ai-client/protocol';
import { Position, fromFen, generateMoves, isChecked, makeCoord, makeMove } from '@jschess/engine';

class AlwaysMv implements AITransport {
  private _handler: ((r: AIResponse) => void) | null = null;
  constructor(private readonly _mv: number) {}
  send(req: AIRequest): void {
    queueMicrotask(() => this._handler?.({ id: req.id, mv: this._mv }));
  }
  onMessage(h: (r: AIResponse) => void): () => void {
    this._handler = h;
    return () => {
      this._handler = null;
    };
  }
  close(): void {
    this._handler = null;
  }
}

function buildStore(): { store: GameStore; transport: AlwaysMv } {
  const transport = new AlwaysMv(0);
  const client = new AIWorkerClient(transport);
  const store = new GameStore({ ai: client });
  return { store, transport };
}

describe('GameStore', () => {
  it('将死后 isOver 为 true，且不再要求 AI 走子', async () => {
    // 车在 i9，走 i9→g9 将死黑将（唯一杀着）
    const transport = new AlwaysMv(0);
    const store = new GameStore({
      ai: new AIWorkerClient(transport),
      initialFen: '3k1R3/9/9/9/9/9/9/9/9/3K5 w - - 0 1',
      mode: 0,
    });
    const types: string[] = [];
    store.subscribe((e) => types.push(e.type));

    const ok = await store.applyHumanMove(13880);
    expect(ok).toBe(true);
    expect(types).toContain('gameOver');
    expect(store.outcome).toEqual({ kind: 'checkmate', winner: 0 });
    expect(store.isOver).toBe(true);
    expect(store.shouldAIMove()).toBe(false);

    // 终局后既不能再落子，也不会被 AI 接管
    expect(store.shouldAIMove()).toBe(false);
    await store.triggerAIResponse();
    expect(store.state.phase).toBe(GamePhase.IDLE);
  });

  it('悔棋后对局重新可继续', async () => {
    const store = new GameStore({
      ai: new AIWorkerClient(new AlwaysMv(0)),
      initialFen: '3k1R3/9/9/9/9/9/9/9/9/3K5 w - - 0 1',
      mode: 0,
    });
    await store.applyHumanMove(13880);
    expect(store.isOver).toBe(true);
    store.retract();
    expect(store.isOver).toBe(false);
    expect(store.state.plies).toBe(0);
  });

  it('starts in IDLE on the initial FEN', () => {
    const { store } = buildStore();
    expect(store.state.phase).toBe(GamePhase.IDLE);
    expect(store.state.plies).toBe(0);
    expect(store.state.fen.startsWith('rnbakabnr')).toBe(true);
  });

  it('applyHumanMove on a legal move transitions IDLE → ANIMATING → IDLE and emits moveApplied', async () => {
    const { store } = buildStore();
    const types: string[] = [];
    store.subscribe((e) => types.push(e.type));

    const src = makeCoord(3, 9);
    const dst = makeCoord(3, 8);
    const ok = await store.applyHumanMove(makeMove(src, dst));
    expect(ok).toBe(true);
    expect(types).toContain('moveApplied');
    expect(store.state.phase).toBe(GamePhase.IDLE);
    expect(store.state.plies).toBe(1);
  });

  it('applyHumanMove rejects an illegal move and emits illegalAttempt', async () => {
    const { store } = buildStore();
    const types: string[] = [];
    store.subscribe((e) => types.push(e.type));

    const src = makeCoord(3, 9);
    const dst = makeCoord(3, 5);
    const ok = await store.applyHumanMove(makeMove(src, dst));
    expect(ok).toBe(false);
    expect(types).toContain('illegalAttempt');
  });

  it('retract undoes the last ply and reverts phase to IDLE', async () => {
    const { store } = buildStore();
    await store.applyHumanMove(makeMove(makeCoord(3, 9), makeCoord(3, 8)));
    expect(store.state.plies).toBe(1);
    store.retract();
    expect(store.state.plies).toBe(0);
    expect(store.state.phase).toBe(GamePhase.IDLE);
  });

  it('requestAiMove transitions IDLE → THINKING → ANIMATING → IDLE', async () => {
    const mv = 147 | (131 << 8);
    const transport = new AlwaysMv(mv);
    const client = new AIWorkerClient(transport);
    const store = new GameStore({ ai: client });

    const states: string[] = [];
    store.subscribe((e) => {
      if (e.type === 'stateChanged') states.push(e.state);
    });

    await store.requestAiMove(500);
    expect(states).toContain('thinking');
    expect(states).toContain('animating');
    expect(store.state.phase).toBe(GamePhase.IDLE);
    expect(store.state.plies).toBe(1);
  });

  it('sideToMove flips after a move', async () => {
    const { store } = buildStore();
    expect(store.state.sideToMove).toBe('RED');
    await store.applyHumanMove(makeMove(makeCoord(3, 9), makeCoord(3, 8)));
    expect(store.state.sideToMove).toBe('BLACK');
  });

  it('requestAiMove: transport error rolls back to IDLE and rethrows', async () => {
    class ErrorTransport implements AITransport {
      private _handler: ((r: AIResponse) => void) | null = null;
      send(req: AIRequest): void {
        queueMicrotask(() => this._handler?.({ id: req.id, error: 'worker crashed' }));
      }
      onMessage(h: (r: AIResponse) => void): () => void {
        this._handler = h;
        return () => {
          this._handler = null;
        };
      }
      close(): void {
        this._handler = null;
      }
    }
    const store = new GameStore({ ai: new AIWorkerClient(new ErrorTransport()) });
    await expect(store.requestAiMove(100)).rejects.toMatchObject({ kind: 'WorkerCrashed' });
    expect(store.state.phase).toBe(GamePhase.IDLE);
  });

  it('requestAiMove: AI returns mv=0 resolves, emits illegalAttempt, phase returns to IDLE', async () => {
    const store = new GameStore({ ai: new AIWorkerClient(new AlwaysMv(0)) });
    const types: string[] = [];
    store.subscribe((e) => types.push(e.type));
    await store.requestAiMove(100);
    expect(types).toContain('illegalAttempt');
    expect(store.state.phase).toBe(GamePhase.IDLE);
  });

  it('困毙：无子可走判负并广播 gameOver', async () => {
    const store = new GameStore({
      ai: new AIWorkerClient(new AlwaysMv(0)),
      initialFen: '4k4/3R5/5R3/9/9/9/9/9/9/1K7 w - - 0 1',
      mode: 2,
    });
    const events: string[] = [];
    store.subscribe((e) => events.push(e.type));

    const ok = await store.applyHumanMove(makeMove(makeCoord(8, 5), makeCoord(8, 4)));
    expect(ok).toBe(true);
    expect(events).toContain('gameOver');
    expect(store.outcome).toEqual({ kind: 'stalemate', winner: 0 });
    expect(store.shouldAIMove()).toBe(false);
  });

  it('长将：循环将军方判负', async () => {
    const store = new GameStore({
      ai: new AIWorkerClient(new AlwaysMv(0)),
      initialFen: '4k4/9/9/9/9/3R5/9/9/9/1K7 w - - 0 1',
      mode: 2,
    });
    const d8 = makeCoord(6, 8);
    const e8 = makeCoord(7, 8);
    const e1 = makeCoord(7, 3);
    const d1 = makeCoord(6, 3);
    const moves = [
      [d8, e8],
      [e1, d1],
      [e8, d8],
      [d1, e1],
      [d8, e8],
      [e1, d1],
      [e8, d8],
      [d1, e1],
    ];
    for (const [from, to] of moves) {
      expect(await store.applyHumanMove(makeMove(from!, to!))).toBe(true);
    }
    expect(store.outcome).toEqual({ kind: 'perpetual-check', winner: 1 });
    expect(store.isOver).toBe(true);
  });

  it('重复和棋：gameOver 携带和棋结果，且之后不能再走', async () => {
    const store = new GameStore({
      ai: new AIWorkerClient(new AlwaysMv(0)),
      initialFen: '4k4/9/9/9/9/R8/9/9/9/1K7 w - - 0 1',
      mode: 2,
    });
    const a8 = makeCoord(3, 8);
    const a9 = makeCoord(3, 9);
    const e1 = makeCoord(7, 3);
    const d1 = makeCoord(6, 3);
    const moves = [
      [a8, a9],
      [e1, d1],
      [a9, a8],
      [d1, e1],
      [a8, a9],
      [e1, d1],
      [a9, a8],
      [d1, e1],
    ];
    for (const [from, to] of moves) {
      expect(await store.applyHumanMove(makeMove(from!, to!))).toBe(true);
    }
    expect(store.outcome).toEqual({ kind: 'repetition' });
    expect(await store.applyHumanMove(makeMove(a8, a9))).toBe(false);
  });

  it('jumpToPly 回退与重放', async () => {
    const { store } = buildStore();
    const startFen = store.state.fen;
    await store.applyHumanMove(makeMove(makeCoord(3, 9), makeCoord(3, 8)));
    const after1 = store.state.fen;
    expect(after1).not.toBe(startFen);

    store.jumpToPly(0);
    expect(store.state.plies).toBe(0);
    expect(store.state.fen).toBe(startFen);

    store.jumpToPly(5); // 超出范围夹到当前步数（0）
    expect(store.state.plies).toBe(0);

    store.jumpToPly(0);
    await store.applyHumanMove(makeMove(makeCoord(3, 9), makeCoord(3, 8)));
    store.jumpToPly(1); // 前进到已有历史
    expect(store.state.fen).toBe(after1);
    expect(store.state.plies).toBe(1);
  });

  it('jumpToPly 相同步数是空操作', async () => {
    const { store } = buildStore();
    await store.applyHumanMove(makeMove(makeCoord(3, 9), makeCoord(3, 8)));
    const events: string[] = [];
    store.subscribe((e) => events.push(e.type));
    store.jumpToPly(1);
    expect(events).toHaveLength(0);
  });

  it('运行中不会因为悔棋空转出错', () => {
    const { store } = buildStore();
    expect(() => store.retract()).not.toThrow();
    expect(store.state.plies).toBe(0);
  });

  it('模式决定 AI 执哪一方并影响思考时长', () => {
    const { store } = buildStore();
    expect(store.shouldAIMove()).toBe(false); // 模式 0：AI 执黑，红先

    store.setMode(1);
    expect(store.shouldAIMove()).toBe(true); // AI 执红
    expect(store.state.computer).toBe(0);

    store.setMode(2);
    expect(store.shouldAIMove()).toBe(false); // 不用电脑
    expect(store.state.computer).toBe(-1);

    store.setMode(3);
    expect(store.shouldAIMove()).toBe(true); // 双机
    expect(store.state.computer).toBe(2);

    store.setLevel(0);
    expect(store.aiMillis).toBe(60);
    store.setLevel(2);
    expect(store.aiMillis).toBe(1600);
  });

  it('让子会更换开局局面，悔棋不改变已生效的设置', async () => {
    const { store } = buildStore();
    const fullFen = store.state.fen;
    store.setHandicap(3);
    store.restart();
    expect(store.state.plies).toBe(0);
    expect(store.state.handicap).toBe(3);
    // 让九子：红方少两车一马一炮，底线只剩 RN2K2NR
    expect(store.state.fen).not.toBe(fullFen);
    expect(store.state.fen).toContain('RN2K2NR');
  });

  it('select 只发事件不改局面', () => {
    const { store } = buildStore();
    const events: Array<{ type: string }> = [];
    store.subscribe((e) => events.push(e));
    const fen = store.state.fen;
    store.select(makeCoord(3, 9));
    expect(events.map((e) => e.type)).toEqual(['select']);
    expect(store.state.fen).toBe(fen);
  });

  it('triggerAIResponse 在轮到人类时是空操作', async () => {
    const { store } = buildStore();
    await store.triggerAIResponse();
    expect(store.state.phase).toBe(GamePhase.IDLE);
    expect(store.state.plies).toBe(0);
  });

  it('记录中文记谱，悔棋同步回退', async () => {
    const { store } = buildStore();
    store.setMode(2);
    await store.applyHumanMove(makeMove(makeCoord(3, 9), makeCoord(3, 8)));
    expect(store.state.notations).toEqual(['兵九进一']);

    store.retract();
    expect(store.state.notations).toEqual([]);
  });

  it('被将军时快照里的 inCheck 为真，解将后为假', async () => {
    const store = new GameStore({
      ai: new AIWorkerClient(new AlwaysMv(0)),
      initialFen: '4k4/9/9/9/9/9/R8/9/9/3K5 w - - 0 1',
      mode: 2,
    });
    expect(store.state.inCheck).toBe(false);

    // 车平到 7 路，沿该线将军（将也在 7 路）
    await store.applyHumanMove(makeMove(makeCoord(3, 9), makeCoord(7, 9)));
    expect(store.state.inCheck).toBe(true);
    expect(store.state.notations).toEqual(['车九平五']);

    store.retract();
    expect(store.state.inCheck).toBe(false);
  });

  it('悔棋事件带撤退步数与是否解除终局', async () => {
    const store = new GameStore({
      ai: new AIWorkerClient(new AlwaysMv(0)),
      initialFen: '3k1R3/9/9/9/9/9/9/9/9/3K5 w - - 0 1',
      mode: 2,
    });
    await store.applyHumanMove(13880);
    expect(store.isOver).toBe(true);

    const events: Array<{ type: string; undone?: number; reopened?: boolean }> = [];
    store.subscribe((e) => events.push(e as { type: string }));
    store.retract();

    expect(events[0]).toMatchObject({ type: 'retract', undone: 1, reopened: true });
    expect(store.isOver).toBe(false);
  });

  it('悔棋连退两步时会报告退了两步', async () => {
    // 模式 0：人类执红、AI 执黑。人类走一步、AI 应一手后，悔棋要退回人类上一步之前
    const transport = new AlwaysMv(makeMove(makeCoord(4, 3), makeCoord(5, 5)));
    const store = new GameStore({
      ai: new AIWorkerClient(transport),
      mode: 0,
    });
    await store.applyHumanMove(makeMove(makeCoord(3, 9), makeCoord(3, 8)));
    expect(await store.triggerAIResponse()).toBe(true);
    expect(store.state.plies).toBe(2);

    const events: Array<{ undone?: number }> = [];
    store.subscribe((e) => events.push(e as { undone?: number }));
    store.retract();
    expect(events[0]).toMatchObject({ type: 'retract', undone: 2, reopened: false });
    expect(store.state.plies).toBe(0);
  });

  it('replay 重建局面与记谱', () => {
    const { store } = buildStore();
    store.setMode(2);
    const applied = store.replay([
      makeMove(makeCoord(3, 9), makeCoord(3, 8)),
      makeMove(makeCoord(4, 3), makeCoord(5, 5)),
    ]);
    expect(applied).toBe(2);
    expect(store.state.plies).toBe(2);
    expect(store.state.notations).toEqual(['兵九进一', '马2进3']);
  });

  it('replay 遇到非法着法就停下，不把局面搞坏', () => {
    const { store } = buildStore();
    store.setMode(2);
    const applied = store.replay([
      makeMove(makeCoord(3, 9), makeCoord(3, 8)),
      makeMove(makeCoord(5, 5), makeCoord(5, 4)), // 该走黑的，这手是红的棋子
    ]);
    expect(applied).toBe(1);
    expect(store.state.plies).toBe(1);
  });

  it('replay 之后快照里的 startFen 指向本局起点', () => {
    const { store } = buildStore();
    expect(store.state.startFen).toContain('rnbakabnr');
    store.restart();
    expect(store.state.history).toEqual([]);
  });
});

/**
 * 8 手循环：红车 8 路来回、黑将 4/5 路来回，第 8 手触发三次重复和棋。
 * 用和棋而不是一步杀，是为了让复盘有足够长的着法记录可翻。
 */
const DRAW_FEN = '3k5/9/9/9/9/9/9/9/9/5K2R w - - 0 1';
const SHUTTLE = [
  makeMove(makeCoord(11, 12), makeCoord(11, 11)),
  makeMove(makeCoord(6, 3), makeCoord(7, 3)),
  makeMove(makeCoord(11, 11), makeCoord(11, 12)),
  makeMove(makeCoord(7, 3), makeCoord(6, 3)),
];

async function finishedDraw(): Promise<GameStore> {
  const store = new GameStore({
    ai: new AIWorkerClient(new AlwaysMv(0)),
    initialFen: DRAW_FEN,
    mode: 2,
  });
  for (let round = 0; round < 2; round++) {
    for (const mv of SHUTTLE) await store.applyHumanMove(mv);
  }
  return store;
}

describe('GameStore 复盘', () => {
  it('终局前的对局不能进复盘', async () => {
    const { store } = buildStore();
    expect(store.enterReview()).toBe(false);
    expect(store.reviewing).toBe(false);
  });

  it('终局后进入复盘，停在终局局面', async () => {
    const store = await finishedDraw();
    expect(store.isOver).toBe(true);
    expect(store.state.notations).toHaveLength(8);
    const endFen = store.state.fen;

    const events: GameEvent[] = [];
    store.subscribe((e) => events.push(e));

    expect(store.enterReview()).toBe(true);
    expect(store.reviewing).toBe(true);
    expect(store.state.plies).toBe(8);
    expect(store.state.fen).toBe(endFen);
    expect(events[0]).toMatchObject({ type: 'review', ply: 8, reviewing: true, fen: endFen });
  });

  it('游标可以来回走，且不截断着法记录', async () => {
    const store = await finishedDraw();
    const endFen = store.state.fen;
    store.enterReview();

    // 第 2 手（黑将挪位）之后是一个既不同于开局、也不同于终局的局面
    store.reviewTo(2);
    expect(store.state.plies).toBe(2);
    const midFen = store.state.fen;
    expect(midFen).not.toBe(endFen);

    store.reviewTo(0);
    expect(store.state.fen).toBe(DRAW_FEN);

    // 关键：回到中途再往前走，后面的棋还在（旧实现 jumpToPly 会把它们砍掉）
    store.reviewTo(2);
    expect(store.state.fen).toBe(midFen);
    expect(store.state.history).toHaveLength(8);
    expect(store.state.notations).toHaveLength(8);

    store.reviewTo(99);
    expect(store.state.plies).toBe(8);
    expect(store.state.fen).toBe(endFen);

    store.reviewTo(-5);
    expect(store.state.plies).toBe(0);
  });

  it('reviewStep 前后移动并夹在边界上', async () => {
    const store = await finishedDraw();
    store.enterReview();
    store.reviewStep(-1);
    expect(store.state.plies).toBe(7);
    store.reviewStep(5);
    expect(store.state.plies).toBe(8);
    store.reviewStep(1);
    expect(store.state.plies).toBe(8);
  });

  it('复盘时不接受落子、不征询 AI、不能悔棋', async () => {
    const store = await finishedDraw();
    const fenBefore = store.state.fen;
    store.enterReview();
    store.reviewTo(2);
    const midFen = store.state.fen;

    expect(store.shouldAIMove()).toBe(false);
    expect(await store.applyHumanMove(SHUTTLE[0]!)).toBe(false);
    expect(await store.triggerAIResponse()).toBe(false);

    store.retract();
    expect(store.state.plies).toBe(2);
    expect(store.state.fen).toBe(midFen);
    expect(store.state.history).toHaveLength(8);
    expect(fenBefore).not.toBe(midFen);
  });

  it('退出复盘回到终局局面', async () => {
    const store = await finishedDraw();
    const endFen = store.state.fen;
    store.enterReview();
    store.reviewTo(0);
    store.exitReview();
    expect(store.reviewing).toBe(false);
    expect(store.state.plies).toBe(8);
    expect(store.state.fen).toBe(endFen);
    // 退出后对局仍是终局，不会因为「回到终局」又能接着下
    expect(store.isOver).toBe(true);
  });

  it('复盘时点棋谱是翻页而不是砍后面的棋', async () => {
    const store = await finishedDraw();
    const endFen = store.state.fen;
    store.enterReview();
    store.jumpToPly(3);
    expect(store.state.plies).toBe(3);
    expect(store.state.history).toHaveLength(8);
    store.jumpToPly(8);
    expect(store.state.fen).toBe(endFen);
  });

  it('重新开始会清掉复盘态', async () => {
    const store = await finishedDraw();
    store.enterReview();
    store.restart();
    expect(store.reviewing).toBe(false);
    expect(store.isOver).toBe(false);
    expect(store.state.plies).toBe(0);
  });
});

describe('人类回合预热（ponder）', () => {
  it('AI 走完之后会发一个 purpose=ponder 的请求，且不影响状态', async () => {
    const sent: AIRequest[] = [];
    const handler: { fn: ((r: AIResponse) => void) | null } = { fn: null };
    const transport: AITransport = {
      send(req) {
        sent.push(req);
        // 回一个**合法**着法，否则 store 会当作非法着法回退
        const p = new Position();
        fromFen(p, req.fen, isChecked);
        const mv = generateMoves(p).find((m) => p.makeMove(m, isChecked)) ?? 0;
        queueMicrotask(() => handler.fn?.({ id: req.id, mv }));
      },
      onMessage(h) {
        handler.fn = h;
        return () => {
          handler.fn = null;
        };
      },
      close() {
        handler.fn = null;
      },
    };
    const store = new GameStore({ ai: new AIWorkerClient(transport), mode: 1 });
    // 预热只在「预算够」时开：入门档 60ms × 0.3 = 18ms，太小，跳过；这里用专业档
    store.setLevel(2);

    // 模式 1：电脑先走。触发一次 AI 落子，然后轮到人类 → 应该预热
    await store.triggerAIResponse();
    const pliesAfterAi = store.state.plies;
    await Promise.resolve();

    const ponders = sent.filter((r) => r.purpose === 'ponder');
    expect(ponders).toHaveLength(1);
    expect(ponders[0]!.plies).toBe(pliesAfterAi);
    // 预热不该推进棋局
    expect(store.state.plies).toBe(pliesAfterAi);
    expect(store.state.phase).toBe(GamePhase.IDLE);
  });
});
