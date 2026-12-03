/**
 * 置换表。
 *
 * 结构：六个平行 TypedArray，每格 {key, lock, depth, flag, vl, mv, gen}。
 * 用 `key & MASK` 定位、`key + lock` 双校验，把 32 位键的碰撞压到可接受范围。
 *
 * 与旧实现的两点区别：
 *   1. **跨搜索复用**：`newSearch()` 只推进「代」，不再 `fill(0)` 清空整表
 *      （1M 格 × 6 数组的清零很贵，而且上一步棋算出来的子树仍然有效）。
 *   2. 替换策略保留深度优先，但允许覆盖「上一代」的表项，避免老数据占着不放。
 */
import { MATE_VALUE } from '@jschess/engine';

export const HASH_ALPHA = 1;
export const HASH_BETA = 2;
export const HASH_EXACT = 3;

const HASH_SIZE = 1 << 20;
const HASH_MASK = HASH_SIZE - 1;
/** 代的最大值，避免 Int8 溢出后出现负数比较。 */
const GEN_MOD = 120;

export interface HashGetResult {
  readonly hit: boolean;
  readonly vl: number;
  readonly mv: number;
}

export class TranspositionTable {
  private readonly _key = new Int32Array(HASH_SIZE);
  private readonly _lock = new Int32Array(HASH_SIZE);
  private readonly _depth = new Int8Array(HASH_SIZE);
  private readonly _flag = new Int8Array(HASH_SIZE);
  private readonly _vl = new Int16Array(HASH_SIZE);
  private readonly _mv = new Int32Array(HASH_SIZE);
  private readonly _gen = new Int8Array(HASH_SIZE);
  private _generation = 0;

  /** 新一轮搜索：只换代，不清表。 */
  newSearch(): void {
    this._generation = (this._generation + 1) % GEN_MOD;
  }

  clear(): void {
    this._key.fill(0);
    this._lock.fill(0);
    this._depth.fill(0);
    this._flag.fill(0);
    this._vl.fill(0);
    this._mv.fill(0);
    this._gen.fill(0);
    this._generation = 0;
  }

  set(
    key: number,
    lock: number,
    depth: number,
    flag: number,
    vl: number,
    mv: number,
    distance: number,
  ): void {
    const idx = key & HASH_MASK;
    // 同一代里浅的别覆盖深的；换代之后一律可覆盖（上一步棋的子树仅供参考）
    if (this._gen[idx] === this._generation && this._depth[idx]! > depth) return;

    this._key[idx] = key;
    this._lock[idx] = lock;
    this._depth[idx] = depth;
    this._flag[idx] = flag;
    this._mv[idx] = mv;
    this._vl[idx] = adjustVlStore(vl, distance);
    this._gen[idx] = this._generation;
  }

  get(
    key: number,
    lock: number,
    depth: number,
    alpha: number,
    beta: number,
    distance: number,
  ): HashGetResult {
    const idx = key & HASH_MASK;
    if (this._key[idx] !== key || this._lock[idx] !== lock) {
      return { hit: false, vl: 0, mv: 0 };
    }

    const mv = this._mv[idx]!;
    const flag = this._flag[idx]!;
    const vl = adjustVlLoad(this._vl[idx]!, distance);

    if (this._depth[idx]! >= depth) {
      if (flag === HASH_EXACT) return { hit: true, vl, mv };
      if (flag === HASH_ALPHA && vl <= alpha) return { hit: true, vl: alpha, mv };
      if (flag === HASH_BETA && vl >= beta) return { hit: true, vl: beta, mv };
    }

    return { hit: false, vl: 0, mv };
  }
}

/** 将死分存表时要减去/加回当前距离，否则同一局面在不同深度下分值不一致。 */
function adjustVlStore(vl: number, distance: number): number {
  if (vl > MATE_VALUE - 100) return vl + distance;
  if (vl < -(MATE_VALUE - 100)) return vl - distance;
  return vl;
}

function adjustVlLoad(vl: number, distance: number): number {
  if (vl > MATE_VALUE - 100) return vl - distance;
  if (vl < -(MATE_VALUE - 100)) return vl + distance;
  return vl;
}
