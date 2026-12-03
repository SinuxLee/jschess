<script lang="ts">
  /**
   * Guide — 首次进入的三步引导。
   *
   * 只教「怎么走一步」这一件事，三步封顶：
   *   1 选子 → 2 点落点 → 3 走成了，顺便指个换对手的入口。
   * 前两步靠棋盘上的真实操作推进（`select` / `moveApplied` 由 App 转成 step）。
   *
   * 位置：和续局条一样排在棋盘上方、占一行，不做浮层——桌面端棋盘几乎顶满高度，
   * 任何浮动卡片都会压住玩家自己那一排棋子，而第 1 步恰恰点的是它们。
   *
   * 文案在 `copy.ts` 的 `COPY.guide`，别在这里写死。
   */
  import { COPY } from '../copy';

  const {
    step,
    onSkip,
    onDone,
  }: {
    step: 1 | 2 | 3;
    onSkip: () => void;
    onDone: () => void;
  } = $props();

  const text = $derived(
    step === 1 ? COPY.guide.step1 : step === 2 ? COPY.guide.step2 : COPY.guide.step3,
  );
</script>

<div class="guide-row" role="status" aria-live="polite">
  <span class="guide-index" aria-hidden="true">{step}/3</span>
  <p class="guide-text">{text}</p>
  <div class="guide-actions">
    <button type="button" class="guide-skip" onclick={onSkip}>{COPY.guide.skip}</button>
    {#if step === 3}
      <button type="button" class="guide-done" onclick={onDone}>{COPY.guide.next}</button>
    {/if}
  </div>
</div>

<style>
  .guide-row {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 auto 8px;
    padding: 9px 12px;
    width: 100%;
    /* 桌面别拉满棋盘宽度：一行字配一个「跳过」，太长的条看着像空输入框 */
    max-width: 560px;
    background: #fff;
    border: 1px solid #f0dde1;
    border-radius: 12px;
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.06);
  }

  .guide-index {
    flex: none;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: #c41e3a;
  }

  .guide-text {
    flex: 1;
    min-width: 0;
    font-size: 14px;
    line-height: 1.4;
    color: #333;
  }

  .guide-actions {
    flex: none;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .guide-actions button {
    font-family: inherit;
    font-size: 13px;
    border: 0;
    border-radius: 8px;
    cursor: pointer;
    touch-action: manipulation;
    white-space: nowrap;
  }

  .guide-skip {
    padding: 6px 8px;
    color: #999;
    background: transparent;
  }

  .guide-done {
    padding: 7px 12px;
    color: #fff;
    background: #c41e3a;
  }

  @media (max-width: 900px) {
    .guide-row {
      margin: 0 0 6px;
    }
  }
</style>
