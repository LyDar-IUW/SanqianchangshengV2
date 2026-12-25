import { effectiveDpr, qualityTier } from './render-quality';

export interface CanvasFit {
  cssWidth: number;
  cssHeight: number;
  dpr: number;
  /** 后备分辨率或 DPR 是否发生变化（变化时画布会被清空并需要重绘） */
  changed: boolean;
}

/**
 * 按当前 CSS 尺寸与设备像素比重设画布后备分辨率。
 * 尺寸本身交给 CSS 控制：若在此写死内联宽高，画布会与容器尺寸互相锁定，视口变化后无法恢复。
 * DPR 受渲染档位与像素预算约束，避免高 DPR 低端机画布过大导致渲染失败。
 */
export function fitCanvas(canvas: HTMLCanvasElement): CanvasFit {
  const cssWidth = Math.max(1, canvas.clientWidth);
  const cssHeight = Math.max(1, canvas.clientHeight);
  const tier = qualityTier();
  const dpr = effectiveDpr(cssWidth, cssHeight, window.devicePixelRatio || 1, tier);

  const width = Math.max(1, Math.round(cssWidth * dpr));
  const height = Math.max(1, Math.round(cssHeight * dpr));
  const changed = canvas.width !== width || canvas.height !== height;
  if (changed) {
    canvas.width = width;
    canvas.height = height;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D 画布上下文不可用');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  return { cssWidth, cssHeight, dpr, changed };
}
