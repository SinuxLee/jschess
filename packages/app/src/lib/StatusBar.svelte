<script lang="ts">
  /**
   * StatusBar — 窄屏顶部的局面状态条：轮到谁、第几步、AI 是否在思考。
   * 桌面端隐藏（由 app.css 控制），桌面信息密度交给棋盘和棋谱卡。
   */
  import type { GameStore } from '@jschess/game';
  import { AI_MILLIS } from '@jschess/game';
  import { COPY, fmt, checkText, humanSideOf } from '../copy';

  const { store }: { store: GameStore } = $props();

  let snap = $state(store.state);

  /** 思考预算换算成「约 N 秒」：1600ms 档转圈两秒会让人以为卡死了。 */
  const etaSeconds = $derived(Math.max(1, Math.round(AI_MILLIS[snap.level] / 1000)));

  $effect(() => {
    const off = store.subscribe(() => {
      snap = store.state;
    });
    return off;
  });
</script>

<div id="mobile_status">
  <span class="turn">
    <i class="dot" class:black={snap.sideToMove === 'BLACK'}></i>
    {snap.sideToMove === 'RED' ? COPY.status.turnRed : COPY.status.turnBlack}
  </span>
  <span class="sep">·</span>
  <span class="plies">{fmt(COPY.status.ply, { plies: snap.plies })}</span>
  {#if snap.inCheck}
    <span class="check">
      {checkText(snap.sideToMove === 'RED' ? 0 : 1, humanSideOf(snap.computer))}
    </span>
  {/if}
  {#if snap.phase === 'THINKING'}
    <span class="thinking">{fmt(COPY.status.thinkingEta, { sec: etaSeconds })}</span>
  {/if}
</div>

<style>
  #mobile_status {
    display: none;
  }

  @media (max-width: 900px) {
    #mobile_status {
      flex: none;
      display: flex;
      align-items: center;
      gap: 6px;
      justify-content: center;
      font-size: 14px;
      color: #555;
      padding: 2px 0 6px;
    }
  }

  .turn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-weight: 500;
    color: #333;
  }

  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: #c41e3a;
    box-shadow: 0 0 0 2px rgba(196, 30, 58, 0.15);
  }

  .dot.black {
    background: #333;
    box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.15);
  }

  .sep {
    color: #bbb;
  }

  .thinking {
    margin-left: 4px;
    color: #c41e3a;
  }

  .check {
    margin-left: 4px;
    padding: 1px 8px;
    font-size: 12px;
    line-height: 18px;
    color: #fff;
    background: #c41e3a;
    border-radius: 9px;
  }
</style>
