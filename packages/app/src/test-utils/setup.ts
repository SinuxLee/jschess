/**
 * 组件测试的浏览器 API 垫片：jsdom 没有 ResizeObserver / matchMedia，
 * 另外 globals:false 时 testing-library 不会自动清理 DOM，这里手动挂 afterEach。
 */
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/svelte';

if (!('ResizeObserver' in globalThis)) {
  class ResizeObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  (globalThis as Record<string, unknown>).ResizeObserver = ResizeObserverStub;
}

if (!('matchMedia' in globalThis)) {
  (globalThis as Record<string, unknown>).matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
}

afterEach(() => cleanup());

export {};
