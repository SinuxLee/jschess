<script lang="ts">
  /**
   * MoveList — 着法记录。列表直接读 store 的中文记谱，选中某项即把局面回退到该步之后。
   *
   * 不再自己维护一份数组：悔棋、跳步、恢复存档都只改 store，列表跟着快照走，
   * 避免两处状态不一致。
   */
  import type { GameStore } from '@jschess/game';
  import { COPY, fmt } from '../copy';

  const { store }: { store: GameStore } = $props();

  let snap = $state(store.state);

  // 窄屏默认收起成一行摘要，点开才展开列表。
  let winW = $state(typeof window === 'undefined' ? 1280 : window.innerWidth);
  const narrow = $derived(winW <= 900);
  let expanded = $state(false);

  $effect(() => {
    const off = store.subscribe(() => {
      snap = store.state;
    });
    return off;
  });

  /** 首项是开局占位；红方带回合号，黑方缩进对齐。 */
  const rows = $derived.by(() => {
    const list: string[] = [COPY.moves.empty];
    snap.notations.forEach((text, i) => {
      const ply = i + 1;
      list.push(ply % 2 === 1 ? `${(ply + 1) / 2}. ${text}` : `      ${text}`);
    });
    return list;
  });

  const selectedIndex = $derived(snap.plies);

  function onSelectChange(event: Event) {
    const target = event.target as HTMLSelectElement;
    // Option 下标 N 对应走了 N 步之后的局面（0 = 开局）
    if (target.selectedIndex !== store.state.plies) {
      store.jumpToPly(target.selectedIndex);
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
      {fmt(COPY.moves.summary, { current: selectedIndex, total: rows.length - 1 })}
    </span>
    <span class="summary-toggle">{expanded ? COPY.moves.collapse : COPY.moves.expand}</span>
  </button>

  <div class="label label--desktop">步骤</div>
  <select
    id="selMoveList"
    size={narrow ? undefined : 7}
    value={selectedIndex}
    onchange={onSelectChange}
  >
    {#each rows as text, i (i)}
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
