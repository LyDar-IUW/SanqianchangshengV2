import type { MapGraph, NodeProgress } from '../../core/map';
import { PALETTE, fade, mix } from '../palette';
import type { Ambience } from './ambience';
import { drawCloud } from './clouds';
import type { LayoutResult } from './layout';
import { hash01 } from './noise';
import type { Camera } from './render';
import type { MapStyle } from './style';
import { worldLayer } from './world-layer';

/**
 * 世界底图：天空与星辰在屏幕空间绘制，地貌与云海在世界空间绘制。
 * 昼夜只改变色调与星辰，不改变画面内容；底图全部由代码绘制，不使用任何位图。
 */

const TAU = Math.PI * 2;
const STAR_COUNT = 260;
const PARTICLES = 46;
const NIGHT_SKY = ['#060c1a', '#0c1830', '#1a2e4e'] as const;

export interface TerrainOptions {
  style: MapStyle;
  map: MapGraph;
  layout: LayoutResult;
  progress: Record<string, NodeProgress>;
  seed: number;
  ambience: Ambience;
  camera: Camera;
  viewWidth: number;
  viewHeight: number;
}

/** 天色：白昼为参考图里的深蓝过渡到天青，入夜压成墨蓝，晨昏在海平线染一层暖色 */
function drawSky(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  style: MapStyle,
  ambience: Ambience,
): void {
  const twilight = 1 - Math.abs(ambience.dayness - 0.5) * 2;
  const sky = ctx.createLinearGradient(0, 0, 0, height);

  style.sky.forEach((day, index) => {
    const night = style.nightSky?.[index] ?? NIGHT_SKY[index] ?? '#1a2e4e';
    let color = mix(night, day, ambience.dayness);
    if (index === 2) color = mix(color, '#d98a5a', twilight * 0.35);
    sky.addColorStop(index / 2, color);
  });

  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
}

