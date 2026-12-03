/**
 * Lazy loader for the opening book. The JSON is imported dynamically so that
 * a consumer who never asks for book moves never pays the parse cost.
 *
 * 库键是 `Position.zobristLock >>> 1`（校验锁的无符号 31 位），不是 zobristKey；
 * 来源是 legacy 的 `BOOK_DAT`（ElephantEye 开局库导出）。命中项还要按当前
 * 走法生成器验合法性，probe.ts 负责。
 */

export interface BookEntry {
  readonly mv: number;
  readonly weight: number;
}

let _cache: Promise<ReadonlyMap<number, readonly BookEntry[]>> | null = null;

export function loadBook(): Promise<ReadonlyMap<number, readonly BookEntry[]>> {
  if (_cache !== null) return _cache;
  _cache = (async () => {
    // 不加 import attributes：rollup 在这个版本里会把带 `with` 的动态导入
    // 当成无法解析，导致 probeBook 整个模块被丢掉（线上 build 直接报
    // "probeBook is not exported"）。Vite 与 bun 都能直接处理 JSON。
    const mod = (await import('../book.json')) as unknown as {
      default: { entries: Array<[number, number, number]> };
    };
    const rows = mod.default.entries;

    const map = new Map<number, BookEntry[]>();
    for (const [key, mv, weight] of rows) {
      let bucket = map.get(key);
      if (bucket === undefined) {
        bucket = [];
        map.set(key, bucket);
      }
      bucket.push({ mv, weight });
    }
    for (const [k, bucket] of map) {
      map.set(k, Object.freeze(bucket) as BookEntry[]);
    }
    return map as ReadonlyMap<number, readonly BookEntry[]>;
  })();
  return _cache;
}

/** @internal — tests only. */
export function _resetBookCache(): void {
  _cache = null;
}
