/**
 * 渲染档位与画布分辨率预算（纯逻辑，无 DOM 依赖，便于单测）。
 *
 * 低端机 / 老旧安卓 WebView 上，2.75 倍 DPR 的主画布叠加 3200×2000 的世界底图缓存，
 * 很容易超出 GPU 纹理与 WebView 可分配画布内存，表现为地图只画出顶部一条、其余黑屏。
 * 这里统一限制主画布 DPR、后备像素总量与离屏世界层分辨率；运行时若发现单帧绘制过慢，
 * 还会自动降级到低端档位，保证任何设备都能把整张地图画出来。
 */

export interface DeviceHints {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  coarsePointer?: boolean;
}

export interface RenderTier {
  id: 'normal' | 'low';
  /** 单帧绘制耗时超过该值（毫秒）视为吃力，连续两帧触发自动降级 */
  slowFrameMs: number;
  /** 主画布 DPR 上限 */
  maxDpr: number;
  /** 主画布后备像素总量预算（CSS 宽 × CSS 高 × DPR²） */
  maxCanvasPixels: number;
  /** 世界底图缓存像素总量预算 */
  maxWorldPixels: number;
  /** 灯火层相对世界布局尺寸的缩放 */
  lightScale: number;
}

export const NORMAL_TIER: RenderTier = {
  id: 'normal',
  slowFrameMs: 140,
  maxDpr: 2,
  maxCanvasPixels: 4_000_000,
  maxWorldPixels: 2_800_000,
  lightScale: 0.4,
};

export const LOW_END_TIER: RenderTier = {
  id: 'low',
  slowFrameMs: 140,
  maxDpr: 1.5,
  maxCanvasPixels: 1_200_000,
  maxWorldPixels: 1_600_000,
  lightScale: 0.3,
};

/** 按设备规格初判档位：核心数或内存明显偏低时直接走低端档 */
export function chooseTier(hints: DeviceHints): RenderTier {
  const cores = hints.hardwareConcurrency;
  const memory = hints.deviceMemory;
  const lowCores = typeof cores === 'number' && cores > 0 && cores <= 4;
  const lowMemory = typeof memory === 'number' && memory > 0 && memory <= 4;
  return lowCores || lowMemory ? LOW_END_TIER : NORMAL_TIER;
}

/** 主画布实际使用的 DPR：不超过档位上限，也不超过后备像素总预算 */
export function effectiveDpr(
  cssWidth: number,
  cssHeight: number,
  deviceDpr: number,
  tier: RenderTier,
): number {
  const base = Number.isFinite(deviceDpr) && deviceDpr > 0 ? deviceDpr : 1;
  const area = Math.max(1, cssWidth * cssHeight);
  const budgetDpr = Math.sqrt(tier.maxCanvasPixels / area);
  const capped = Math.min(base, tier.maxDpr, budgetDpr);
  return Math.max(1, Math.round(capped * 100) / 100);
}

/** 离屏世界底图的绘制缩放：世界按布局尺寸绘制，位图按该比例存 */
export function worldLayerScale(width: number, height: number, tier: RenderTier): number {
  const area = Math.max(1, width * height);
  const limit = Math.sqrt(tier.maxWorldPixels / area);
  return Math.min(1, Math.max(0.25, Math.round(limit * 100) / 100));
}

let currentTier: RenderTier | null = null;

/** 当前运行档位（首次调用时按 navigator 规格判定，之后可被性能监测降级） */
export function qualityTier(): RenderTier {
  if (currentTier) return currentTier;
  const nav =
    typeof navigator === 'undefined'
      ? undefined
      : (navigator as Navigator & { deviceMemory?: number; hardwareConcurrency?: number });
  let coarsePointer = false;
  try {
    coarsePointer =
      typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches);
  } catch {
    coarsePointer = false;
  }
  const hints: DeviceHints = { coarsePointer };
  if (typeof nav?.hardwareConcurrency === 'number') {
    hints.hardwareConcurrency = nav.hardwareConcurrency;
  }
  if (typeof nav?.deviceMemory === 'number') {
    hints.deviceMemory = nav.deviceMemory;
  }
  currentTier = chooseTier(hints);
  return currentTier;
}

/** 运行时自动降级：把档位锁到低端档，返回是否发生了降级 */
export function degradeQuality(): boolean {
  if (qualityTier().id === 'low') return false;
  currentTier = LOW_END_TIER;
  return true;
}

/** 仅供测试重置缓存 */
export function resetQualityTier(tier: RenderTier | null = null): void {
  currentTier = tier;
}
