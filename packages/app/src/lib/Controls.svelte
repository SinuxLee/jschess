<script lang="ts">
  /**
   * Controls — 对局设置面板。
   * 桌面端是右侧卡片；窄屏（≤900px）变成底部抽屉，由 App 传入 open/onClose 控制。
   *
   * 所有选项即时写回 store，但**不自动重开**：改「谁先走/让子」后需要自己点
   * 重新开始才开新局。这样误触不会丢掉正在下的一盘棋。
   */
  import type { GameStore, AIMode, Handicap, Level } from '@jschess/game';

  const {
    store,
    onRestart,
    onToggleSound,
    open = false,
    onClose = () => {},
  }: {
    store: GameStore;
    onRestart: () => void;
    onToggleSound: (on: boolean) => void;
    open?: boolean;
    onClose?: () => void;
  } = $props();

  let moveMode = $state<AIMode>(store.state.mode);
  let handicap = $state<Handicap>(store.state.handicap);
  let level = $state<Level>(store.state.level);
  let animated = $state(store.state.animated);
  let sound = $state(true);

  // 窄屏用原生下拉代替 size 列表，省空间也不容易误触。
  let winW = $state(typeof window === 'undefined' ? 1280 : window.innerWidth);
  const narrow = $derived(winW <= 900);

  $effect(() => {
    store.setMode(moveMode);
  });
  $effect(() => {
    store.setHandicap(handicap);
  });
  $effect(() => {
    store.setLevel(level);
  });
  $effect(() => {
    store.setAnimated(animated);
  });
  $effect(() => {
    onToggleSound(sound);
  });

  // 设置被别处改动时同步 UI（例如悔棋后 store 回滚）。
  $effect(() => {
    const off = store.subscribe(() => {
      const s = store.state;
      if (moveMode !== s.mode) moveMode = s.mode;
      if (handicap !== s.handicap) handicap = s.handicap;
      if (level !== s.level) level = s.level;
      if (animated !== s.animated) animated = s.animated;
    });
    return off;
  });

  function restart(): void {
    onRestart();
    onClose();
  }
  function retract(): void {
    store.retract();
    onClose();
  }
</script>

<svelte:window bind:innerWidth={winW} />

<div
  id="game_menu"
  class:open
  role="dialog"
  aria-label="对局设置"
  aria-modal={open ? 'true' : undefined}
>
  <div class="sheet-head">
    <span class="sheet-title">对局设置</span>
    <button type="button" class="sheet-close" onclick={onClose} aria-label="关闭">✕</button>
  </div>

  <div class="field">
    <label class="label" for="selMoveMode">谁先走</label>
    <select id="selMoveMode" size={narrow ? undefined : 4} bind:value={moveMode}>
      <option value={0}>我先走</option>
      <option value={1}>电脑先走</option>
      <option value={2}>不用电脑</option>
      <option value={3}>双机对弈</option>
    </select>
    {#if narrow}
      <p class="hint">改完点「重新开始」开新局</p>
    {/if}
  </div>

  <div class="field">
    <label class="label" for="selHandicap">先走让子</label>
    <select id="selHandicap" bind:value={handicap}>
      <option value={0}>不让子</option>
      <option value={1}>让左马</option>
      <option value={2}>让双马</option>
      <option value={3}>让九子</option>
    </select>
  </div>

  <div class="field field--wide field--actions">
    <input type="button" class="button" value="重新开始" onclick={restart} />
    <input type="button" class="button" value="悔棋" onclick={retract} />
  </div>

  <div class="field">
    <label class="label" for="selLevel">电脑水平</label>
    <select id="selLevel" size={narrow ? undefined : 3} bind:value={level}>
      <option value={0}>入门</option>
      <option value={1}>业余</option>
      <option value={2}>专业</option>
    </select>
  </div>

  <div class="field">
    <div class="label">开关</div>
    <div class="checkbox-container">
      <input type="checkbox" id="chkAnimated" bind:checked={animated} />
      <label for="chkAnimated">动画效果</label>
    </div>
    <div class="checkbox-container">
      <input type="checkbox" id="chkSound" bind:checked={sound} />
      <label for="chkSound">音效</label>
    </div>
  </div>
</div>

<style>
  .sheet-head {
    display: none;
  }

  .hint {
    display: none;
  }

  @media (max-width: 900px) {
    .sheet-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 2px 8px;
      margin-bottom: 4px;
      border-bottom: 1px solid #eee;
    }

    .sheet-title {
      font-size: 16px;
      font-weight: 600;
      color: #333;
    }

    .sheet-close {
      width: 32px;
      height: 32px;
      font-size: 16px;
      color: #666;
      background: #f2f2f2;
      border-radius: 50%;
      cursor: pointer;
      touch-action: manipulation;
    }

    .hint {
      display: block;
      margin: -4px 0 10px;
      font-size: 12px;
      color: #999;
    }

    /* 抽屉里不再重复底部操作栏已有的按钮 */
    .field--actions {
      display: none;
    }
  }
</style>
