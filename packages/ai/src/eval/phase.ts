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

/**
 * 权重刻意压低：位置项的量级能到 ±100，若按 1.0 计入就和「半个车」等价，
 * 实测会盖过子力判断（对基线 -200 Elo）。现在整体约打三折，只作为
 * 「子力接近时的倾向」，让搜索仍然是主要决策者。
 */
const WEIGHTS: Readonly<Record<Phase, PhaseWeights>> = {
  opening: { terms: 0.2, safety: 0.3, endgame: 0 },
  middlegame: { terms: 0.35, safety: 0.35, endgame: 0.1 },
  endgame: { terms: 0.4, safety: 0.15, endgame: 0.45 },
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
