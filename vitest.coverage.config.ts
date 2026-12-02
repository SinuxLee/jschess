/**
 * 统一覆盖率配置：从仓库根跑 `bun run test:coverage`。
 * 阈值卡在 80%，只统计业务代码；入口引导、纯类型文件、测试工具不计入。
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'text-summary', 'lcov'],
      reportsDirectory: 'coverage',
      include: ['packages/*/src/**/*.{ts,svelte}'],
      exclude: [
        '**/*.test.ts',
        '**/__fixtures__/**',
        '**/test-utils/**',
        '**/index.ts',
        'packages/app/src/main.ts',
        'packages/game/src/ai-client/transport.ts',
      ],
      all: true,
      thresholds: {
        statements: 80,
        branches: 80,
        functions: 80,
        lines: 80,
      },
    },
  },
});
