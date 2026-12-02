<script lang="ts">
  /**
   * ResumeBanner — 发现未完成对局时的提示条。
   *
   * 手机切后台被回收、误刷新都会丢局，这里给一次「继续下」的机会。
   * 不做模态：棋盘已经渲染成开局局面，玩家可以先看清再决定。
   */
  import { COPY, fmt } from '../copy';

  const {
    plies,
    seats,
    onResume,
    onDiscard,
    onDismiss,
  }: {
    plies: number;
    seats: string;
    onResume: () => void;
    onDiscard: () => void;
    onDismiss: () => void;
  } = $props();
</script>

<div class="resume-banner" role="status">
  <div class="resume-text">
    <p class="resume-title">{COPY.resume.title}</p>
    <p class="resume-meta">{fmt(COPY.resume.meta, { plies, seats })}</p>
  </div>
  <div class="resume-actions">
    <button type="button" class="resume-primary" onclick={onResume}>{COPY.resume.resume}</button>
    <button type="button" class="resume-secondary" onclick={onDiscard}>{COPY.resume.fresh}</button>
    <button
      type="button"
      class="resume-close"
      aria-label={COPY.a11y.closeDialog}
      onclick={onDismiss}
    >
      ✕
    </button>
  </div>
</div>

<style>
  .resume-banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
    margin: 0 auto 8px;
    padding: 10px 12px;
    max-width: calc(521px * 1.37 + 16px);
    background: #fdf3f5;
    border: 1px solid #f2d3d9;
    border-radius: 12px;
  }

  .resume-text {
    min-width: 0;
  }

  .resume-title {
    margin: 0;
    font-size: 14px;
    font-weight: 500;
    color: #a8182f;
  }

  .resume-meta {
    margin: 2px 0 0;
    font-size: 12px;
    color: #96717a;
  }

  .resume-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .resume-actions button {
    font-family: inherit;
    font-size: 13px;
    cursor: pointer;
    touch-action: manipulation;
    border-radius: 8px;
    border: 0;
  }

  .resume-primary {
    padding: 7px 14px;
    color: #fff;
    background: #c41e3a;
  }

  .resume-secondary {
    padding: 7px 12px;
    color: #6b4a51;
    background: #fff;
    border: 1px solid #ecd4da;
  }

  .resume-close {
    width: 26px;
    height: 26px;
    line-height: 1;
    color: #a9888f;
    background: transparent;
  }

  @media (max-width: 900px) {
    .resume-banner {
      margin: 0 0 6px;
    }
  }
</style>
