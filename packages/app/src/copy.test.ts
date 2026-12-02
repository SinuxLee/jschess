import { describe, it, expect } from 'vitest';
import {
  COPY,
  fmt,
  resultCopy,
  resultToast,
  illegalText,
  checkText,
  seatText,
  humanSideOf,
} from './copy';

describe('fmt', () => {
  it('填充一个变量', () => {
    expect(fmt('第 {plies} 步', { plies: 12 })).toBe('第 12 步');
  });

  it('同一变量出现多次都替换', () => {
    expect(fmt('{n}+{n}', { n: 3 })).toBe('3+3');
  });

  it('缺变量时保留占位符，不悄悄变成空串', () => {
    expect(fmt('第 {plies} 步', {})).toBe('第 {plies} 步');
  });

  it('没有占位符时原样返回', () => {
    expect(fmt('将军！', { plies: 1 })).toBe('将军！');
  });
});

describe('resultCopy', () => {
  it('人机：赢与输用第一人称', () => {
    const win = resultCopy(
      { kind: 'checkmate', winner: 0 },
      { humanSide: 0, plies: 42, hasAI: true },
    );
    expect(win.headline).toBe('你赢了');
    expect(win.reason).toBe('将死对方');
    expect(win.detail).toBe('将死对方 · 共 42 步');
    expect(win.secondaryText).toBe('换个难度');

    const lose = resultCopy(
      { kind: 'checkmate', winner: 1 },
      { humanSide: 0, plies: 7, hasAI: true },
    );
    expect(lose.headline).toBe('你输了');
    expect(lose.reason).toBe('被将死');
  });

  it('双人对弈：报红黑方胜，次要按钮换成换模式', () => {
    const r = resultCopy(
      { kind: 'stalemate', winner: 1 },
      { humanSide: null, plies: 60, hasAI: false },
    );
    expect(r.headline).toBe('黑方胜');
    expect(r.reason).toBe('红方困毙');
    expect(r.secondaryText).toBe('换个模式');
  });

  it('长将按「谁长将谁负」措辞', () => {
    const human = resultCopy(
      { kind: 'perpetual-check', winner: 1 },
      { humanSide: 0, plies: 88, hasAI: true },
    );
    expect(human.headline).toBe('你输了');
    expect(human.reason).toBe('你长将判负');
  });

  it('和棋不带胜负，原因固定为三次重复', () => {
    const r = resultCopy({ kind: 'repetition' }, { humanSide: null, plies: 100, hasAI: true });
    expect(r.headline).toBe('和棋');
    expect(r.reason).toBe('三次重复');
    expect(r.detail).toBe('三次重复 · 共 100 步');
  });

  it('主按钮固定为再来一局', () => {
    expect(
      resultCopy({ kind: 'repetition' }, { humanSide: null, plies: 0, hasAI: false }).primaryText,
    ).toBe('再来一局');
  });
});

describe('resultToast', () => {
  it('一句话给出结果与原因', () => {
    expect(
      resultToast({ kind: 'checkmate', winner: 0 }, { humanSide: 1, plies: 30, hasAI: true }),
    ).toBe('你输了 · 被将死');
  });
});

describe('illegalText', () => {
  it('三种来源各自有对应文案', () => {
    expect(illegalText('illegal move')).toBe(COPY.toast.illegalMove);
    expect(illegalText('self-check')).toBe(COPY.toast.illegalSelfCheck);
    expect(illegalText('ai returned illegal move')).toBe(COPY.toast.aiIllegal);
  });
});

describe('checkText', () => {
  it('双人局只报将军', () => {
    expect(checkText(0, null)).toBe('将军');
  });

  it('人机局分清谁被将军', () => {
    expect(checkText(0, 0)).toBe('你被将军');
    expect(checkText(1, 0)).toBe('对方被将军');
  });
});

describe('seatText', () => {
  it('按模式给出续局身份', () => {
    expect(seatText(0)).toBe('你执红');
    expect(seatText(1)).toBe('你执黑');
    expect(seatText(2)).toBe('双人对弈');
    expect(seatText(3)).toBe('双机对弈');
  });
});

describe('humanSideOf', () => {
  it('由 computer 推导人类执方', () => {
    expect(humanSideOf(0)).toBe(1);
    expect(humanSideOf(1)).toBe(0);
    expect(humanSideOf(-1)).toBeNull();
    expect(humanSideOf(2)).toBeNull();
  });
});
