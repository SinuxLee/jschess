<script lang="ts">
  /**
   * ActionBar — 窄屏底部常驻操作栏：悔棋 / 重新开始 / 设置。
   * 拇指可达，不用滚动就能摸到；桌面端隐藏。
   */
  import type { GameStore } from '@jschess/game';
  import { COPY } from '../copy';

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

  $effect(() => {
    const off = store.subscribe(() => {
      snap = store.state;
    });
    return off;
  });
</script>

<div id="mobile_bar" class:hidden={snap.reviewing}>
  <button
    type="button"
    onclick={() => store.retract()}
    disabled={snap.plies === 0 || snap.phase !== 'IDLE' || snap.reviewing}
    title={snap.phase !== 'IDLE' ? COPY.toast.undoBlocked : undefined}
  >
    悔棋
  </button>
  <button type="button" class="primary" onclick={onRestart}>重新开始</button>
  <button type="button" onclick={onOpenSettings}>设置</button>
</div>

<style>
  #mobile_bar {
    display: none;
  }

  /* 复盘时整条收起：底部只留复盘控制，避免「悔棋」在只读态被误点 */
  #mobile_bar.hidden {
    display: none;
  }

  @media (max-width: 900px) {
    #mobile_bar {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 50;
      display: grid;
      grid-template-columns: 1fr 1.2fr 1fr;
      gap: 8px;
      padding: 8px 10px calc(8px + env(safe-area-inset-bottom, 0px));
      background: rgba(255, 255, 255, 0.96);
      border-top: 1px solid #eee;
      box-shadow: 0 -2px 12px rgba(0, 0, 0, 0.08);
      backdrop-filter: blur(6px);
    }
  }

  #mobile_bar button {
    padding: 12px 8px;
    font-size: 16px;
    font-family: inherit;
    color: #444;
    background: #f2f2f2;
    border-radius: 8px;
    cursor: pointer;
    touch-action: manipulation;
  }

  #mobile_bar button:disabled {
    color: #bbb;
    cursor: default;
  }

  #mobile_bar button.primary {
    color: #fff;
    background: #c41e3a;
    font-weight: 500;
  }
</style>
