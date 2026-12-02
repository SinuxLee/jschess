/**
 * 走子动画的时长、缓动与抬起幅度。
 *
 * 抽成纯函数有两个原因：调参只改一处；单测能直接断言曲线与取值区间，
 * 不用起浏览器。棋盘只按帧取偏移量。
 */

/** 时长下限：一步棋也要看清。 */
const MIN_MS = 220;
/** 每多走一格增加的时长。 */
const PER_CELL_MS = 18;
/** 时长上限：长距离的直车不能拖到像卡住。 */
const MAX_MS = 360;

/** 移动距离（格）决定时长：近距离取下限，远距离封顶。 */
export function moveDuration(distCells: number): number {
  const d = Math.max(1, Math.abs(distCells));
  return Math.min(MAX_MS, MIN_MS + (d - 1) * PER_CELL_MS);
}

/** easeInOutCubic：起步与落点都减速，比线性更容易看出「在走」。 */
export function easeInOutCubic(t: number): number {
  const x = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** 中途抬起（放大）系数，落点归零，提示「这颗子正在移动」。 */
export function moveLift(t: number): number {
  const x = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return Math.sin(Math.PI * x) * 0.06;
}

/** 系统关闭动效时（前庭疾病、省电模式）直接不播，别强行动画。 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
