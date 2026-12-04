/**
 * AI Web Worker entry. Must live in packages/app/src/workers/ so Vite can
 * statically resolve `new Worker(new URL('../workers/ai.worker.ts', import.meta.url))`
 * from lib/worker-transport.ts. Moving this file breaks the bundler.
 *
 * Wire protocol: @jschess/game's AIRequest/AIResponse.
 */
/// <reference lib="webworker" />
import { Position, fromFen, isChecked, sideTag, PieceType } from '@jschess/engine';
import { Search, probeBook } from '@jschess/ai';
import type { AIRequest, AIResponse } from '@jschess/game';

const _pos = new Position();
const _search = new Search(_pos);

/** FEN 解析很宽容，缺将帅也能得到一个「局面」；搜索在那种局面上没有意义。 */
function hasBothKings(pos: Position): boolean {
  let red = false;
  let black = false;
  for (let sq = 0; sq < 256; sq++) {
    const pc = pos.squares[sq]!;
    if (pc === sideTag(0) + PieceType.KING) red = true;
    else if (pc === sideTag(1) + PieceType.KING) black = true;
  }
  return red && black;
}

/**
 * 开局库只在前 16 手（8 个回合）内使用。
 *
 * worker 手里只有 FEN，数不出走了几步（FEN 的计数器是写死的），所以步数由
 * game 层随请求带过来。限制上限是为了防止两边照着库走进循环——worker 拿不到
 * 历史，无法像旧版那样做 repStatus(3) 检查。
 */
const BOOK_MAX_PLIES = 16;

self.addEventListener('message', async (event: MessageEvent<AIRequest>) => {
  const req = event.data;
  let resp: AIResponse;
  try {
    fromFen(_pos, req.fen, isChecked);
    if (!hasBothKings(_pos)) throw new Error('invalid position: missing king');
    if (req.plies < BOOK_MAX_PLIES) {
      const bookMv = await probeBook(_pos);
      if (bookMv !== 0) {
        (self as unknown as Worker).postMessage({ id: req.id, mv: bookMv } satisfies AIResponse);
        return;
      }
    }
    _search.searchMain(req.maxDepth ?? 64, req.millis);
    if (_search.bestMove === 0) {
      resp = { id: req.id, error: 'no best move' };
    } else {
      resp = { id: req.id, mv: _search.bestMove };
    }
  } catch (err) {
    resp = { id: req.id, error: err instanceof Error ? err.message : String(err) };
  }
  (self as unknown as Worker).postMessage(resp);
});
