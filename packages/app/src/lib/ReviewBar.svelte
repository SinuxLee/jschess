<script lang="ts">
  /**
   * ReviewBar — 终局复盘的控制条。
   *
   * 只在 `store.state.reviewing` 为真时出现，位置与续局条/引导一致（棋盘上方一行）。
   * 复盘是只读的：游标在 `_history` 上移动，不改变着法记录，退出即回到终局局面。
   *
   * 自动播放到终点自动停；已经在终点时再点播放，会先跳回开局再往前走
   * ——否则按下去什么都不发生，玩家会以为坏了。
   */
  import type { GameStore } from '@jschess/game';
  import { COPY, fmt } from '../copy';

  const { store }: { store: GameStore } = $props();

  /** 自动播放的间隔：比走子动画稍长，看得清每一步。 */
  const TICK_MS = 700;

  let snap = $state(store.state);
  let playing = $state(false);

  $effect(() => {
    const off = store.subscribe(() => {
      snap = store.state;
      if (!snap.reviewing) playing = false;
    });
    return off;
  });

  const total = $derived(snap.history.length);
  const atStart = $derived(snap.plies === 0);
  const atEnd = $derived(snap.plies >= total);

  $effect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      const s = store.state;
      if (s.plies >= s.history.length) {
        playing = false;
        return;
      }
      store.reviewStep(1);
    }, TICK_MS);
    return () => clearInterval(id);
  });

  function togglePlay(): void {
    if (playing) {
      playing = false;
      return;
    }
    if (atEnd) store.reviewTo(0);
    playing = true;
  }
</script>

{#if snap.reviewing}
  <div class="review-row" role="group" aria-label={COPY.review.tag}>
    <span class="review-tag">{COPY.review.tag}</span>
    <span class="review-progress">{fmt(COPY.review.progress, { current: snap.plies, total })}</span>
    <div class="review-actions">
      <button type="button" onclick={() => store.reviewStep(-1)} disabled={atStart}>
        {COPY.review.prev}
      </button>
      <button type="button" class="review-play" onclick={togglePlay}>
        {playing ? COPY.review.pause : COPY.review.play}
      </button>
      <button type="button" onclick={() => store.reviewStep(1)} disabled={atEnd}>
        {COPY.review.next}
      </button>
      <button type="button" class="review-exit" onclick={() => store.exitReview()}>
        {COPY.review.exit}
      </button>
    </div>
  </div>
{/if}

<style>
  .review-row {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 auto 8px;
    padding: 8px 12px;
    width: 100%;
    max-width: 560px;
    background: #fdf3f5;
    border: 1px solid #f2d3d9;
    border-radius: 12px;
  }

  .review-tag {
    flex: none;
    padding: 2px 6px;
    font-size: 12px;
    color: #a8182f;
    background: #fff;
    border: 1px solid #f0d0d7;
    border-radius: 6px;
  }

  .review-progress {
    flex: 1;
    min-width: 0;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: #96717a;
    white-space: nowrap;
  }

  .review-actions {
    flex: none;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .review-actions button {
    font-family: inherit;
    font-size: 13px;
    padding: 7px 10px;
    color: #6b4a51;
    background: #fff;
    border: 1px solid #ecd4da;
    border-radius: 8px;
    cursor: pointer;
    touch-action: manipulation;
    white-space: nowrap;
  }

  .review-actions button:disabled {
    color: #c9b6bb;
    cursor: default;
  }

  .review-actions button.review-play {
    color: #fff;
    background: #c41e3a;
    border-color: #c41e3a;
  }

  .review-actions button.review-exit {
    color: #a8182f;
    background: transparent;
    border-color: transparent;
  }

  @media (max-width: 900px) {
    .review-row {
      margin: 0 0 6px;
      padding: 7px 8px;
      gap: 6px;
    }

    .review-actions {
      gap: 4px;
    }

    .review-actions button {
      padding: 7px 8px;
    }
  }
</style>
