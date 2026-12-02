import type { AITransport, AIRequest, AIResponse } from '@jschess/game';
import { GameStore, AIWorkerClient } from '@jschess/game';

/**
 * 测试工具：可编程的 AI 传输层 + 现成的 GameStore 工厂。
 * 组件测试不启动真实 Worker，避免依赖打包器与线程。
 */
export class ScriptedTransport implements AITransport {
  private _handler: ((r: AIResponse) => void) | null = null;
  readonly sent: AIRequest[] = [];
  /** 依次给出的着法；用完后重复最后一个。 */
  constructor(private _moves: number[] = [0]) {}

  setMoves(moves: number[]): void {
    this._moves = moves;
  }

  send(req: AIRequest): void {
    this.sent.push(req);
    const mv = this._moves.length > 1 ? this._moves.shift()! : this._moves[0]!;
    queueMicrotask(() => this._handler?.({ id: req.id, mv }));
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

export interface TestStoreHandle {
  store: GameStore;
  transport: ScriptedTransport;
}

export function makeStore(
  options: {
    fen?: string;
    mode?: 0 | 1 | 2 | 3;
    moves?: number[];
    level?: 0 | 1 | 2;
  } = {},
): TestStoreHandle {
  const transport = new ScriptedTransport(options.moves ?? [0]);
  const store = new GameStore({
    ai: new AIWorkerClient(transport),
    ...(options.fen ? { initialFen: options.fen } : {}),
    ...(options.mode !== undefined ? { mode: options.mode } : {}),
    ...(options.level !== undefined ? { level: options.level } : {}),
  });
  return { store, transport };
}
