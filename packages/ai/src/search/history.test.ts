import { describe, it, expect } from 'vitest';
import { HistoryTable } from './history';
import { KillerTable } from './killers';
import { TimeManager } from './time';

describe('HistoryTable', () => {
  it('add / get / decay / clear', () => {
    const h = new HistoryTable();
    const mv = 0x1234;
    h.add(mv, 4);
    expect(h.get(mv)).toBe(16);
    h.decay();
    expect(h.get(mv)).toBe(8);
    h.clear();
    expect(h.get(mv)).toBe(0);
  });

  it('红黑分开计数，互不干扰', () => {
    const h = new HistoryTable();
    const mv = 0x1234;
    h.add(mv, 3, 0);
    expect(h.get(mv, 0)).toBeGreaterThan(0);
    expect(h.get(mv, 1)).toBe(0);
  });

  it('深度过深时不会溢出成负数', () => {
    const h = new HistoryTable();
    for (let i = 0; i < 100; i++) h.add(0x1111, 30);
    expect(h.get(0x1111)).toBeGreaterThan(0);
  });
});

describe('KillerTable', () => {
  it('同一层同一方只留最近两个', () => {
    const k = new KillerTable(64);
    k.add(3, 0, 0x1111);
    k.add(3, 0, 0x2222);
    expect(k.first(3, 0)).toBe(0x2222);
    expect(k.second(3, 0)).toBe(0x1111);

    k.add(3, 0, 0x3333);
    expect(k.first(3, 0)).toBe(0x3333);
    expect(k.second(3, 0)).toBe(0x2222);
  });

  it('红黑两侧互不覆盖', () => {
    const k = new KillerTable(64);
    k.add(1, 0, 0xaaaa);
    k.add(1, 1, 0xbbbb);
    expect(k.first(1, 0)).toBe(0xaaaa);
    expect(k.first(1, 1)).toBe(0xbbbb);
  });

  it('重复添加同一个着法不会占两个位置', () => {
    const k = new KillerTable(64);
    k.add(2, 0, 0x1234);
    k.add(2, 0, 0x1234);
    expect(k.first(2, 0)).toBe(0x1234);
    expect(k.second(2, 0)).toBe(0);
  });

  it('超出层数会回绕，不会越界', () => {
    const k = new KillerTable(4);
    expect(() => k.add(999, 0, 0x1)).not.toThrow();
  });
});

describe('TimeManager', () => {
  it('不限时永远有时间、永不超时', () => {
    const t = new TimeManager();
    t.start(0, 1000);
    expect(t.expired(1e9)).toBe(false);
    expect(t.hasRoomForNext(1e9)).toBe(true);
  });

  it('硬截止按预算 1.15 倍触发', () => {
    const t = new TimeManager();
    t.start(1000, 0);
    expect(t.expired(1100)).toBe(false);
    expect(t.expired(1150)).toBe(true);
  });

  it('剩余不足 1/4 预算就不再开新层', () => {
    const t = new TimeManager();
    t.start(1000, 0);
    expect(t.hasRoomForNext(600)).toBe(true);
    expect(t.hasRoomForNext(760)).toBe(false);
    expect(t.hasRoomForNext(900)).toBe(false);
  });

  it('elapsedMs 从 start 起算', () => {
    const t = new TimeManager();
    t.start(100);
    expect(t.elapsedMs).toBeGreaterThanOrEqual(0);
  });
});
