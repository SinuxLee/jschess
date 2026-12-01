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

  let store = $state<GameStore | null>(null);
  let audio = $state<AudioPlayer | null>(null);

  onMount(() => {
    const transport = new WorkerTransport();
    const ai = new AIWorkerClient(transport);
    const s = new GameStore({ ai });
    store = s;
    audio = new AudioPlayer(s);

    // 回到 IDLE 且轮到 AI 就补一手；不等待结果，失败时 store 已自行回滚。
    const off = s.subscribe((e: GameEvent) => {
      if (e.type === 'stateChanged' && e.state === 'idle') {
        if (s.shouldAIMove()) {
          void s.triggerAIResponse();
        }
      }
    });

    return () => {
      off();
      audio?.close();
      ai.close();
    };
  });

  function onRestart(): void {
    store?.restart();
  }
  function onToggleSound(on: boolean): void {
    audio?.setEnabled(on);
  }
</script>

<div id="game_root">
  <div id="game_title">中国象棋</div>
  <div id="game_zone">
    {#if store}
      <MoveList {store} />
      <div id="game_board">
        <div id="container">
          <Board {store} />
        </div>
      </div>
      <Controls {store} {onRestart} {onToggleSound} />
      <Toast {store} />
    {:else}
      <div>Loading…</div>
    {/if}
  </div>
</div>
