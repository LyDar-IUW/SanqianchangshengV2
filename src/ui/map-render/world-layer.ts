import type { MapGraph, NodeProgress } from '../../core/map';
import { fade } from '../palette';
import { qualityTier, worldLayerScale } from '../render-quality';
import { drawCloud } from './clouds';
import type { LayoutResult } from './layout';
import { hash01 } from './noise';
import type { LandformSpec, Light, MapStyle } from './style';

/**
 * 世界底图层：远景、云海与地点地貌都画进一张离屏画布，
 * 只有在可见地点或探索状态变化时才重建，平时每帧只是一次贴图。
 * 灯火单独一层，画在昼夜色调之后，入夜依旧明亮。
 */

const TAU = Math.PI * 2;

export interface WorldLayer {
  key: string;
  terrain: HTMLCanvasElement;
  lights: HTMLCanvasElement;
}

let cached: WorldLayer | null = null;

function keyOf(
  style: MapStyle,
  map: MapGraph,
  layout: LayoutResult,
  progress: Record<string, NodeProgress>,
  seed: number,
): string {
  const parts: string[] = [];
  for (const id of Object.keys(map.nodes).sort()) {
    const state = progress[id];
    if (!state || state.explore === 'unknown') continue;
    parts.push(`${id}:${state.explore === 'known' ? 'k' : 'e'}`);
  }
  return `${style.id}|${seed}|${layout.width}x${layout.height}|${qualityTier().id}|${parts.join(',')}`;
}

/** 地貌尺寸随地点间距伸缩：密集处画小一些，稀疏处画大一些 */
function sizeOf(id: string, map: MapGraph, layout: LayoutResult): number {
  const at = layout.positions[id];
  if (!at) return 200;

  let nearest = Number.POSITIVE_INFINITY;
  for (const other of Object.keys(map.nodes)) {
    if (other === id) continue;
    const point = layout.positions[other];
    if (!point) continue;
    nearest = Math.min(nearest, Math.hypot(point.x - at.x, point.y - at.y));
  }

  if (!Number.isFinite(nearest)) return 260;
  return Math.min(340, Math.max(150, nearest * 0.8));
}

function drawLight(ctx: CanvasRenderingContext2D, light: Light): void {
  const radius = light.radius * 1.6;
  const glow = ctx.createRadialGradient(light.x, light.y, 0, light.x, light.y, radius);
  glow.addColorStop(0, fade(light.color, 0.9 * light.strength));
  glow.addColorStop(0.3, fade(light.color, 0.4 * light.strength));
  glow.addColorStop(1, fade(light.color, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(light.x, light.y, radius, 0, TAU);
  ctx.fill();

  ctx.fillStyle = fade('#fff8e0', Math.min(1, light.strength + 0.2));
  ctx.beginPath();
  ctx.arc(light.x, light.y, Math.min(3, Math.max(1.4, light.radius * 0.2)), 0, TAU);
  ctx.fill();
}

export function worldLayer(
  style: MapStyle,
  map: MapGraph,
  layout: LayoutResult,
  progress: Record<string, NodeProgress>,
  seed: number,
): WorldLayer {
  const key = keyOf(style, map, layout, progress, seed);
  if (cached && cached.key === key) return cached;

  /** 位图按渲染档位缩放：低端机限制离屏画布像素总量，绘制时仍用世界坐标 */
  const tier = qualityTier();
  // 标准档按世界 1:1 像素精度缓存地貌与建筑细节（放大不糊边）；低端档仍按内存预算缩放保稳
  const terrainScale = tier.id === 'normal' ? 1 : worldLayerScale(layout.width, layout.height, tier);
  const terrain = document.createElement('canvas');
  terrain.width = Math.max(1, Math.round(layout.width * terrainScale));
  terrain.height = Math.max(1, Math.round(layout.height * terrainScale));
  const ctx = terrain.getContext('2d');
  if (!ctx) throw new Error('无法创建地形缓存画布');
  ctx.scale(terrainScale, terrainScale);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  style.drawFar(ctx, layout.width, layout.height, seed);

  for (let i = 0; i < style.cloudCount; i++) {
    const x = hash01(i * 3 + 1, seed) * layout.width;
    const y = layout.height * (0.1 + hash01(i * 3 + 2, seed) * 0.82);
    const width = 320 + hash01(i * 3 + 3, seed) * 520;
    drawCloud(ctx, x, y, width, 0.22 + hash01(i * 5 + 7, seed) * 0.3, i, style.mist);
  }

  // 靠近镜头的后画：按 y 排序，上方的地点会被下方的山体压住山脚
  const specs: LandformSpec[] = [];
  for (const node of Object.values(map.nodes)) {
    const state = progress[node.id];
    const at = layout.positions[node.id];
    if (!state || state.explore === 'unknown' || !at) continue;
    specs.push({
      node,
      at,
      size: sizeOf(node.id, map, layout),
      seed: seed + Object.keys(map.nodes).indexOf(node.id) * 7919,
      explored: state.explore !== 'known',
    });
  }
  specs.sort((a, b) => a.at.y - b.at.y);

  const lights: Light[] = [];
  for (const spec of specs) lights.push(...style.drawLandform(ctx, spec));

  const lightCanvas = document.createElement('canvas');
  lightCanvas.width = Math.max(1, Math.ceil(layout.width * tier.lightScale));
  lightCanvas.height = Math.max(1, Math.ceil(layout.height * tier.lightScale));
  const lightCtx = lightCanvas.getContext('2d');
  if (lightCtx) {
    lightCtx.scale(tier.lightScale, tier.lightScale);
    for (const light of lights) drawLight(lightCtx, light);
  }

  cached = { key, terrain, lights: lightCanvas };
  return cached;
}
