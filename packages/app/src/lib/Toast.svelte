<script lang="ts">
  /**
   * Toast — 居中浮层提示，播报将军与非法着法。
   * 终局不在这里播：由 ResultCard 承担，避免同一结果说两遍。
   * 样式契约：.toast-notification + .show（200ms 过渡、居中、z-index 9999），见 app.css。
   */
  import type { GameStore } from '@jschess/game';
  import type { GameEvent } from '@jschess/engine';
  import { COPY, illegalText } from '../copy';

  const { store }: { store: GameStore } = $props();

  let message = $state('');
  let show = $state(false);
  let hideTimer: ReturnType<typeof setTimeout> | null = null;
  let clearTimer: ReturnType<typeof setTimeout> | null = null;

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
        trigger(COPY.toast.check, 1200);
      } else if (e.type === 'illegalAttempt') {
        trigger(illegalText(e.reason), 1200);
      }
    });
    return off;
  });
</script>

{#if message}
  <div class="toast-notification" class:show>{message}</div>
{/if}
