<!--
  Board.svelte — 521×577 的坐标系。
  内部一律按 521×577 计算，外层卡片尺寸变化时用 scale 把它等比缩放到
  可用空间内（最大 1.37，超过只是浪费像素、放大还会糊）。

  棋子按 key 渲染成列表，Svelte 才会在动画帧之间复用同一个 <img>
  ——走子动画靠平移该元素实现，每帧重新 key 会导致位置跳变。

  翻转：人类执黑（computer === 0）时从黑方视角渲染。squares 的读写始终
  用引擎坐标系，只有显示层过 flipSq。
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { GameStore } from '@jschess/game';
  import {
    Position,
    fromFen,
    isChecked,
    makeCoord,
    getX,
    getY,
    flipSq,
    makeMove,
    moveSrc,
    moveDst,
    sideTag,
    outcomeWinner,
    type GameEvent,
  } from '@jschess/engine';
  import { moveDuration, easeInOutCubic, moveLift, prefersReducedMotion } from './move-animation';

  const BOARD_W = 521;
  const BOARD_H = 577;
  const CELL = 57;
  const LEFT = (BOARD_W - CELL * 9) >> 1; // 4
  const TOP = (BOARD_H - CELL * 10) >> 1; // 3
  const THINK = 32;
  const THINK_LEFT = (BOARD_W - THINK) >> 1; // 244
  const THINK_TOP = (BOARD_H - THINK) >> 1; // 272
  /** 将死抖动：总时长与摆动次数。 */
  const MATE_MS = 520;
  const MATE_SWINGS = 3;
  /** 抖动幅度上限（521×577 坐标系里的像素）。 */
  const MATE_AMPLITUDE = 9;
  /** 卡片内边距，与 app.css 的 #game_board padding 保持一致。 */
  const CARD_PAD = 8;
  /** 放大上限：素材是 gif，再大就开始糊。 */
  const MAX_SCALE = 1.37;

  const { store }: { store: GameStore } = $props();

  /** 棋盘卡片，尺寸由 CSS（flex / aspect-ratio）决定，这里只读它。 */
  let cardEl = $state<HTMLDivElement | null>(null);
  let scale = $state(1);

  function fitBoard(): void {
    if (!cardEl) return;
    const w = cardEl.clientWidth - CARD_PAD * 2;
    const h = cardEl.clientHeight - CARD_PAD * 2;
    if (w <= 0 || h <= 0) return;
    const next = Math.min(w / BOARD_W, h / BOARD_H, MAX_SCALE);
    // 三位小数足够，避免亚像素抖动引起的反复重排。
    scale = Math.max(0.2, Math.floor(next * 1000) / 1000);
  }

  onMount(() => {
    fitBoard();
    const ro = new ResizeObserver(fitBoard);
    if (cardEl) ro.observe(cardEl);
    return () => ro.disconnect();
  });

  let fen = $state(store.state.fen);
  let computer = $state(store.state.computer);
  let animated = $state(store.state.animated);
  let phase = $state(store.state.phase);
  let sqSelected = $state(0);
  let lastMotion = $state(0);
  /**
   * 正在播放动画的格子（引擎坐标）。位移用 translate 施加，不动 left/top，
   * 避免每帧触发布局；偏移量是相对「棋子已落位」的位置往回推的。
   */
  let animSq = $state<number | null>(null);
  let animOffsetX = $state(0);
  let animOffsetY = $state(0);
  let animScale = $state(1);
  let animZ = $state(0);
  /** 动画代号：新动画一起就作废旧动画的循环，避免两条时间轴抢同一组偏移量。 */
  let animToken = 0;
  /** 最近一次走子动画的 Promise，将死抖动要等它落位之后再开始。 */
  let moveAnim: Promise<void> = Promise.resolve();
  /** When non-null, swap piece at this sq to the mated-king sprite. */
  let mateSq = $state<number | null>(null);
  let mateSide = $state<'r' | 'b'>('r');

  $effect(() => {
    const off = store.subscribe((e: GameEvent) => onEvent(e));
    return off;
  });

  async function onEvent(e: GameEvent): Promise<void> {
    if (e.type === 'stateChanged') {
      phase = store.state.phase;
      computer = store.state.computer;
      animated = store.state.animated;
      return;
    }
    if (
      e.type === 'restart' ||
      e.type === 'retract' ||
      e.type === 'restored' ||
      e.type === 'review'
    ) {
      fen = store.state.fen;
      sqSelected = 0;
      lastMotion = 0;
      // 作废进行中的动画，否则它会在新局面上继续写偏移量
      animToken++;
      resetAnim();
      // 复盘翻到别的局面时，终局那颗「败将」贴图不该跟着换位置
      if (e.type === 'review') mateSq = null;
      return;
    }
    if (e.type === 'moveApplied') {
      // 先落位再插动画：offset 从「已落位的终点」往回推到起点，动画跑完自然接上。
      // 这样状态永远是最新的，连续两步（双机对弈）也不会因为旧的 await 而滞后。
      const src = moveSrc(e.mv);
      const dst = moveDst(e.mv);
      fen = store.state.fen;
      lastMotion = e.mv;
      sqSelected = 0;
      if (animated && !prefersReducedMotion()) {
        moveAnim = runMoveAnimation(src, dst);
      }
      return;
    }
    if (e.type === 'gameOver') {
      // 和棋不做将死动画；分胜负时把败方将/帅闪一下
      const winner = outcomeWinner(e.outcome);
      if (winner === null) return;
      const pos = new Position();
      fromFen(pos, store.state.fen, isChecked);
      const sideToMate = (winner === 0 ? 1 : 0) as 0 | 1;
      const tag = sideTag(sideToMate);
      let found = 0;
      for (let y = 3; y <= 12; y++) {
        for (let x = 3; x <= 11; x++) {
          const sq = makeCoord(x, y);
          if ((pos.squares[sq] ?? 0) === tag) {
            found = sq;
            break;
          }
        }
        if (found !== 0) break;
      }
      if (animated && found !== 0 && !prefersReducedMotion()) {
        await moveAnim;
        await runMateAnimation(found, sideToMate === 0 ? 'r' : 'b');
      }
    }
  }

  /**
   * 走子动画：棋子已渲染在终点，从起点位置滑入。
   *
   * 用 rAF 时间轴而不是固定步数 + setTimeout：帧率不同（60/120Hz）时快慢一致，
   * 也能吃到浏览器合成的 transform，不触发每帧重排。
   */
  async function runMoveAnimation(src: number, dst: number): Promise<void> {
    const dSrc = display(src);
    const dDst = display(dst);
    const fromX = uiX(dSrc) - uiX(dDst);
    const fromY = uiY(dSrc) - uiY(dDst);
    const dist = Math.max(Math.abs(getX(dDst) - getX(dSrc)), Math.abs(getY(dDst) - getY(dSrc)));
    const duration = moveDuration(dist);

    const token = ++animToken;
    animSq = dst;
    animZ = 256;

    const start = performance.now();
    for (;;) {
      const t = Math.min(1, (performance.now() - start) / duration);
      const eased = easeInOutCubic(t);
      animOffsetX = fromX * (1 - eased);
      animOffsetY = fromY * (1 - eased);
      animScale = 1 + moveLift(eased);
      if (t >= 1) break;
      await nextFrame();
      if (token !== animToken) return; // 被新动画接管，交给它收尾
    }
    resetAnim();
  }

  /** 终局抖动：败方将/帅左右摆几下，幅度随时间衰减。 */
  async function runMateAnimation(sq: number, side: 'r' | 'b'): Promise<void> {
    const token = ++animToken;
    animSq = sq;
    animZ = 256;

    const start = performance.now();
    for (;;) {
      const t = Math.min(1, (performance.now() - start) / MATE_MS);
      const decay = (1 - t) * MATE_AMPLITUDE;
      animOffsetX = Math.sin(t * Math.PI * 2 * MATE_SWINGS) * decay;
      if (t >= 1) break;
      await nextFrame();
      if (token !== animToken) return;
    }
    resetAnim();
    mateSq = display(sq);
    mateSide = side;
  }

  function resetAnim(): void {
    animOffsetX = 0;
    animOffsetY = 0;
    animScale = 1;
    animZ = 0;
    animSq = null;
  }

  /** 下一帧；没有 rAF 的环境（jsdom 非可视模式）退回定时器。 */
  function nextFrame(): Promise<void> {
    return new Promise((resolve) => {
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
      else setTimeout(resolve, 16);
    });
  }

  function display(sq: number): number {
    return computer === 0 ? flipSq(sq) : sq;
  }

  function uiX(dSq: number): number {
    return LEFT + (getX(dSq) - 3) * CELL;
  }
  function uiY(dSq: number): number {
    return TOP + (getY(dSq) - 3) * CELL;
  }

  const pos = $derived.by(() => {
    const p = new Position();
    fromFen(p, fen, isChecked);
    return p;
  });

  const boardSquares = $derived.by(() => {
    const cells: Array<{
      sq: number;
      pc: number;
      x: number;
      y: number;
      highlighted: boolean;
    }> = [];
    const motionSrc = lastMotion !== 0 ? moveSrc(lastMotion) : -1;
    const motionDst = lastMotion !== 0 ? moveDst(lastMotion) : -1;
    for (let y = 3; y <= 12; y++) {
      for (let x = 3; x <= 11; x++) {
        const sq = makeCoord(x, y);
        const dSq = display(sq);
        cells.push({
          sq,
          pc: pos.squares[sq] ?? 0,
          x: uiX(dSq),
          y: uiY(dSq),
          highlighted: sq === sqSelected || sq === motionSrc || sq === motionDst,
        });
      }
    }
    return cells;
  });

  function pieceImgUrl(pc: number, sq: number): string {
    if (sq === mateSq) return `/jschess/images/${mateSide}km.gif`;
    if (pc === 0) return `/jschess/images/oo.gif`;
    const side = pc >= 16 ? 'b' : 'r';
    const types = ['k', 'a', 'b', 'n', 'r', 'c', 'p'];
    return `/jschess/images/${side}${types[pc & 7]}.gif`;
  }

  async function onCellClick(sq: number): Promise<void> {
    if (phase !== 'IDLE' || store.isOver) return;
    // Dual-AI or it is computer's turn — humans may not interact.
    if (computer === 2) return;
    if (computer === pos.sdPlayer) return;

    const pc = pos.squares[sq] ?? 0;
    const selfTag = sideTag(pos.sdPlayer);
    const isOwnPiece = pc !== 0 && (pc & selfTag) !== 0;

    if (sqSelected === 0) {
      if (!isOwnPiece) return;
      sqSelected = sq;
      store.select(sq);
      return;
    }
    if (sqSelected === sq) {
      sqSelected = 0;
      return;
    }
    if (isOwnPiece) {
      sqSelected = sq;
      store.select(sq);
      return;
    }
    const mv = makeMove(sqSelected, sq);
    const ok = await store.applyHumanMove(mv);
    if (!ok) return;
    sqSelected = 0;
  }

  const showThink = $derived(phase === 'THINKING');

  /** 被将军一方的将/帅所在格；0 表示没人被将。 */
  const checkSq = $derived.by(() => {
    if (!pos.inCheck()) return 0;
    const tag = sideTag(pos.sdPlayer as 0 | 1);
    for (let y = 3; y <= 12; y++) {
      for (let x = 3; x <= 11; x++) {
        const sq = makeCoord(x, y);
        if ((pos.squares[sq] ?? 0) === tag) return sq;
      }
    }
    return 0;
  });
