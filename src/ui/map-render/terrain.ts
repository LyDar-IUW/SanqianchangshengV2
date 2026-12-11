import { PALETTE, fade, mix } from '../palette';
import type { Ambience } from './ambience';
import { backdrop } from './backdrop';

export interface TerrainOptions {
  seed: number;
  width: number;
  height: number;
  ambience: Ambience;
}

const STAR_COUNT = 260;
const RING_RADII = [0.24, 0.4, 0.56, 0.72];
const MANSIONS = 28;
const MOUNTAIN_LAYERS = 3;
const STEP = 12;
const PARTICLES = 46;

function hash01(index: number, seed: number): number {
  let h = Math.imul(index ^ seed, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 0x1_0000_0000;
}

function noise1d(x: number, seed: number): number {
  const left = Math.floor(x);
  const fraction = x - left;
  const a = hash01(left, seed);
  const b = hash01(left + 1, seed);
  const smooth = fraction * fraction * (3 - 2 * fraction);
  return a + (b - a) * smooth;
}

/** 天色：昼为月白宣纸过渡到雾青，夜为墨青过渡到深墨 */
function drawSky(ctx: CanvasRenderingContext2D, width: number, height: number, ambience: Ambience): void {
  const top = mix(PALETTE.sky, PALETTE.white, ambience.dayness);
  const bottom = mix(PALETTE.abyss, PALETTE.silver, ambience.dayness);

  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, top);
  sky.addColorStop(1, bottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
}

/** 星辰绕天极轮转；白昼时隐去 */
function drawStars(
  ctx: CanvasRenderingContext2D,
  seed: number,
  width: number,
  height: number,
  ambience: Ambience & { starVisibility?: number },
): void {
  const visibility = (1 - ambience.dayness) * (ambience.starVisibility ?? 1);
  if (visibility <= 0.02) return;

  const cx = width / 2;
  const cy = height / 2;
  const reach = Math.hypot(width, height) / 2;

  for (let i = 0; i < STAR_COUNT; i++) {
    const angle = hash01(i * 3 + 1, seed) * Math.PI * 2 + ambience.starAngle;
    const radius = Math.sqrt(hash01(i * 3 + 2, seed)) * reach;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    const size = 0.7 + hash01(i * 3 + 3, seed) * 1.6;
    const bright = (0.35 + hash01(i * 7 + 5, seed) * 0.55) * visibility;

    ctx.fillStyle = fade(PALETTE.white, bright);
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 20; i++) {
    const angle = hash01(i * 11 + 101, seed) * Math.PI * 2 + ambience.starAngle;
    const radius = Math.sqrt(hash01(i * 11 + 202, seed)) * reach;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;

    const glow = ctx.createRadialGradient(x, y, 0, x, y, 11);
    glow.addColorStop(0, fade(PALETTE.goldLight, 0.6 * visibility));
    glow.addColorStop(1, fade(PALETTE.goldLight, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = fade(PALETTE.white, visibility);
    ctx.beginPath();
    ctx.arc(x, y, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** 星轨环、罗盘刻度与二十八宿：夜间清晰，白昼淡去 */
function drawAstrolabe(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ambience: Ambience,
): void {
  const visibility = 0.25 + (1 - ambience.dayness) * 0.75;
  const cx = width / 2;
  const cy = height / 2;
  const outer = Math.min(width, height) * 0.47;

  ctx.lineWidth = 1;
  RING_RADII.forEach((ratio, index) => {
    ctx.strokeStyle = fade(PALETTE.silver, (0.32 - index * 0.05) * visibility);
    ctx.beginPath();
    ctx.arc(cx, cy, outer * ratio, 0, Math.PI * 2);
    ctx.stroke();
  });

  ctx.strokeStyle = fade(PALETTE.gold, 0.45 * visibility);
  for (let degree = 0; degree < 360; degree += 5) {
    const radian = ((degree + (ambience.starAngle * 180) / Math.PI) * Math.PI) / 180;
    const inner = outer * (degree % 30 === 0 ? 0.93 : 0.965);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(radian) * inner, cy + Math.sin(radian) * inner);
    ctx.lineTo(cx + Math.cos(radian) * outer, cy + Math.sin(radian) * outer);
    ctx.stroke();
  }

  for (let i = 0; i < MANSIONS; i++) {
    const radian = (i / MANSIONS) * Math.PI * 2 - Math.PI / 2 + ambience.starAngle;
    const x = cx + Math.cos(radian) * outer * 0.88;
    const y = cy + Math.sin(radian) * outer * 0.88;
    const major = i % 7 === 0;
    ctx.fillStyle = fade(major ? PALETTE.goldLight : PALETTE.silver, (major ? 0.9 : 0.6) * visibility);
    ctx.beginPath();
    ctx.arc(x, y, major ? 3.2 : 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** 远山：淡墨晕染，向下渐隐为留白 */
function drawMountains(
  ctx: CanvasRenderingContext2D,
  seed: number,
  width: number,
  height: number,
  ambience: Ambience,
): void {
  const body = mix(PALETTE.abyss, PALETTE.silver, ambience.dayness);
  const ridge = mix(PALETTE.silver, PALETTE.abyss, ambience.dayness);

  for (let layer = 0; layer < MOUNTAIN_LAYERS; layer++) {
    const baseY = height * (0.22 + 0.25 * layer);
    const amplitude = height * (0.13 - 0.02 * layer);
    const frequency = 0.004 + 0.0014 * layer;
    const layerSeed = seed + layer * 101;
    const fadeY = baseY + amplitude * 1.5;

    const points: { x: number; y: number }[] = [];
    for (let x = -STEP; x <= width + STEP; x += STEP) {
      const value =
        noise1d(x * frequency, layerSeed) * 0.65 + noise1d(x * frequency * 2.7, layerSeed + 7) * 0.35;
      points.push({ x, y: baseY - value * amplitude });
    }

    const gradient = ctx.createLinearGradient(0, baseY - amplitude, 0, fadeY);
    gradient.addColorStop(0, fade(body, 0.5 - layer * 0.1));
    gradient.addColorStop(1, fade(PALETTE.abyss, 0));

    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(points[0]?.x ?? 0, fadeY);
    for (const point of points) ctx.lineTo(point.x, point.y);
    ctx.lineTo(width + STEP, fadeY);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = fade(ridge, 0.55 - layer * 0.12);
    ctx.lineWidth = Math.max(1, 1.6 - layer * 0.2);
    ctx.beginPath();
    points.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.stroke();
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
        ctx.ellipse(x, y, size, size * 0.6, ambience.time * 0.6 + i, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 1: {
        const pulse = 0.35 + 0.35 * Math.sin(ambience.time * 1.6 + i);
        ctx.fillStyle = fade(PALETTE.goldLight, pulse);
        ctx.beginPath();
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 2:
        ctx.fillStyle = fade(PALETTE.silver, 0.7);
        ctx.beginPath();
        ctx.ellipse(x, y, size, size * 0.5, ambience.time * 0.9 + i, 0, Math.PI * 2);
        ctx.fill();
        break;
      default:
        ctx.fillStyle = fade(PALETTE.white, 0.85);
        ctx.beginPath();
        ctx.arc(x, y, size * 0.7, 0, Math.PI * 2);
        ctx.fill();
        break;
    }
  }
}

/** 昼夜与晨昏：在插画上叠加色调，不改变画面内容 */
function drawDayNightTint(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ambience: Ambience,
): void {
  const night = 1 - ambience.dayness;
  if (night > 0.02) {
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = `rgba(16, 26, 58, ${(night * 0.62).toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
  }

  const twilight = 1 - Math.abs(ambience.dayness - 0.5) * 2;
  if (twilight > 0.05) {
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = `rgba(236, 152, 84, ${(twilight * 0.32).toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.globalCompositeOperation = 'source-over';
}

/** 绘制世界底图；未载入时返回 false，由程序化天空接手 */
function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ambience: Ambience,
): boolean {
  const image = backdrop();
  if (!image) return false;

  const scale = Math.max(width / image.width, height / image.height);
  const drawWidth = image.width * scale;
  const drawHeight = image.height * scale;

  ctx.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
  drawDayNightTint(ctx, width, height, ambience);
  return true;
}

/**
 * 程序化水墨地形：纯装饰，不承载任何玩法数据。
 * 全部由带种子的噪声与固定几何生成，同一 seed 与尺寸下每次绘制结果一致；
 * 昼夜、星辰与季节只改变表现，不改变内容。
 */
export function drawTerrain(ctx: CanvasRenderingContext2D, options: TerrainOptions): void {
  const { seed, width, height, ambience } = options;

  if (drawBackdrop(ctx, width, height, ambience)) {
    drawStars(ctx, seed, width, height, { ...ambience, starVisibility: 0.35 });
    drawSeasonParticles(ctx, width, height, ambience);
    return;
  }

  drawSky(ctx, width, height, ambience);
  drawStars(ctx, seed, width, height, ambience);
  drawAstrolabe(ctx, width, height, ambience);
  drawMountains(ctx, seed, width, height, ambience);
  drawSeasonParticles(ctx, width, height, ambience);
}
