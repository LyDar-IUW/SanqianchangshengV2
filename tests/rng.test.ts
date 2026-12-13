import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';

describe('随机数流', () => {
  it('同一种子与调用序列得到相同结果', () => {
    const a = Rng.create(12345);
    const b = Rng.create(12345);
    const seqA = Array.from({ length: 20 }, () => a.next('event'));
    const seqB = Array.from({ length: 20 }, () => b.next('event'));
    expect(seqA).toEqual(seqB);
  });

  it('不同种子得到不同结果', () => {
    const a = Rng.create(1);
    const b = Rng.create(2);
    const seqA = Array.from({ length: 20 }, () => a.next('event'));
    const seqB = Array.from({ length: 20 }, () => b.next('event'));
    expect(seqA).not.toEqual(seqB);
  });

  it('不同用途的流互不干扰', () => {
    const a = Rng.create(99);
    const b = Rng.create(99);
    for (let i = 0; i < 100; i++) a.next('decor');
    expect(a.next('event')).toBe(b.next('event'));
  });

  it('快照与恢复后可继续复现', () => {
    const a = Rng.create(2026);
    for (let i = 0; i < 10; i++) a.next('event');
    const b = new Rng(a.snapshot());
    const seqA = Array.from({ length: 10 }, () => a.next('event'));
    const seqB = Array.from({ length: 10 }, () => b.next('event'));
    expect(seqA).toEqual(seqB);
  });

  it('恢复后抽取不会修改传入的随机流状态', () => {
    const source = Rng.create(2026);
    source.next('event');
    source.next('craft');
    const saved = source.snapshot();
    const before = structuredClone(saved);
    const restored = new Rng(saved);
    restored.next('event');
    restored.next('craft');
    expect(saved).toEqual(before);
  });

  it('从同一份已有随机流状态建立的分支互不污染', () => {
    const source = Rng.create(2026);
    source.next('event');
    const saved = source.snapshot();
    const first = new Rng(saved);
    const second = new Rng(saved);
    const a = Array.from({ length: 10 }, () => first.next('event'));
    const b = Array.from({ length: 10 }, () => second.next('event'));
    expect(a).toEqual(b);
  });

  it('整数落在闭区间内', () => {
    const rng = Rng.create(1);
    for (let i = 0; i < 200; i++) {
      const value = rng.int('event', -3, 5);
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(-3);
      expect(value).toBeLessThanOrEqual(5);
    }
  });

  it('权重为 0 的项不会被抽中', () => {
    const rng = Rng.create(3);
    for (let i = 0; i < 100; i++) {
      expect([0, 2]).toContain(rng.weighted('event', [1, 0, 3]));
    }
  });

  it('从空数组抽取会抛错', () => {
    expect(() => Rng.create(1).pick('event', [])).toThrow();
  });

  it('权重总和为 0 会抛错', () => {
    expect(() => Rng.create(1).weighted('event', [0, 0])).toThrow();
  });
});
