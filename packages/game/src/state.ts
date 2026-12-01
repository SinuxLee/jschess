/**
 * 对局状态机的阶段与合法转移。
 *
 *   IDLE      等待人类选子与落点
 *   ANIMATING 正在播放走子动画
 *   THINKING  AI 正在搜索
 *
 * 合法转移：
 *   IDLE      → ANIMATING 人类走子
 *   IDLE      → THINKING  轮到 AI
 *   ANIMATING → IDLE      动画结束，轮到人类
 *   ANIMATING → THINKING  动画结束，轮到 AI
 *   THINKING  → ANIMATING AI 给出着法
 *   THINKING  → IDLE      AI 请求失败/返回非法着法，回滚
 */
export const GamePhase = Object.freeze({
  IDLE: 'IDLE',
  ANIMATING: 'ANIMATING',
  THINKING: 'THINKING',
} as const);
export type GamePhase = (typeof GamePhase)[keyof typeof GamePhase];

export interface GameState {
  readonly phase: GamePhase;
  readonly fen: string;
  readonly sideToMove: 'RED' | 'BLACK';
  readonly plies: number;
}

const LEGAL_TRANSITIONS: ReadonlySet<string> = new Set([
  `${GamePhase.IDLE}->${GamePhase.ANIMATING}`,
  `${GamePhase.IDLE}->${GamePhase.THINKING}`,
  `${GamePhase.ANIMATING}->${GamePhase.IDLE}`,
  `${GamePhase.ANIMATING}->${GamePhase.THINKING}`,
  `${GamePhase.THINKING}->${GamePhase.ANIMATING}`,
  `${GamePhase.THINKING}->${GamePhase.IDLE}`,
]);

export function canTransition(from: GamePhase, to: GamePhase): boolean {
  return LEGAL_TRANSITIONS.has(`${from}->${to}`);
}
