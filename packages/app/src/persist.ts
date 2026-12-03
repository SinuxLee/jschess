/**
 * 本地存档：对局设置与未完成的对局。
 *
 * 只碰 localStorage，所有读写都包在 try/catch 里——隐私模式、配额满、被禁用
 * 都不该让应用起不来。解析失败一律当作「没有存档」，避免旧版本数据把启动弄挂。
 */
import type { AIMode, Handicap, Level } from '@jschess/game';

const SETTINGS_KEY = 'jschess:settings';
const GAME_KEY = 'jschess:game';
const GUIDE_KEY = 'jschess:guide';

/** 存档超过这个时间就丢掉，免得半个月前的半局突然弹出来。 */
const GAME_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface SavedSettings {
  mode: AIMode;
  handicap: Handicap;
  level: Level;
  animated: boolean;
  sound: boolean;
}

export interface SavedGame {
  /** 本局起始 FEN（让子局不同）。 */
  startFen: string;
  /** 已走的着法，恢复时按顺序重放。 */
  history: number[];
  mode: AIMode;
  handicap: Handicap;
  level: Level;
  updatedAt: number;
}

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 隐私模式 / 配额满：丢了就算了，不影响对局
  }
}

function removeKey(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // 同上
  }
}

function isMode(v: unknown): v is AIMode {
  return v === 0 || v === 1 || v === 2 || v === 3;
}

function isHandicap(v: unknown): v is Handicap {
  return v === 0 || v === 1 || v === 2 || v === 3;
}

function isLevel(v: unknown): v is Level {
  return v === 0 || v === 1 || v === 2;
}

export function loadSettings(): SavedSettings | null {
  const raw = readJson(SETTINGS_KEY) as Partial<SavedSettings> | null;
  if (!raw) return null;
  if (!isMode(raw.mode) || !isHandicap(raw.handicap) || !isLevel(raw.level)) return null;
  return {
    mode: raw.mode,
    handicap: raw.handicap,
    level: raw.level,
    animated: raw.animated !== false,
    sound: raw.sound !== false,
  };
}

export function saveSettings(s: SavedSettings): void {
  writeJson(SETTINGS_KEY, s);
}

export function loadGame(now: number = Date.now()): SavedGame | null {
  const raw = readJson(GAME_KEY) as Partial<SavedGame> | null;
  if (!raw) return null;
  if (typeof raw.startFen !== 'string' || !Array.isArray(raw.history)) return null;
  if (!isMode(raw.mode) || !isHandicap(raw.handicap) || !isLevel(raw.level)) return null;
  if (typeof raw.updatedAt !== 'number' || now - raw.updatedAt > GAME_TTL_MS) return null;

  const history = raw.history.filter((mv): mv is number => Number.isInteger(mv) && mv > 0);
  if (history.length < 2) return null;
  return {
    startFen: raw.startFen,
    history,
    mode: raw.mode,
    handicap: raw.handicap,
    level: raw.level,
    updatedAt: raw.updatedAt,
  };
}

export function saveGame(g: SavedGame): void {
  writeJson(GAME_KEY, g);
}

export function clearGame(): void {
  removeKey(GAME_KEY);
}

/**
 * 新手引导是否已展示过。只认 `seen === true`，旧值或脏数据一律当作没看过
 * （宁可多教一次，也不要让新人对着棋盘猜怎么走）。
 */
export function loadGuideSeen(): boolean {
  const raw = readJson(GUIDE_KEY) as { seen?: unknown } | null;
  return raw?.seen === true;
}

/** 记下「引导已展示」。首屏渲染时就写，避免刷新后反复弹。 */
export function saveGuideSeen(): void {
  writeJson(GUIDE_KEY, { seen: true, at: Date.now() });
}

/** 清掉引导标记，仅测试与「重置」类操作使用。 */
export function clearGuideSeen(): void {
  removeKey(GUIDE_KEY);
}
