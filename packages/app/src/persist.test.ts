import { describe, it, expect, beforeEach } from 'vitest';
import {
  loadSettings,
  saveSettings,
  loadGame,
  saveGame,
  clearGame,
  loadGuideSeen,
  saveGuideSeen,
  clearGuideSeen,
  type SavedGame,
} from './persist';

const NOW = 1_700_000_000_000;

function game(over: Partial<SavedGame> = {}): SavedGame {
  return {
    startFen: 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1',
    history: [0x8393, 0x5534],
    mode: 0,
    handicap: 0,
    level: 1,
    updatedAt: NOW,
    ...over,
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe('settings', () => {
  it('写入后能读回', () => {
    saveSettings({ mode: 3, handicap: 2, level: 2, animated: false, sound: false });
    expect(loadSettings()).toEqual({
      mode: 3,
      handicap: 2,
      level: 2,
      animated: false,
      sound: false,
    });
  });

  it('没有存档时返回 null', () => {
    expect(loadSettings()).toBeNull();
  });

  it('字段非法时当作没有存档，不抛错', () => {
    localStorage.setItem('jschess:settings', JSON.stringify({ mode: 9, handicap: 0, level: 0 }));
    expect(loadSettings()).toBeNull();
  });

  it('坏 JSON 不会把应用弄挂', () => {
    localStorage.setItem('jschess:settings', '{oops');
    expect(loadSettings()).toBeNull();
  });
});

describe('game', () => {
  it('写入后能读回', () => {
    saveGame(game());
    const loaded = loadGame(NOW + 1000);
    expect(loaded?.history).toHaveLength(2);
    expect(loaded?.mode).toBe(0);
  });

  it('超过 7 天视为过期', () => {
    saveGame(game());
    expect(loadGame(NOW + 7 * 24 * 3600 * 1000 + 1)).toBeNull();
  });

  it('不到两步不提示续局', () => {
    saveGame(game({ history: [0x8393] }));
    expect(loadGame(NOW)).toBeNull();
  });

  it('history 里的脏数据会被过滤', () => {
    saveGame(game({ history: [0x8393, 0x5534, -1, 0, 12.5, 'x' as unknown as number] }));
    expect(loadGame(NOW)?.history).toEqual([0x8393, 0x5534]);
  });

  it('clearGame 之后读不到', () => {
    saveGame(game());
    clearGame();
    expect(loadGame(NOW)).toBeNull();
  });

  it('缺字段的旧格式当作没有存档', () => {
    localStorage.setItem('jschess:game', JSON.stringify({ mode: 0 }));
    expect(loadGame(NOW)).toBeNull();
  });
});

describe('guide', () => {
  it('默认没看过', () => {
    expect(loadGuideSeen()).toBe(false);
  });

  it('标记后读得到，清掉又回到没看过', () => {
    saveGuideSeen();
    expect(loadGuideSeen()).toBe(true);
    clearGuideSeen();
    expect(loadGuideSeen()).toBe(false);
  });

  it('脏数据当作没看过，不会挡住启动', () => {
    localStorage.setItem('jschess:guide', '{oops');
    expect(loadGuideSeen()).toBe(false);
    localStorage.setItem('jschess:guide', JSON.stringify({ seen: 'yes' }));
    expect(loadGuideSeen()).toBe(false);
  });
});