/** 月轮：只在夜间显形，随昼夜相位缓缓移动 */
function drawMoon(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ambience: Ambience,
): void {
  const night = 1 - ambience.dayness;
  if (night <= 0.05) return;

  const angle = ambience.dayPhase * TAU;
  const radius = Math.max(14, Math.min(width, height) * 0.045);
  const x = width * (0.78 + 0.06 * Math.cos(angle));
  const y = height * (0.19 + 0.03 * Math.sin(angle));

  const halo = ctx.createRadialGradient(x, y, radius * 0.6, x, y, radius * 4.2);
  halo.addColorStop(0, fade(PALETTE.white, 0.28 * night));
  halo.addColorStop(1, fade(PALETTE.white, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, radius * 4.2, 0, TAU);
  ctx.fill();

  ctx.fillStyle = fade('#f7f3e6', 0.92 * night);
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fill();
}

/** 星辰绕天极轮转；白昼时隐去 */
function drawStars(
  ctx: CanvasRenderingContext2D,
  seed: number,
  width: number,
  height: number,
  ambience: Ambience,
): void {
  const visibility = 1 - ambience.dayness;
  if (visibility <= 0.02) return;

  const cx = width / 2;
  const cy = height / 2;
  const reach = Math.hypot(width, height) / 2;

  for (let i = 0; i < STAR_COUNT; i++) {
    const angle = hash01(i * 3 + 1, seed) * TAU + ambience.starAngle;
    const radius = Math.sqrt(hash01(i * 3 + 2, seed)) * reach;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    const size = 0.7 + hash01(i * 3 + 3, seed) * 1.6;
    const bright = (0.35 + hash01(i * 7 + 5, seed) * 0.55) * visibility;

    ctx.fillStyle = fade(PALETTE.white, bright);
    ctx.beginPath();
    ctx.arc(x, y, size, 0, TAU);
    ctx.fill();
  }

  for (let i = 0; i < 20; i++) {
    const angle = hash01(i * 11 + 101, seed) * TAU + ambience.starAngle;
    const radius = Math.sqrt(hash01(i * 11 + 202, seed)) * reach;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;

    const glow = ctx.createRadialGradient(x, y, 0, x, y, 11);
    glow.addColorStop(0, fade(PALETTE.goldLight, 0.6 * visibility));
    glow.addColorStop(1, fade(PALETTE.goldLight, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, TAU);
    ctx.fill();

    ctx.fillStyle = fade(PALETTE.white, visibility);
    ctx.beginPath();
    ctx.arc(x, y, 1.8, 0, TAU);
    ctx.fill();
  }
}

/** 季节粒子：春为落英，夏为萤火，秋为落叶，冬为飞雪 */
function drawSeasonParticles(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ambience: Ambience,
): void {
  for (let i = 0; i < PARTICLES; i++) {
    const speed = 14 + hash01(i * 3 + 2, 77) * 26;
    const drift = hash01(i * 3 + 4, 77) - 0.5;
    const x = (((hash01(i * 3 + 1, 77) * width + ambience.time * drift * 20) % width) + width) % width;
    const y = (hash01(i * 3 + 3, 77) * height + ambience.time * speed) % height;
    const size = 1.4 + hash01(i * 3 + 5, 77) * 2.2;

    switch (ambience.season) {
      case 0:
        ctx.fillStyle = fade(PALETTE.white, 0.75);
        ctx.beginPath();
        ctx.ellipse(x, y, size, size * 0.6, ambience.time * 0.6 + i, 0, TAU);
        ctx.fill();
        break;
      case 1: {
        const pulse = 0.35 + 0.35 * Math.sin(ambience.time * 1.6 + i);
        ctx.fillStyle = fade(PALETTE.goldLight, pulse);
        ctx.beginPath();
        ctx.arc(x, y, size, 0, TAU);
        ctx.fill();
        break;
      }
      case 2:
        ctx.fillStyle = fade(PALETTE.silver, 0.7);
        ctx.beginPath();
        ctx.ellipse(x, y, size, size * 0.5, ambience.time * 0.9 + i, 0, TAU);
        ctx.fill();
        break;
      default:
        ctx.fillStyle = fade(PALETTE.white, 0.85);
        ctx.beginPath();
        ctx.arc(x, y, size * 0.7, 0, TAU);
        ctx.fill();
        break;
    }
  }
}

/** 晨昏：在整幅画面上叠一层暖光 */
function drawTwilight(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ambience: Ambience,
): void {
  const twilight = 1 - Math.abs(ambience.dayness - 0.5) * 2;
  if (twilight <= 0.05) return;

  ctx.globalCompositeOperation = 'soft-light';
  ctx.fillStyle = `rgba(236, 152, 84, ${(twilight * 0.3).toFixed(3)})`;
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';
}

/** 缓缓漂移的云团：给静态的云海加上流动感 */
function drawDriftClouds(
  ctx: CanvasRenderingContext2D,
  style: MapStyle,
  layout: LayoutResult,
  seed: number,
  ambience: Ambience,
): void {
  const span = layout.width + 800;
  for (let i = 0; i < style.driftCount; i++) {
    const speed = 6 + hash01(i * 5 + 1, seed) * 10;
    const x = ((hash01(i * 5 + 2, seed) * span + ambience.time * speed) % span) - 400;
    const y = layout.height * (0.1 + hash01(i * 5 + 3, seed) * 0.85);
    const width = 420 + hash01(i * 5 + 4, seed) * 520;
    drawCloud(ctx, x, y, width, 0.16 + hash01(i * 5 + 5, seed) * 0.2, i, style.mist);
  }
}

/**
 * 与主画布同尺寸的离屏画布：地貌先画在这里，再整体压上夜色。
 * 用 source-atop 只染地貌本身，天空与星辰不被二次压暗。
 */
let scratch: HTMLCanvasElement | null = null;

function scratchContext(
  ctx: CanvasRenderingContext2D,
  viewWidth: number,
  viewHeight: number,
): CanvasRenderingContext2D | null {
  const scale = ctx.getTransform().a || 1;
  const width = Math.max(1, Math.round(viewWidth * scale));
  const height = Math.max(1, Math.round(viewHeight * scale));

  if (!scratch) scratch = document.createElement('canvas');
  if (scratch.width !== width || scratch.height !== height) {
    scratch.width = width;
    scratch.height = height;
  }

  const sctx = scratch.getContext('2d');
  if (!sctx) return null;
  sctx.setTransform(1, 0, 0, 1, 0, 0);
  sctx.clearRect(0, 0, width, height);
  sctx.setTransform(scale, 0, 0, scale, 0, 0);
  return sctx;
}

function applyCamera(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  viewWidth: number,
  viewHeight: number,
): void {
  ctx.translate(viewWidth / 2, viewHeight / 2);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);
}

export function drawTerrain(ctx: CanvasRenderingContext2D, options: TerrainOptions): void {
  const { style, map, layout, progress, seed, ambience, camera, viewWidth, viewHeight } = options;
  const layer = worldLayer(style, map, layout, progress, seed);

  drawSky(ctx, viewWidth, viewHeight, style, ambience);
  if (style.moon) drawMoon(ctx, viewWidth, viewHeight, ambience);
  if (style.stars) drawStars(ctx, seed, viewWidth, viewHeight, ambience);

  const sctx = scratchContext(ctx, viewWidth, viewHeight);
  if (sctx) {
    sctx.save();
    applyCamera(sctx, camera, viewWidth, viewHeight);
    // 地图缩小时世界矩形会小于视口，云海必须裁在世界范围内，不能溢出到天空上
    sctx.beginPath();
    sctx.rect(0, 0, layout.width, layout.height);
    sctx.clip();
    sctx.drawImage(layer.terrain, 0, 0);
    drawDriftClouds(sctx, style, layout, seed, ambience);
    sctx.restore();

    const night = 1 - ambience.dayness;
    if (night > 0.02) {
      sctx.globalCompositeOperation = 'source-atop';
      sctx.fillStyle = `rgba(8, 16, 40, ${(night * 0.46).toFixed(3)})`;
      sctx.fillRect(0, 0, viewWidth, viewHeight);
      sctx.globalCompositeOperation = 'source-over';
    }

    if (scratch) ctx.drawImage(scratch, 0, 0, viewWidth, viewHeight);
  }

  drawTwilight(ctx, viewWidth, viewHeight, ambience);

  ctx.save();
  applyCamera(ctx, camera, viewWidth, viewHeight);
  ctx.drawImage(layer.lights, 0, 0, layout.width, layout.height);
  ctx.restore();

  drawSeasonParticles(ctx, viewWidth, viewHeight, ambience);
}
