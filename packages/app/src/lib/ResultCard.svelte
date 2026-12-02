<script lang="ts">
  /**
   * ResultCard — 终局结算卡。
   *
   * 替代原来「浮层提示 3.5 秒就消失」的做法：一局结束要有交代，并给出下一步。
   * 文案全部来自 copy.ts 的 resultCopy()，人机对局用第一人称（你赢了 / 你输了）。
   *
   * 关闭方式：点遮罩或 Esc。关掉后本局不再弹，直到下一局终局（plies 回归后重新计）。
   */
  import type { GameStore } from '@jschess/game';
  import { COPY, resultCopy, humanSideOf } from '../copy';

  const {
    store,
    onRestart,
    onOpenSettings,
  }: {
    store: GameStore;
    onRestart: () => void;
    onOpenSettings: () => void;
  } = $props();

  let snap = $state(store.state);
  let dismissed = $state(false);

  $effect(() => {
    const off = store.subscribe(() => {
      snap = store.state;
    });
    return off;
  });

  // 步数一变就重置「已关闭」，保证下一局终局还能弹出
  $effect(() => {
    void snap.plies;
    dismissed = false;
  });

  const visible = $derived(snap.outcome !== null && !dismissed);

  const text = $derived(
    snap.outcome
      ? resultCopy(snap.outcome, {
          humanSide: humanSideOf(snap.computer),
          plies: snap.plies,
          hasAI: snap.computer !== -1,
        })
      : null,
  );

  function onKeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape' && visible) dismissed = true;
  }

  function restart(): void {
    dismissed = true;
    onRestart();
  }

  function changeSettings(): void {
    dismissed = true;
    onOpenSettings();
  }
</script>

<svelte:window onkeydown={onKeydown} />

{#if visible && text}
  <div class="result-layer">
    <button
      type="button"
      class="result-mask"
      aria-label={COPY.a11y.closeDialog}
      onclick={() => (dismissed = true)}
    ></button>
    <div class="result-card" role="dialog" aria-modal="true" aria-label={COPY.result.dialogLabel}>
      <p class="result-headline">{text.headline}</p>
      <p class="result-detail">{text.detail}</p>
      <button type="button" class="result-primary" onclick={restart}>{text.primaryText}</button>
      <button type="button" class="result-secondary" onclick={changeSettings}>
        {text.secondaryText}
      </button>
    </div>
  </div>
{/if}

<style>
  .result-layer {
    position: fixed;
    inset: 0;
    /* 高于浮层提示（9999）：终局时上一手的「将军！」不能压在结算卡上 */
    z-index: 10000;
    display: grid;
    place-items: center;
    padding: 16px;
  }

  .result-mask {
    position: absolute;
    inset: 0;
    background: rgba(0, 0, 0, 0.32);
    border: 0;
    cursor: pointer;
  }

  .result-card {
    position: relative;
    width: min(340px, 100%);
    padding: 22px 20px 18px;
    background: #fff;
    border-radius: 16px;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.18);
    text-align: center;
    animation: result-in 0.22s ease-out;
  }

  @keyframes result-in {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .result-card {
      animation: none;
    }
  }

  .result-headline {
    margin: 0;
    font-size: 21px;
    font-weight: 500;
    color: #222;
  }

  .result-detail {
    margin: 6px 0 18px;
    font-size: 14px;
    color: #888;
  }

  .result-primary,
  .result-secondary {
    width: 100%;
    font-family: inherit;
    font-size: 16px;
    border-radius: 10px;
    cursor: pointer;
    touch-action: manipulation;
  }

  .result-primary {
    height: 44px;
    color: #fff;
    background: #c41e3a;
    border: 0;
  }

  .result-primary:active {
    background: #a8182f;
  }

  .result-secondary {
    height: 40px;
    margin-top: 8px;
    color: #444;
    background: #f3f3f3;
    border: 0;
  }

  @media (max-width: 900px) {
    /* 窄屏做成贴底卡片：不留缝，底部的操作栏不会从缝里透出来 */
    .result-layer {
      align-items: end;
      padding: 0;
    }

    .result-card {
      width: 100%;
      padding-bottom: calc(18px + env(safe-area-inset-bottom, 0px));
      border-radius: 16px 16px 0 0;
    }
  }
</style>