</script>

<div id="game_board" bind:this={cardEl}>
  <div
    class="board-fit"
    style:width="{Math.round(BOARD_W * scale)}px"
    style:height="{Math.round(BOARD_H * scale)}px"
  >
    <div id="container" style:transform="scale({scale})">
      <img class="board-bg" src="/jschess/images/board.jpg" alt="board" />
      {#each boardSquares as cell (cell.sq)}
        {@const isAnim = animSq === cell.sq}
        <button
          class="cell"
          class:highlighted={cell.highlighted}
          class:moving={isAnim}
          class:in-check={cell.sq === checkSq}
          style:left="{cell.x}px"
          style:top="{cell.y}px"
          style:transform={isAnim
            ? `translate3d(${animOffsetX.toFixed(2)}px, ${animOffsetY.toFixed(2)}px, 0) scale(${animScale.toFixed(3)})`
            : undefined}
          style:z-index={isAnim ? animZ : 0}
          aria-label="cell-{cell.sq}"
          onclick={() => onCellClick(cell.sq)}
        >
          <img src={pieceImgUrl(cell.pc, cell.sq)} alt="piece" />
        </button>
      {/each}
      {#if showThink}
        <img
          class="thinking"
          src="/jschess/images/thinking.gif"
          alt="thinking"
          style:left="{THINK_LEFT}px"
          style:top="{THINK_TOP}px"
        />
      {/if}
    </div>
  </div>
</div>

<style>
  /* 只负责给缩放后的棋盘留出布局尺寸，视觉缩放交给 #container 的 transform。 */
  .board-fit {
    position: relative;
  }
  .board-bg {
    position: absolute;
    left: 0;
    top: 0;
    width: 521px;
    height: 577px;
    pointer-events: none;
  }
  .cell {
    position: absolute;
    width: 57px;
    height: 57px;
    background: transparent;
    border: 0;
    padding: 0;
    cursor: pointer;
  }
  .cell img {
    width: 57px;
    height: 57px;
    display: block;
  }
  /* 被将军：将/帅外面套一圈脉冲红环，走神回来也能一眼看到 */
  .cell.in-check::after {
    content: '';
    position: absolute;
    inset: 2px;
    border-radius: 50%;
    border: 3px solid #c41e3a;
    pointer-events: none;
    animation: check-ring 1.2s ease-out 2;
  }

  @keyframes check-ring {
    0% {
      opacity: 0.9;
      transform: scale(0.82);
    }
    70% {
      opacity: 0;
      transform: scale(1.15);
    }
    100% {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .cell.in-check::after {
      animation: none;
      opacity: 0.8;
    }
  }

  /* 移动中的棋子抬起来：投影让「在动」这件事一眼看得出来 */
  .cell.moving {
    will-change: transform;
  }
  .cell.moving img {
    filter: drop-shadow(0 6px 6px rgba(0, 0, 0, 0.32));
  }
  .cell.highlighted img {
    background-image: url('/jschess/images/oos.gif');
    background-size: 57px 57px;
  }
  .thinking {
    position: absolute;
    width: 32px;
    height: 32px;
    pointer-events: none;
  }
</style>
