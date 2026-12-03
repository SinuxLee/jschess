/**
 * 面向玩家的文案，单一来源。
 *
 * 约定：
 * 1. 组件不写死中文句子；新增或调整文案只改这里，并同步更新 `docs/UX-COPY.md`。
 * 2. 带变量的句子用 `{name}` 占位，经 `fmt()` 渲染。占位符缺变量时原样保留，
 *    宁可露出 `{plies}` 也不要把空串塞给玩家。
 * 3. 标了 `TODO(待实现)` 的键对应还没落地的改动，接线时直接取用即可。
 * 4. 旧有标签（谁先走 / 不让子 / 入门 …）仍留在组件里，改动它们时再迁进来，
 *    避免同一句文案出现两处来源。
 */
import type { GameOutcome, IllegalReason } from '@jschess/engine';

/** 用变量填充 `{name}` 占位符；缺失的变量保持原样，便于测试与排查。 */
export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => {
    const value = vars[key];
    return value === undefined ? whole : String(value);
  });
}

export const COPY = {
  app: {
    title: '中国象棋',
    loading: '加载中…',
    loadFailed: '加载失败，刷新试试',
  },

  /** 顶部状态条（≤900px 可见）。 */
  status: {
    turnRed: '红方走',
    turnBlack: '黑方走',
    ply: '第 {plies} 步',
    thinking: 'AI 思考中…',
    /** TODO(待实现)：难度越高思考越久，给个预期比转圈更让人安心。 */
    thinkingEta: 'AI 思考中… 约 {sec} 秒',
    check: '将军',
    checkYou: '你被将军',
    checkOther: '对方被将军',
  },

  /** 居中浮层提示。 */
  toast: {
    check: '将军！',
    illegalMove: '这步不能走',
    illegalSelfCheck: '不能送将',
    aiIllegal: 'AI 出错了，请重新走一步',
    /** TODO(待实现)：悔棋连退两步时说明一下，否则玩家会以为丢了一步。 */
    undoTwoPlies: '已退回你上一步之前',
    undoReopened: '已回到终局前，可以接着下',
    undoNothing: '还没有可悔的棋',
    undoBlocked: 'AI 正在思考，稍等',
  },

  /** 终局结算卡。 */
  result: {
    dialogLabel: '对局结果',
    win: '你赢了',
    lose: '你输了',
    draw: '和棋',
    redWins: '红方胜',
    blackWins: '黑方胜',
    detail: '{reason} · 共 {plies} 步',
    primary: '再来一局',
    /** AI 参与的对局→换难度；纯双人→换模式。 */
    secondaryWithAI: '换个难度',
    secondaryTwoPlayer: '换个模式',
    /** 第三入口：终局后回看。 */
    review: '看复盘',
  },

  /** 复盘（终局后回看）。 */
  review: {
    tag: '复盘',
    prev: '上一步',
    next: '下一步',
    play: '自动播放',
    pause: '暂停',
    exit: '退出复盘',
    /** 游标位置，如 `12/42 步`。 */
    progress: '{current}/{total} 步',
  },

  /** 断点续局。 */
  resume: {
    title: '有一局没下完',
    /** {plies} 步 · {seats}（你执红 / 你执黑 / 双人对弈 / 双机对弈）。 */
    meta: '第 {plies} 步 · {seats}',
    seatsRed: '你执红',
    seatsBlack: '你执黑',
    seatsTwoPlayer: '双人对弈',
    seatsDualAI: '双机对弈',
    resume: '继续下',
    fresh: '重新开局',
    dismiss: '忽略',
  },

  /** 棋谱卡。 */
  moves: {
    title: '棋谱',
    empty: '开局',
    summary: '第 {current} 步 · 共 {total} 步',
    expand: '展开',
    collapse: '收起',
  },

  /** 新建对局前的引导（首次进入，≤3 步，随时可跳过）。 */
  guide: {
    step1: '点一下你要走的棋子',
    step2: '再点它要去的交叉点',
    step3: '走成了。想换对手，打开「设置」',
    skip: '跳过',
    next: '知道了',
  },

  /** 无障碍标签。 */
  a11y: {
    closeSettings: '关闭设置',
    closeDialog: '关闭',
    openSettings: '打开对局设置',
    undo: '悔棋',
    restart: '重新开始',
    thinking: 'AI 正在思考',
    checkOnKing: '将帅被将军',
  },
} as const;

