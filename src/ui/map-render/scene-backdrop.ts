import { artUrl } from '../art';
import { qualityTier, type RenderTier } from '../render-quality';
import type { Ambience } from './ambience';

/**
 * 主地图场景底层叠加（Phase 2）：
 * - 在代码绘制的天空渐变之上叠一层主场景位图（离屏预合成「等比铺满 + 半透明墨色蒙版」），
 *   再画月轮/星辰、世界地貌缓存与标签，保证地点标记与文字可读。
 * - 严格按渲染档位控制：低端档（qualityTier().id === 'low'）直接关闭，保护 HF-1 低端渲染预算。
 * - 离屏缓存单份复用，尺寸受独立像素预算约束；缺图、加载中或坏图静默回退纯代码天空渐变。
 */

/** 离屏合成画布的独立像素预算上限（不随 DPR 无限放大） */
export const SCENE_BACKDROP_MAX_PIXELS = 1_500_000;

/** 是否允许绘制主地图场景底层：低端档关闭；无映射路径关闭 */
export function sceneBackdropEnabled(
  tierId: RenderTier['id'],
  src: string | null | undefined,
): src is string {
  return tierId !== 'low' && typeof src === 'string' && src.length > 0;
}

/** 计算离屏合成画布尺寸：取视口 CSS 尺寸 × DPR，并压到像素预算以内 */
export function backdropCanvasSize(
  viewWidth: number,
  viewHeight: number,
  dpr: number,
): { width: number; height: number } {
  const rawW = Math.max(1, Math.round(Math.max(1, viewWidth) * Math.max(1, dpr)));
  const rawH = Math.max(1, Math.round(Math.max(1, viewHeight) * Math.max(1, dpr)));
  const area = rawW * rawH;
  if (area <= SCENE_BACKDROP_MAX_PIXELS) return { width: rawW, height: rawH };
  const ratio = Math.sqrt(SCENE_BACKDROP_MAX_PIXELS / area);
  return {
    width: Math.max(1, Math.floor(rawW * ratio)),
    height: Math.max(1, Math.floor(rawH * ratio)),
  };
}

type ImageEntry = {
  status: 'loading' | 'ready' | 'error';
  image: HTMLImageElement;
};

const images = new Map<string, ImageEntry>();
/** 单份离屏缓存：尺寸或图源变化时整体替换，避免累积多张全屏画布 */
let composite: { key: string; canvas: HTMLCanvasElement } | null = null;
let lastDrawn = false;

function ensureImage(url: string): ImageEntry | null {
  const existing = images.get(url);
  if (existing) return existing;
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;

  const image = new Image();
  const entry: ImageEntry = { status: 'loading', image };
  image.decoding = 'async';
  image.addEventListener('load', () => {
    entry.status = 'ready';
  });
  image.addEventListener('error', () => {
    entry.status = 'error';
    if (composite && composite.key.startsWith(`${url}|`)) composite = null;
  });
  images.set(url, entry);
  image.src = url;
  return entry;
}

function compositeCanvas(
  entry: ImageEntry,
  url: string,
  width: number,
  height: number,
): HTMLCanvasElement | null {
  const key = `${url}|${width}x${height}`;
  if (composite && composite.key === key) return composite.canvas;

  const image = entry.image;
  if (!image.naturalWidth || !image.naturalHeight) return null;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  /** 等比 cover 铺满，居中裁切 */
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const drawW = image.naturalWidth * scale;
  const drawH = image.naturalHeight * scale;
  ctx.drawImage(image, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);

  /** 半透明墨色蒙版：底部更重，避免地貌边缘、地点文字与底部按钮区被背景抢视觉 */
  const veil = ctx.createLinearGradient(0, 0, 0, height);
  veil.addColorStop(0, 'rgba(18, 32, 44, 0.22)');
  veil.addColorStop(0.55, 'rgba(18, 32, 44, 0.34)');
  veil.addColorStop(1, 'rgba(12, 22, 34, 0.58)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, width, height);

  composite = { key, canvas };
  return canvas;
}

export function drawSceneBackdrop(
  ctx: CanvasRenderingContext2D,
  src: string | null | undefined,
  ambience: Ambience,
  viewWidth: number,
  viewHeight: number,
): boolean {
  const tierId = qualityTier().id;
  if (!sceneBackdropEnabled(tierId, src)) {
    lastDrawn = false;
    return false;
  }

  const entry = ensureImage(artUrl(src));
  if (!entry || entry.status !== 'ready') {
    lastDrawn = false;
    return false;
  }

  const dpr = ctx.getTransform().a || 1;
  const { width, height } = backdropCanvasSize(viewWidth, viewHeight, dpr);
  const canvas = compositeCanvas(entry, artUrl(src), width, height);
  if (!canvas) {
    lastDrawn = false;
    return false;
  }

  /** 白昼透出更多场景，入夜压低透明度让夜色天空与星辰占主导；底色仍是 drawSky，夜间无需额外重绘 */
  ctx.save();
  ctx.globalAlpha = 0.36 + 0.26 * Math.min(1, Math.max(0, ambience.dayness));
  ctx.drawImage(canvas, 0, 0, viewWidth, viewHeight);
  ctx.restore();
  lastDrawn = true;
  return true;
}

/** 供无头走查（仅 DEV window.__sanqian）读取底层叠加状态 */
export function sceneBackdropDebug(src: string | null | undefined): {
  src: string | null;
  tierId: RenderTier['id'];
  enabled: boolean;
  status: 'none' | 'loading' | 'ready' | 'error';
  drawn: boolean;
  budgetPixels: number;
} {
  const enabled = sceneBackdropEnabled(qualityTier().id, src);
  const entry = src ? images.get(artUrl(src)) : undefined;
  return {
    src: src ?? null,
    tierId: qualityTier().id,
    enabled,
    status: entry ? entry.status : 'none',
    drawn: enabled && lastDrawn,
    budgetPixels: SCENE_BACKDROP_MAX_PIXELS,
  };
}
