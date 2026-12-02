<script lang="ts">
  /**
   * MoveList — 着法记录。<select size="7"> 列出每一步半回合，
   * 选中某项即通过 store.jumpToPly() 把局面回退到该步之后。
   */
  import type { GameStore } from '@jschess/game';
  import { COPY, fmt } from '../copy';
  import type { GameEvent } from '@jschess/engine';
  import { moveToIccs } from '@jschess/engine';

  const { store }: { store: GameStore } = $props();

  /** 每项是一步棋的显示文本，moves[0] 是开局占位。 */
  let moves = $state<string[]>([COPY.moves.empty]);
  let selectedIndex = $state(0);

  // 窄屏默认收起成一行摘要，点开才展开列表。
  let winW = $state(typeof window === 'undefined' ? 1280 : window.innerWidth);
  const narrow = $derived(winW <= 900);
  let expanded = $state(false);

  /** 显示成 "12. H2E2"：n 为落子后的步数。 */
  function formatMoveText(mv: number, n: number): string {
    return `${n}. ${moveToIccs(mv).toUpperCase()}`;
  }

  $effect(() => {
    const off = store.subscribe((e: GameEvent) => {
      if (e.type === 'restart') {
        moves = [COPY.moves.empty];
        selectedIndex = 0;
        return;
      }
      if (e.type === 'retract') {
        // 截断到剩余步数（+1 是开局占位）。
        moves = moves.slice(0, e.plies + 1);
        selectedIndex = moves.length - 1;
        return;
      }
      if (e.type === 'moveApplied') {
        moves = [...moves, formatMoveText(e.mv, store.state.plies)];
        selectedIndex = moves.length - 1;
      }
    });
    return off;
  });

  function onSelectChange(event: Event) {
    const target = event.target as HTMLSelectElement;
    const idx = target.selectedIndex;
    // Option index N corresponds to board state after N plies (0 = start).
    if (idx !== store.state.plies) {
      store.jumpToPly(idx);
    }
  }
</script>

<svelte:window bind:innerWidth={winW} />

<div id="moves_container" class:expanded>
  <button
    type="button"
    class="moves-summary"
    aria-expanded={expanded}
    onclick={() => (expanded = !expanded)}
  >
    <span class="summary-title">{COPY.moves.title}</span>
    <span class="summary-meta">
      {fmt(COPY.moves.summary, { current: selectedIndex, total: moves.length - 1 })}
    </span>
    <span class="summary-toggle">{expanded ? COPY.moves.collapse : COPY.moves.expand}</span>
  </button>

  <div class="label label--desktop">步骤</div>
  <select
    id="selMoveList"
    size={narrow ? undefined : 7}
    bind:value={selectedIndex}
    onchange={onSelectChange}
  >
    {#each moves as text, i (i)}
      <option value={i}>{text}</option>
    {/each}
  </select>
</div>

<style>
  .moves-summary {
    display: none;
  }

  @media (max-width: 900px) {
    /* 收起态只留一行摘要，把棋盘下方的空间让出来 */
    .label--desktop {
      display: none;
    }

    .moves-summary {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 4px;
      font-size: 14px;
      font-family: inherit;
      color: #555;
      background: transparent;
      cursor: pointer;
      touch-action: manipulation;
    }

    .summary-title {
      font-weight: 600;
      color: #333;
    }

    .summary-meta {
      flex: 1;
      text-align: left;
      color: #888;
    }

    .summary-toggle {
      color: #c41e3a;
    }

    #moves_container:not(.expanded) #selMoveList {
      display: none;
    }

    #moves_container.expanded #selMoveList {
      height: auto;
      max-height: 40vh;
    }
  }
</style>
