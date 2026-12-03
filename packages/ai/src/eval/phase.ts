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
  /** 机动性 / 兵型 / 协同的总权重。 */
  readonly terms: number;
  /** 王安全权重。 */
  readonly safety: number;
  /** 残局知识权重。 */
  readonly endgame: number;
}

const WEIGHTS: Readonly<Record<Phase, PhaseWeights>> = {
  opening: { terms: 0.6, safety: 1, endgame: 0 },
  middlegame: { terms: 1, safety: 1.1, endgame: 0.3 },
  endgame: { terms: 1.2, safety: 0.4, endgame: 1.4 },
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
