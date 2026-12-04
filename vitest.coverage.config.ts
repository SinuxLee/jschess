/**
 * 统一覆盖率配置：从仓库根跑 `bun run test:coverage`。
 * 阈值卡在 80%，只统计业务代码；入口引导、纯类型文件、测试工具不计入。
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // vitest 5 不再读 vitest.workspace.ts，改用 projects；
    // 每个包仍保留自己的 vitest.config.ts（含 app 的 svelte 预处理）
    projects: [
      'packages/engine/vitest.config.ts',
      'packages/ai/vitest.config.ts',
      'packages/game/vitest.config.ts',
      'packages/app/vitest.config.ts',
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'text-summary', 'lcov'],
      reportsDirectory: 'coverage',
      include: ['packages/*/src/**/*.{ts,svelte}'],
      exclude: [
        '**/*.test.ts',
        '**/test-utils/**',
        // bench / costs 是本地测量脚本，不被任何测试 import；算进覆盖率只会稀释分母
        '**/bench/**',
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
