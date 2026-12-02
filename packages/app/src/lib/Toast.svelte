<script lang="ts">
  /**
   * Toast — 居中浮层提示，订阅 GameStore 事件播报将军/胜负/和棋/非法着法。
   * 样式契约：.toast-notification + .show（200ms 过渡、居中、z-index 9999），见 app.css。
   */
  import type { GameStore } from '@jschess/game';
  import type { GameEvent, GameOutcome } from '@jschess/engine';

  const { store }: { store: GameStore } = $props();

  let message = $state('');
  let show = $state(false);
  let hideTimer: ReturnType<typeof setTimeout> | null = null;
  let clearTimer: ReturnType<typeof setTimeout> | null = null;

  /** 终局文案：象棋里困毙与长将都判负，不是和棋。 */
  function outcomeText(outcome: GameOutcome): string {
    const side = (winner: 0 | 1) => (winner === 0 ? '红方' : '黑方');
    switch (outcome.kind) {
      case 'checkmate':
        return `${side(outcome.winner)}胜！`;
      case 'stalemate':
        return `${side(outcome.winner)}胜 · 对方困毙`;
      case 'perpetual-check':
        return `${side(outcome.winner)}胜 · 对方长将`;
      case 'repetition':
        return '三次重复，和棋';
    }
  }

  function trigger(text: string, ms: number = 2000): void {
    if (hideTimer) clearTimeout(hideTimer);
    if (clearTimer) clearTimeout(clearTimer);
    message = text;
    show = true;
    hideTimer = setTimeout(() => {
      show = false;
      clearTimer = setTimeout(() => {
        message = '';
      }, 300);
    }, ms);
  }

  $effect(() => {
    const off = store.subscribe((e: GameEvent) => {
      if (e.type === 'check') {
        trigger('将军！', 1200);
      } else if (e.type === 'gameOver') {
        trigger(outcomeText(e.outcome), 3500);
      } else if (e.type === 'illegalAttempt') {
        trigger('此步不合法', 1200);
      }
    });
    return off;
  });
</script>

{#if message}
  <div class="toast-notification" class:show>{message}</div>
{/if}
