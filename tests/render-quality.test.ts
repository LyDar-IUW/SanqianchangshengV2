import { describe, expect, it } from 'vitest';
import {
  LOW_END_TIER,
  NORMAL_TIER,
  chooseTier,
  degradeQuality,
  effectiveDpr,
  qualityTier,
  resetQualityTier,
  worldLayerScale,
} from '../src/ui/render-quality';

describe('HF-1 渲染档位与画布分辨率预算（render-quality）', () => {
  it('低核心数 / 低内存设备走低端档，其余走标准档', () => {
    expect(chooseTier({ hardwareConcurrency: 8, deviceMemory: 8 })).toBe(NORMAL_TIER);
    expect(chooseTier({})).toBe(NORMAL_TIER);
    expect(chooseTier({ hardwareConcurrency: 4, deviceMemory: 8 })).toBe(LOW_END_TIER);
    expect(chooseTier({ hardwareConcurrency: 8, deviceMemory: 4 })).toBe(LOW_END_TIER);
    expect(chooseTier({ hardwareConcurrency: 8, deviceMemory: 2 })).toBe(LOW_END_TIER);
  });

  it('主画布 DPR 受档位上限与像素总量预算双重约束', () => {
    /** 标准档：高 DPR 手机（393×851，DPR 2.75）压到 2 倍，后备像素不超过预算 */
    const normalDpr = effectiveDpr(393, 851, 2.75, NORMAL_TIER);
    expect(normalDpr).toBe(2);
    expect(393 * 851 * normalDpr * normalDpr).toBeLessThanOrEqual(NORMAL_TIER.maxCanvasPixels);

    /** 低端档：再压到 1.5 倍，且总像素不超过低端预算 */
    const lowDpr = effectiveDpr(393, 851, 2.75, LOW_END_TIER);
    expect(lowDpr).toBe(1.5);
    expect(393 * 851 * lowDpr * lowDpr).toBeLessThanOrEqual(LOW_END_TIER.maxCanvasPixels);

    /** 超大视口：预算低到 1 倍以下时保底 1 倍，不再无限拉高 */
    const big = effectiveDpr(2000, 1400, 3, LOW_END_TIER);
    expect(big).toBe(1);

    /** 普通桌面 1 倍屏保持原样，非法 DPR 回退到 1 */
    expect(effectiveDpr(1280, 800, 1, NORMAL_TIER)).toBe(1);
    expect(effectiveDpr(1280, 800, 0, NORMAL_TIER)).toBe(1);
    expect(effectiveDpr(1280, 800, Number.NaN, NORMAL_TIER)).toBe(1);
  });

  it('离屏世界底图按预算缩放：3200×2000 与 2000×3200 在低端档降至预算内', () => {
    for (const [w, h] of [
      [3200, 2000],
      [2000, 3200],
    ] as const) {
      const normalScale = worldLayerScale(w, h, NORMAL_TIER);
      const lowScale = worldLayerScale(w, h, LOW_END_TIER);
      expect(normalScale).toBeLessThan(1);
      expect(lowScale).toBeLessThan(normalScale);
      expect(w * h * normalScale * normalScale).toBeLessThanOrEqual(
        NORMAL_TIER.maxWorldPixels * 1.02,
      );
      expect(w * h * lowScale * lowScale).toBeLessThanOrEqual(LOW_END_TIER.maxWorldPixels * 1.02);
    }
    /** 小图不放大 */
    expect(worldLayerScale(800, 600, NORMAL_TIER)).toBe(1);
  });

  it('运行时降级只能从标准档降到低端档一次', () => {
    resetQualityTier(NORMAL_TIER);
    expect(qualityTier()).toBe(NORMAL_TIER);
    expect(degradeQuality()).toBe(true);
    expect(qualityTier()).toBe(LOW_END_TIER);
    expect(degradeQuality()).toBe(false);
    resetQualityTier(null);
  });
});
