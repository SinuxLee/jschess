/**
 * 局面前中后三个阶段。
 *
 * 判断依据只用子力总量（增量维护，O(1)）：开局双方满子，残局只剩车马炮。
 * 阶段本身不直接给分，而是给各评估项挑一组权重——残局里王安全没意义，
 * 机动性与将帅距离才是关键。
 */
import type { Position } from '@jschess/engine';

export type Phase = 'opening' | 'middlegame' | 'endgame';

/** 满子时双方 vl 之和约 2000（车 200、马炮 95、兵 30）。 */
export const OPENING_MIN = 1650;
export const MIDDLEGAME_MIN = 850;

export interface PhaseWeights {
  /** 结构项（士象 / 双车 / 过河兵）权重。 */
  readonly struct: number;
  /** 王安全权重。 */
  readonly safety: number;
  /** 残局知识权重。 */
  readonly endgame: number;
}

/**
 * 权重按「这一项在这个阶段值多少钱」来配：
 *   - 结构项量级只有 ±40，全阶段按 1.0 计入也只有半个兵，不会盖过子力；
 *   - 王安全在开局/中局最重要（一个士象的缺口常常决定攻杀成不成），残局降权；
 *   - 残局知识只在残局有意义（开局谈「单车能不能胜士象全」是废话）。
 */
const WEIGHTS: Readonly<Record<Phase, PhaseWeights>> = {
  opening: { struct: 0.8, safety: 1, endgame: 0 },
  middlegame: { struct: 1, safety: 1, endgame: 0.4 },
  endgame: { struct: 1.2, safety: 0.6, endgame: 1 },
};

export function phaseOf(pos: Position): Phase {
  const total = pos.vlRed + pos.vlBlack;
  if (total >= OPENING_MIN) return 'opening';
  if (total >= MIDDLEGAME_MIN) return 'middlegame';
  return 'endgame';
}

export function weightsOf(phase: Phase): PhaseWeights {
  return WEIGHTS[phase];
}
