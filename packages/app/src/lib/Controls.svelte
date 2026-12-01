<script lang="ts">
  /**
   * Controls — 右侧菜单卡片。
   *
   * 下拉框直接写回 GameStore 的 setter；「重新开始」走 App 传入的
   * onRestart，让 App 能在电脑先走时补上第一手 AI 着法。
   *
   * 模式/让子变化要连带重开（与旧版行为一致）；
   * 水平只影响 AI 思考时长；动画与音效是即时开关。
   */
  import type { GameStore, AIMode, Handicap, Level } from '@jschess/game';

  const {
    store,
    onRestart,
    onToggleSound,
  }: {
    store: GameStore;
    onRestart: () => void;
    onToggleSound: (on: boolean) => void;
  } = $props();

  // Initial values mirror the store's snapshot.
  let moveMode = $state<AIMode>(store.state.mode);
  let handicap = $state<Handicap>(store.state.handicap);
  let level = $state<Level>(store.state.level);
  let animated = $state(store.state.animated);
  let sound = $state(true);

  // mounted 之前的首个 effect 不算用户操作，避免挂载时就重开一局。
  let mounted = false;
  $effect(() => {
    void moveMode;
    void handicap;
    if (!mounted) {
      mounted = true;
      return;
    }
    // 用户改了模式或让子：写回 store 并重开。
    store.setMode(moveMode);
    store.setHandicap(handicap);
    onRestart();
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

  // Keep local UI in sync if some other code path changes store settings.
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
  }
  function retract(): void {
    store.retract();
  }
</script>

<div id="game_menu">
  <div class="field">
    <div class="label">谁先走</div>
    <select id="selMoveMode" size="4" bind:value={moveMode}>
      <option value={0}>我先走</option>
      <option value={1}>电脑先走</option>
      <option value={2}>不用电脑</option>
      <option value={3}>双机对弈</option>
    </select>
  </div>

  <div class="field">
    <div class="label">先走让子</div>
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
    <div class="label">电脑水平</div>
    <select id="selLevel" size="3" bind:value={level}>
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
