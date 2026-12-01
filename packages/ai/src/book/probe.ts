/**
 * 开局库探测：在命中项里按权重随机选一个着法。
 *
 * 库只按 32 位 zobristKey 建索引，不参与 zobristLock，低 32 位碰撞理论
 * 上可能撞库；升级成 64 位键需要同时改 book.json 与 loader。
 */
import { MOVE_NONE, type Position } from '@jschess/engine';
import { loadBook } from './loader';

let _state = (Date.now() ^ 0x9e3779b9) >>> 0;

export function resetProbeRng(seed: number): void {
  _state = (seed >>> 0) || 1;
}

function _rand(): number {
  let x = _state;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  _state = x >>> 0;
  return _state;
}

export async function probeBook(pos: Position): Promise<number> {
  const book = await loadBook();
  const entries = book.get(pos.zobristKey);
  if (entries === undefined || entries.length === 0) return MOVE_NONE;

  let total = 0;
  for (const e of entries) total += e.weight;
  if (total <= 0) return MOVE_NONE;

  let pick = _rand() % total;
  for (const e of entries) {
    if (pick < e.weight) return e.mv;
    pick -= e.weight;
  }
  return entries[entries.length - 1]!.mv;
}
