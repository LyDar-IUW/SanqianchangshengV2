import { describe, expect, it } from 'vitest';
import { backgroundDays, offlineDays, yearsOf } from '../src/core/clock';

describe('时间换算', () => {
  it('背景推进按倍速档缩放', () => {
    expect(backgroundDays(4, 1)).toBe(1);
    expect(backgroundDays(4, 4)).toBe(4);
    expect(backgroundDays(4, 16)).toBe(16);
  });

  it('在线 1× 挂机 1 小时约 2.5 修仙年', () => {
    expect(yearsOf(backgroundDays(3600, 1))).toBeCloseTo(2.5);
  });

  it('在线 16× 挂机 1 小时约 40 修仙年', () => {
    expect(yearsOf(backgroundDays(3600, 16))).toBeCloseTo(40);
  });

  it('离线封顶 12 小时约 30 修仙年', () => {
    expect(offlineDays(12 * 3600)).toBe(10800);
    expect(yearsOf(offlineDays(12 * 3600))).toBeCloseTo(30);
  });

  it('超过封顶的离线时长被截断', () => {
    expect(offlineDays(100 * 3600)).toBe(offlineDays(12 * 3600));
  });

  it('非法耗时按 0 处理', () => {
    expect(offlineDays(-5)).toBe(0);
    expect(offlineDays(Number.NaN)).toBe(0);
    expect(backgroundDays(Number.POSITIVE_INFINITY, 1)).toBe(0);
  });
});
