<script lang="ts">
  /**
   * App — 顶层编排：持有 GameStore / AIWorkerClient / AudioPlayer 的生命周期，
   * 把 Controls ↔ Store ↔ Board/MoveList/Toast/ResultCard 串起来。
   *
   * 关键行为：
   *   - 每次回到 IDLE 且轮到 AI（含双机对弈）就补一手 AI 着法，这样人类走子、
   *     重开、悔棋、恢复存档都不需要在各处单独触发。
   *   - onRestart 走 store.restart()，不重载页面，Worker 和状态都复用。
   *   - 设置与未完成的对局存 localStorage，刷新后能接着下（见 persist.ts）。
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
  import ActionBar from './lib/ActionBar.svelte';
  import ResultCard from './lib/ResultCard.svelte';
  import ResumeBanner from './lib/ResumeBanner.svelte';
  import Guide from './lib/Guide.svelte';
  import ReviewBar from './lib/ReviewBar.svelte';
  import { COPY, seatText } from './copy';
  import {
    loadSettings,
    saveSettings,
    loadGame,
    saveGame,
    clearGame,
    loadGuideSeen,
    saveGuideSeen,
    type SavedGame,
  } from './persist';

  let store = $state<GameStore | null>(null);
  let audio = $state<AudioPlayer | null>(null);
  /** 窄屏设置抽屉是否打开（桌面端由 CSS 忽略该状态）。 */
  let settingsOpen = $state(false);
  let soundOn = $state(true);
  /** 读到的未完成对局；玩家处理前一直显示续局条。 */
  let resume = $state<SavedGame | null>(null);
  /** 新手引导步骤；0 = 不显示。 */
  let guideStep = $state<0 | 1 | 2 | 3>(0);

  /** 同一回合最多向 AI 要几次，防止返回非法着法时无休止重试。 */
  const AI_MAX_ATTEMPTS = 3;

  /** 设置变更后的落盘入口，由 Controls 回调；onMount 前是空操作。 */
  let persistSettings: () => void = () => {};

  onMount(() => {
    const settings = loadSettings();
    const savedGame = loadGame();

    const transport = new WorkerTransport();
    const ai = new AIWorkerClient(transport);
    const s = new GameStore({
      ai,
      // exactOptionalPropertyTypes：有值才放进去，别塞 undefined
      ...(settings
        ? {
            mode: settings.mode,
            level: settings.level,
            handicap: settings.handicap,
            animated: settings.animated,
          }
        : {}),
      ...(savedGame ? { initialFen: savedGame.startFen } : {}),
    });
    store = s;
    audio = new AudioPlayer(s);
    soundOn = settings?.sound ?? true;
    audio.setEnabled(soundOn);

    // 回到 IDLE 且轮到 AI 就补一手。AI 返回非法着法时 store 会回滚到 IDLE
    // 并再次触发本回调，所以每回合有重试上限，否则就是死循环刷请求。
    let aiAttempts = 0;
    const maybeAI = (): void => {
      if (!s.shouldAIMove() || aiAttempts >= AI_MAX_ATTEMPTS) return;
      aiAttempts++;
      void s.triggerAIResponse().catch(() => {});
    };

    const persist = (): void => {
      const snap = s.state;
      saveSettings({
        mode: snap.mode,
        handicap: snap.handicap,
        level: snap.level,
        animated: snap.animated,
        sound: soundOn,
      });
      if (snap.outcome === null && snap.plies >= 2) {
        saveGame({
          startFen: snap.startFen,
          history: [...snap.history],
          mode: snap.mode,
          handicap: snap.handicap,
          level: snap.level,
          updatedAt: Date.now(),
        });
      } else {
        clearGame();
      }
    };
    persistSettings = persist;

    // 新手引导：第一次进来、且没有待续的局，才教这三步。
    // 首屏就落「看过」标记，否则刷新一次又弹一遍。
    if (!savedGame && !loadGuideSeen()) {
      guideStep = 1;
      saveGuideSeen();
    }
    /** 第 2 步要确认人类真的选过子，否则 AI 的首手会把引导直接推到第 3 步。 */
    let guideArmed = false;

    const off = s.subscribe((e: GameEvent) => {
      if (e.type === 'select') {
        if (guideStep === 1) {
          guideStep = 2;
          guideArmed = true;
        }
        return;
      }
      if (e.type === 'moveApplied') {
        aiAttempts = 0;
        if (guideArmed) {
          guideStep = 3;
          guideArmed = false;
        }
        persist();
        return;
      }
      if (e.type === 'restart' || e.type === 'retract' || e.type === 'restored') {
        persist();
        // 悔棋/恢复存档后若轮到 AI（双机对弈），接着让它走
        if (e.type !== 'restart') maybeAI();
        return;
      }
      if (e.type === 'stateChanged' && e.state === 'idle') maybeAI();
    });

    if (savedGame) resume = savedGame;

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
    soundOn = on;
    audio?.setEnabled(on);
  }

  function resumeSaved(): void {
    const s = store;
    const game = resume;
    if (!s || !game) return;
    s.setMode(game.mode);
    s.setHandicap(game.handicap);
    s.setLevel(game.level);
    const applied = s.replay(game.history);
    resume = null;
    if (applied === 0) clearGame(); // 存档与当前版本不兼容，直接丢掉
  }

  function discardSaved(): void {
    clearGame();
    resume = null;
    store?.restart();
  }

  /** 「忽略」只收起提示，存档留着；走一步新棋就会被覆盖。 */
  function dismissResume(): void {
    resume = null;
  }

  /** 跳过或看完引导都收起来；「看过」的标记在首屏已经落了。 */
  function dismissGuide(): void {
    guideStep = 0;
  }
</script>

<div id="game_root">
  <div id="game_title">{COPY.app.title}</div>

  {#if store}
    {#if resume}
      <ResumeBanner
        plies={resume.history.length}
        seats={seatText(resume.mode)}
        onResume={resumeSaved}
        onDiscard={discardSaved}
        onDismiss={dismissResume}
      />
    {/if}

    {#if guideStep !== 0}
      <Guide step={guideStep} onSkip={dismissGuide} onDone={dismissGuide} />
    {/if}

    <ReviewBar {store} />

    <StatusBar {store} />

    <div id="game_zone">
      <MoveList {store} />
      <Board {store} />
      <Controls
        {store}
        {onRestart}
        {onToggleSound}
        {soundOn}
        onSettingsChange={() => persistSettings()}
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

    <ResultCard {store} {onRestart} onOpenSettings={() => (settingsOpen = true)} />
    <Toast {store} />
  {:else}
    <div class="loading">{COPY.app.loading}</div>
  {/if}
</div>
