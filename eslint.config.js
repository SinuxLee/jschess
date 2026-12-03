// eslint.config.js
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import importPlugin from 'eslint-plugin-import';
import sveltePlugin from 'eslint-plugin-svelte';
import svelteParser from 'svelte-eslint-parser';
import globals from 'globals';

export default [
  js.configs.recommended,
  ...sveltePlugin.configs['flat/recommended'],
  ...tseslint.configs.recommended,
  {
    files: ['packages/*/src/**/*.ts', 'tools/*/src/**/*.ts'],
    plugins: { import: importPlugin },
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { project: true }
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': 'error',
      'import/no-cycle': 'error',
      'import/no-self-import': 'error'
    }
  },
  {
    files: ['packages/engine/src/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'document', message: 'engine must be DOM-free' },
        { name: 'window',   message: 'engine must be DOM-free' },
        { name: 'Image',    message: 'engine must be DOM-free' },
        { name: 'Audio',    message: 'engine must be DOM-free' }
      ]
    }
  },
  {
    files: ['packages/ai/src/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'document', message: 'ai must be DOM-free' },
        { name: 'window',   message: 'ai must be DOM-free' }
      ],
      'no-restricted-imports': [
        'error',
        { patterns: ['svelte', '@jschess/game', '@jschess/app'] }
      ]
    }
  },
  {
    files: ['packages/game/src/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'document', message: 'game must be DOM-free' },
        { name: 'window',   message: 'game must be DOM-free' },
        { name: 'Audio',    message: 'game must not reference Audio — emit events instead' }
      ],
      'no-restricted-imports': [
        'error',
        { patterns: ['svelte', '@jschess/app', '@preact/signals-core'] }
      ]
    }
  },
  {
    // svelte-eslint-parser 1.x 只处理 .svelte；.ts 交给 tseslint 的默认块，
    // 混在同一个 files 里会让 .ts 被 svelte 解析器当成模板（v0.43 才自动分流）
    files: ['packages/app/src/**/*.svelte'],
    plugins: { svelte: sveltePlugin },
    languageOptions: {
      parser: svelteParser,
      parserOptions: { parser: tseslint.parser },
      globals: { ...globals.browser }
    },
    rules: {
      'svelte/no-unused-svelte-ignore': 'error'
    }
  },
  {
    files: ['packages/app/src/**/*.ts'],
    languageOptions: { globals: { ...globals.browser } }
  },
  {
    ignores: ['**/dist/**', '**/node_modules/**', '**/*.test.ts']
  }
];
