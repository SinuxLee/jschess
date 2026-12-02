import { describe, it, expect } from 'vitest';
import { moveDuration, easeInOutCubic, moveLift, prefersReducedMotion } from './move-animation';

describe('moveDuration', () => {
  it('一步棋也要看得清，不低于下限', () => {
    expect(moveDuration(1)).toBe(220);
  });

  it('距离越远时长越长', () => {
    expect(moveDuration(4)).toBeGreaterThan(moveDuration(1));
    expect(moveDuration(7)).toBeGreaterThan(moveDuration(4));
  });

  it('长距离封顶，不会拖成幻灯片', () => {
    expect(moveDuration(9)).toBe(360);
    expect(moveDuration(30)).toBe(360);
  });

  it('距离为 0 或负数时按一步算', () => {
    expect(moveDuration(0)).toBe(220);
    expect(moveDuration(-3)).toBe(256);
  });
});

describe('easeInOutCubic', () => {
  it('端点固定为 0 与 1', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
  });

  it('中点为 0.5，前后对称', () => {
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 6);
    expect(easeInOutCubic(0.25) + easeInOutCubic(0.75)).toBeCloseTo(1, 6);
  });

  it('起步慢于线性、中段快于线性', () => {
    expect(easeInOutCubic(0.1)).toBeLessThan(0.1);
    expect(easeInOutCubic(0.5)).toBe(0.5);
  });

  it('越界值被夹到 [0, 1]', () => {
    expect(easeInOutCubic(-2)).toBe(0);
    expect(easeInOutCubic(3)).toBe(1);
  });
});

describe('moveLift', () => {
  it('起止都没有放大量', () => {
    expect(moveLift(0)).toBe(0);
    expect(moveLift(1)).toBeCloseTo(0, 10);
  });

  it('中途最大且不超过 6%', () => {
    const mid = moveLift(0.5);
    expect(mid).toBeCloseTo(0.06, 6);
    expect(moveLift(0.25)).toBeLessThan(mid);
  });
});

describe('prefersReducedMotion', () => {
  it('没有 matchMedia 时视为不降级', () => {
    const original = window.matchMedia;
    // @ts-expect-error 故意移除，模拟老环境
    delete window.matchMedia;
    expect(prefersReducedMotion()).toBe(false);
    window.matchMedia = original;
  });

  it('跟随系统设置', () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: q.includes('reduce'),
      media: q,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    expect(prefersReducedMotion()).toBe(true);
    window.matchMedia = original;
  });
});
