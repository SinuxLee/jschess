<script lang="ts">
  /**
   * MoveList — 着法记录。<select size="7"> 列出每一步半回合，
   * 选中某项即通过 store.jumpToPly() 把局面回退到该步之后。
   */
  import type { GameStore } from '@jschess/game';
  import type { GameEvent } from '@jschess/engine';
  import { moveToIccs } from '@jschess/engine';

  const { store }: { store: GameStore } = $props();

  /** 每项是一步棋的显示文本，moves[0] 是开局占位。 */
  let moves = $state<string[]>(['=== 开始 ===']);
  let selectedIndex = $state(0);

  /** 显示成 "12. H2E2"：n 为落子后的步数。 */
  function formatMoveText(mv: number, n: number): string {
    return `${n}. ${moveToIccs(mv).toUpperCase()}`;
  }

  $effect(() => {
    const off = store.subscribe((e: GameEvent) => {
      if (e.type === 'restart') {
        moves = ['=== 开始 ==='];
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

<div id="moves_container">
  <div class="label">步骤</div>
  <select
    id="selMoveList"
    size="7"
    bind:value={selectedIndex}
    onchange={onSelectChange}
  >
    {#each moves as text, i (i)}
      <option value={i}>{text}</option>
    {/each}
  </select>
</div>