export interface ResultCopyOptions {
  /** 人类执哪一方；纯双人 / 双机对弈传 null。 */
  humanSide: 0 | 1 | null;
  /** 总步数（半回合数）。 */
  plies: number;
  /** 对局里是否有 AI（决定次要按钮是「换个难度」还是「换个模式」）。 */
  hasAI: boolean;
}

export interface ResultCopy {
  headline: string;
  /** 终局原因，单独给出来方便浮层只取一句话。 */
  reason: string;
  detail: string;
  primaryText: string;
  secondaryText: string;
}

const SIDE_NAME = ['红方', '黑方'] as const;

/** 终局原因的措辞：按「我赢 / 我输 / 无立场」三种视角给不同说法。 */
function reasonText(outcome: GameOutcome, humanSide: 0 | 1 | null): string {
  if (outcome.kind === 'repetition') return '三次重复';
  const winner = outcome.winner;
  const loser = SIDE_NAME[winner === 0 ? 1 : 0];
  const iWon = humanSide !== null && winner === humanSide;

  switch (outcome.kind) {
    case 'checkmate':
      if (humanSide === null) return `${loser}被将死`;
      return iWon ? '将死对方' : '被将死';
    case 'stalemate':
      if (humanSide === null) return `${loser}困毙`;
      return iWon ? '对方无子可走（困毙）' : '你已无子可走（困毙）';
    case 'perpetual-check':
      if (humanSide === null) return `${loser}长将判负`;
      return iWon ? '对方长将判负' : '你长将判负';
  }
}

/** 终局结算卡的全部文案，含标题、说明与两个按钮。 */
export function resultCopy(outcome: GameOutcome, opts: ResultCopyOptions): ResultCopy {
  const { humanSide, plies, hasAI } = opts;

  let headline: string;
  if (outcome.kind === 'repetition') {
    headline = COPY.result.draw;
  } else if (humanSide === null) {
    headline = outcome.winner === 0 ? COPY.result.redWins : COPY.result.blackWins;
  } else {
    headline = outcome.winner === humanSide ? COPY.result.win : COPY.result.lose;
  }

  const reason = reasonText(outcome, humanSide);
  return {
    headline,
    reason,
    detail: fmt(COPY.result.detail, { reason, plies }),
    primaryText: COPY.result.primary,
    secondaryText: hasAI ? COPY.result.secondaryWithAI : COPY.result.secondaryTwoPlayer,
  };
}

/** 人类执哪一方；纯双人 / 双机对弈返回 null。`computer` 取自 store.state。 */
export function humanSideOf(computer: -1 | 0 | 1 | 2): 0 | 1 | null {
  if (computer === 0) return 1;
  if (computer === 1) return 0;
  return null;
}

/** 非法着法提示：玩家走错和 AI 出错要说不同的话。 */
export function illegalText(reason: IllegalReason): string {
  switch (reason) {
    case 'illegal move':
      return COPY.toast.illegalMove;
    case 'self-check':
      return COPY.toast.illegalSelfCheck;
    case 'ai returned illegal move':
      return COPY.toast.aiIllegal;
  }
}

/** 将军提示：人机对局要分清「谁被将军」，双人对局只报「将军」。 */
export function checkText(sideToMove: 0 | 1, humanSide: 0 | 1 | null): string {
  if (humanSide === null) return COPY.status.check;
  return sideToMove === humanSide ? COPY.status.checkYou : COPY.status.checkOther;
}

/** 续局提示的身份描述。 */
export function seatText(mode: number): string {
  switch (mode) {
    case 0:
      return COPY.resume.seatsRed;
    case 1:
      return COPY.resume.seatsBlack;
    case 2:
      return COPY.resume.seatsTwoPlayer;
    default:
      return COPY.resume.seatsDualAI;
  }
}
