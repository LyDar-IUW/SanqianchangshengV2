import { PALETTE } from '../palette';

export interface TerrainOptions {
  seed: number;
  width: number;
  height: number;
}

const STAR_COUNT = 260;
const RING_RADII = [0.24, 0.4, 0.56, 0.72];
const MANSIONS = 28;
const MOUNTAIN_LAYERS = 3;
const STEP = 12;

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

function drawNightSky(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, PALETTE.indigo);
  sky.addColorStop(1, PALETTE.nightDeep);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
}

function drawStars(ctx: CanvasRenderingContext2D, seed: number, width: number, height: number): void {
  for (let i = 0; i < STAR_COUNT; i++) {
    const x = hash01(i * 3 + 1, seed) * width;
    const y = hash01(i * 3 + 2, seed) * height;
    const size = 0.6 + hash01(i * 3 + 3, seed) * 1.5;
    const alpha = 0.2 + hash01(i * 7 + 5, seed) * 0.55;
    ctx.fillStyle = `rgba(216, 222, 238, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 14; i++) {
    const x = hash01(i * 11 + 101, seed) * width;
    const y = hash01(i * 11 + 202, seed) * height;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 9);
    glow.addColorStop(0, 'rgba(143, 166, 217, 0.55)');
    glow.addColorStop(1, 'rgba(143, 166, 217, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = PALETTE.starWhite;
    ctx.beginPath();
    ctx.arc(x, y, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** 星轨环、罗盘刻度与二十八宿：以世界中心为圆心，纯装饰 */
function drawAstrolabe(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const cx = width / 2;
  const cy = height / 2;
  const outer = Math.min(width, height) * 0.47;

  ctx.lineWidth = 1;
  RING_RADII.forEach((ratio, index) => {
    ctx.strokeStyle = `rgba(143, 166, 217, ${(0.2 - index * 0.03).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(cx, cy, outer * ratio, 0, Math.PI * 2);
    ctx.stroke();
  });

  ctx.strokeStyle = 'rgba(201, 162, 39, 0.38)';
  for (let degree = 0; degree < 360; degree += 5) {
    const radian = (degree * Math.PI) / 180;
    const inner = outer * (degree % 30 === 0 ? 0.93 : 0.965);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(radian) * inner, cy + Math.sin(radian) * inner);
    ctx.lineTo(cx + Math.cos(radian) * outer, cy + Math.sin(radian) * outer);
    ctx.stroke();
  }

  for (let i = 0; i < MANSIONS; i++) {
    const radian = (i / MANSIONS) * Math.PI * 2 - Math.PI / 2;
    const x = cx + Math.cos(radian) * outer * 0.88;
    const y = cy + Math.sin(radian) * outer * 0.88;
    const major = i % 7 === 0;
    ctx.fillStyle = major ? 'rgba(201, 162, 39, 0.85)' : 'rgba(143, 166, 217, 0.6)';
    ctx.beginPath();
    ctx.arc(x, y, major ? 3.2 : 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** 远山剪影：靛青山体向下渐隐，山脊用鎏金勾边表现冷夜轮廓光 */
function drawMountains(ctx: CanvasRenderingContext2D, seed: number, width: number, height: number): void {
  for (let layer = 0; layer < MOUNTAIN_LAYERS; layer++) {
    const baseY = height * (0.22 + 0.25 * layer);
    const amplitude = height * (0.13 - 0.02 * layer);
    const frequency = 0.004 + 0.0014 * layer;
    const layerSeed = seed + layer * 101;
    const fadeY = baseY + amplitude * 1.5;

    const ridge: { x: number; y: number }[] = [];
    for (let x = -STEP; x <= width + STEP; x += STEP) {
      const value =
        noise1d(x * frequency, layerSeed) * 0.65 + noise1d(x * frequency * 2.7, layerSeed + 7) * 0.35;
      ridge.push({ x, y: baseY - value * amplitude });
    }

    const body = ctx.createLinearGradient(0, baseY - amplitude, 0, fadeY);
    body.addColorStop(0, 'rgba(10, 18, 48, 0.92)');
    body.addColorStop(0.55, 'rgba(14, 20, 32, 0.78)');
    body.addColorStop(1, 'rgba(14, 20, 32, 0)');

    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(ridge[0]?.x ?? 0, fadeY);
    for (const point of ridge) ctx.lineTo(point.x, point.y);
    ctx.lineTo(width + STEP, fadeY);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = `rgba(201, 162, 39, ${(0.55 - layer * 0.13).toFixed(3)})`;
    ctx.lineWidth = Math.max(0.9, 1.5 - layer * 0.2);
    ctx.beginPath();
    ridge.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.stroke();
  }
}

/**
 * 程序化夜空地形：纯装饰，不承载任何玩法数据。
 * 全部由带种子的噪声与固定几何生成，同一 seed 与尺寸下每次绘制结果一致。
 */
export function drawTerrain(ctx: CanvasRenderingContext2D, options: TerrainOptions): void {
  const { seed, width, height } = options;

  drawNightSky(ctx, width, height);
  drawStars(ctx, seed, width, height);
  drawAstrolabe(ctx, width, height);
  drawMountains(ctx, seed, width, height);
}
