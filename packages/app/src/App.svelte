<script lang="ts">
  /**
   * App — 顶层编排：持有 GameStore / AIWorkerClient / AudioPlayer 的生命周期，
   * 把 Controls ↔ Store ↔ Board/MoveList/Toast 串起来。
   *
   * 两个关键行为：
   *   - 每次回到 IDLE 且轮到 AI（含双机对弈）就补一手 AI 着法，这样人类走子、
   *     重开、悔棋都不需要在各处单独触发。
   *   - onRestart 走 store.restart()，不重载页面，Worker 和状态都复用。
   */
  import { onMount } from 'svelte';
  import { GameStore, AIWorkerClient } from '@jschess/game';
  import type { GameEvent } from '@jschess/engine';
  import { WorkerTransport } from './lib/worker-transport';
  import { AudioPlayer } from './audio/audio-player';
  import Board from './lib/Board.svelte';
  import MoveList from './lib/MoveList.svelte';
  import Controls from './lib/Controls.svelte';
  import Toast from './lib/Toast.svelte';
  import StatusBar from './lib/StatusBar.svelte';
  import { COPY } from './copy';
  import ActionBar from './lib/ActionBar.svelte';

  let store = $state<GameStore | null>(null);
  let audio = $state<AudioPlayer | null>(null);
  /** 窄屏设置抽屉是否打开（桌面端由 CSS 忽略该状态）。 */
  let settingsOpen = $state(false);

  /** 同一回合最多向 AI 要几次，防止返回非法着法时无休止重试。 */
  const AI_MAX_ATTEMPTS = 3;

  onMount(() => {
    const transport = new WorkerTransport();
    const ai = new AIWorkerClient(transport);
    const s = new GameStore({ ai });
    store = s;
    audio = new AudioPlayer(s);

    // 回到 IDLE 且轮到 AI 就补一手。AI 返回非法着法时 store 会回滚到 IDLE
    // 并再次触发本回调，所以每回合有重试上限，否则就是死循环刷请求。
    let aiAttempts = 0;
    const off = s.subscribe((e: GameEvent) => {
      if (e.type === 'moveApplied') {
        aiAttempts = 0;
        return;
      }
      if (e.type !== 'stateChanged' || e.state !== 'idle') return;
      if (!s.shouldAIMove() || aiAttempts >= AI_MAX_ATTEMPTS) return;
      aiAttempts++;
      void s.triggerAIResponse().catch(() => {});
    });

    return () => {
      off();
      audio?.close();
      ai.close();
    };
  });

  // 抽屉打开时锁住页面滚动，避免背景跟着动。
  $effect(() => {
    document.body.classList.toggle('sheet-open', settingsOpen);
    return () => document.body.classList.remove('sheet-open');
  });

  function onRestart(): void {
    store?.restart();
  }
  function onToggleSound(on: boolean): void {
    audio?.setEnabled(on);
  }
</script>

<div id="game_root">
  <div id="game_title">{COPY.app.title}</div>

  {#if store}
    <StatusBar {store} />

    <div id="game_zone">
      <MoveList {store} />
      <Board {store} />
      <Controls
        {store}
        {onRestart}
        {onToggleSound}
        open={settingsOpen}
        onClose={() => (settingsOpen = false)}
      />
    </div>

    <ActionBar {store} {onRestart} onOpenSettings={() => (settingsOpen = true)} />

    <button
      type="button"
      class="sheet-backdrop"
      class:open={settingsOpen}
      aria-label={COPY.a11y.closeSettings}
      tabindex={settingsOpen ? 0 : -1}
      onclick={() => (settingsOpen = false)}
    ></button>

    <Toast {store} />
  {:else}
    <div class="loading">{COPY.app.loading}</div>
  {/if}
</div>
