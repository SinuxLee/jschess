/**
 * 开局库探测。
 *
 * 关键约定（**踩过的坑**）：`book.json` 的键是 `Position.zobristLock >>> 1`，
 * 也就是「校验锁」的无符号 31 位，**不是** `zobristKey`。早期 JS 版本的
 * `position.bookMove()` 就是这么查的；迁移到 TS 时误用了 zobristKey，
 * 结果 12081 条数据一条都命不中。动这里之前先看 `probe.test.ts`。
 *
 * 另外两件事也要做：
 *   1. 镜像兜底：库里只存一侧的对称局面，镜像后再查一次能把覆盖翻倍（实测 55 → 109）。
 *   2. 合法性：命中项可能是旧版本残留或键碰撞，必须用当前走法生成器再验一遍。
 */
import {
  MOVE_NONE,
  Position,
  fromFen,
  generateMoves,
  isChecked,
  mirrorMove,
  toFen,
} from '@jschess/engine';
import { loadBook, type BookEntry } from './loader';

/** 库键：zobristLock 的无符号 31 位。 */
export function bookKey(pos: Position): number {
  return pos.zobristLock >>> 1;
}

/** 左右镜像 FEN（每个横排字符反转，x → 14 - x 的等价写法）。 */
export function mirrorFen(fen: string): string {
  const [board, side] = fen.split(' ');
  const ranks = board!.split('/').map((rank) => {
    const cells: string[] = [];
    for (const ch of rank) {
      if (ch >= '1' && ch <= '9') {
        for (let i = 0; i < Number(ch); i++) cells.push('');
      } else {
        cells.push(ch);
      }
    }
    cells.reverse();
    let out = '';
    let empty = 0;
    for (const c of cells) {
      if (c === '') {
        empty++;
      } else {
        if (empty > 0) {
          out += empty;
          empty = 0;
        }
        out += c;
      }
    }
    if (empty > 0) out += empty;
    return out;
  });
  return `${ranks.join('/')} ${side ?? 'w'} - - 0 1`;
}

let _state = 0x9e3779b9;

export function resetProbeRng(seed: number): void {
  _state = seed >>> 0 || 1;
}

function rand(): number {
  let x = _state;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  _state = x >>> 0;
  return _state;
}

/** 按权重随机挑一条；权重全为 0 时返回 MOVE_NONE。 */
export function pickWeighted(entries: readonly BookEntry[]): number {
  let total = 0;
  for (const e of entries) total += e.weight;
  if (total <= 0) return MOVE_NONE;
  let pick = rand() % total;
  for (const e of entries) {
    if (pick < e.weight) return e.mv;
    pick -= e.weight;
  }
  return entries[entries.length - 1]?.mv ?? MOVE_NONE;
}

/**
 * 同步探测（可测）：给定已加载的库，返回一个**当前局面合法**的库着法；
 * 查不到返回 MOVE_NONE。
 */
export function probeBookWith(
  book: ReadonlyMap<number, readonly BookEntry[]>,
  pos: Position,
): number {
  const legal = new Set(generateMoves(pos));

  const direct = book.get(bookKey(pos));
  if (direct !== undefined) {
    const usable = direct.filter((e) => legal.has(e.mv));
    if (usable.length > 0) return pickWeighted(usable);
  }

  // 镜像兜底：先镜像局面再查，命中的着法要翻回原坐标
  const mirrored = new Position();
  fromFen(mirrored, mirrorFen(toFen(pos)), isChecked);
  const mirroredEntries = book.get(bookKey(mirrored));
  if (mirroredEntries === undefined) return MOVE_NONE;

  const usable = mirroredEntries
    .map((e) => ({ mv: mirrorMove(e.mv), weight: e.weight }))
    .filter((e) => legal.has(e.mv));
  return usable.length > 0 ? pickWeighted(usable) : MOVE_NONE;
}

/** 异步探测：首次会动态加载 book.json。 */
export async function probeBook(pos: Position): Promise<number> {
  const book = await loadBook();
  return probeBookWith(book, pos);
}
