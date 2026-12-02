import { describe, it, expect } from 'vitest';
import { WAV, type WavId } from '@jschess/engine';
import { SOUND_URLS } from './sounds';

describe('SOUND_URLS', () => {
  it('覆盖 WAV 里的每一个音效', () => {
    const ids = Object.values(WAV) as WavId[];
    expect(Object.keys(SOUND_URLS).sort()).toEqual([...ids].sort());
  });

  it('每个地址都指向 wav 文件', () => {
    for (const url of Object.values(SOUND_URLS)) {
      expect(url).toMatch(/\.wav$/);
    }
  });

  it('胜负和棋用的是不同音效', () => {
    expect(SOUND_URLS[WAV.MATE]).not.toBe(SOUND_URLS[WAV.DRAW]);
    expect(SOUND_URLS[WAV.MATE]).not.toBe(SOUND_URLS[WAV.LOSS]);
  });
});
