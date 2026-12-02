import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  // 组件里的 <style> 走 vitePreprocess 需要完整 vite 环境，单测里用不到样式，
  // 关掉预处理可以避开 PartialEnvironment 在非 vite 运行时下的构造失败。
  plugins: [svelte({ preprocess: [] })],
  // 让 svelte 解析到 client 构建，否则 mount 会走到 SSR 版本直接报错
  resolve: { conditions: ['browser'] },
  test: {
    name: 'app',
    include: ['src/**/*.test.ts'],
    environment: 'jsdom',
    globals: false,
    setupFiles: ['src/test-utils/setup.ts'],
    server: {
      // testing-library/svelte 内部用了 rune，必须过一遍 svelte 编译器
      deps: { inline: ['@testing-library/svelte'] },
    },
  },
});
