#!/usr/bin/env bash
# 本地/CI 统一质量门禁。任何一步失败立即退出，顺序按「快 → 慢」排。
#
#   ./scripts/verify.sh          # 全量（含覆盖率与构建）
#   ./scripts/verify.sh --fast   # 跳过覆盖率与构建，改代码时高频跑
set -euo pipefail
cd "$(dirname "$0")/.."

FAST=0
[ "${1:-}" = "--fast" ] && FAST=1

step() { printf '\n\033[1m▶ %s\033[0m\n' "$1"; }

step '包依赖方向检查'
bun run check:boundaries

step '代码格式（prettier）'
bun run format:check

step 'Lint（eslint）'
bun run lint

step '类型检查（tsc / svelte-check）'
bun run typecheck

if [ "$FAST" -eq 0 ]; then
  step '单元测试 + 覆盖率（阈值 80%）'
  bun run test:coverage

  step '构建产物'
  bun run build
else
  step '单元测试（fast 模式不带覆盖率）'
  bun run test
fi

printf '\n\033[32m✔ 全部通过\033[0m\n'
