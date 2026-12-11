export interface TerrainOptions {
  seed: number;
  width: number;
  height: number;
}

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

const LAYERS = 5;
const STEP = 12;

/**
 * 程序化水墨地形：纯装饰，不承载任何玩法数据。
 * 山脊由带种子的噪声生成，同一 seed 与尺寸下每次绘制结果一致。
 * 山体向下渐隐为透明，靠留白表现雾气，不做墨色扩散模拟。
 */
export function drawTerrain(ctx: CanvasRenderingContext2D, options: TerrainOptions): void {
  const { seed, width, height } = options;

  for (let layer = 0; layer < LAYERS; layer++) {
    const baseY = height * (0.14 + 0.19 * layer);
    const amplitude = height * (0.11 - 0.012 * layer);
    const frequency = 0.004 + 0.0012 * layer;
    const layerSeed = seed + layer * 101;
    const fadeY = baseY + amplitude * 1.6;

    const ridge: { x: number; y: number }[] = [];
    for (let x = -STEP; x <= width + STEP; x += STEP) {
      const value =
        noise1d(x * frequency, layerSeed) * 0.65 + noise1d(x * frequency * 2.7, layerSeed + 7) * 0.35;
      ridge.push({ x, y: baseY - value * amplitude });
    }

    const gradient = ctx.createLinearGradient(0, baseY - amplitude, 0, fadeY);
    gradient.addColorStop(0, `rgba(28, 26, 23, ${(0.16 - layer * 0.02).toFixed(3)})`);
    gradient.addColorStop(1, 'rgba(28, 26, 23, 0)');

    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(ridge[0]?.x ?? 0, fadeY);
    for (const point of ridge) ctx.lineTo(point.x, point.y);
    ctx.lineTo(width + STEP, fadeY);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = `rgba(28, 26, 23, ${(0.42 - layer * 0.05).toFixed(3)})`;
    ctx.lineWidth = Math.max(0.8, 1.6 - layer * 0.15);
    ctx.beginPath();
    ridge.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(58, 78, 96, 0.32)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(width * 0.04, height * 0.96);
  ctx.bezierCurveTo(width * 0.3, height * 0.72, width * 0.45, height * 0.86, width * 0.7, height * 0.62);
  ctx.bezierCurveTo(width * 0.86, height * 0.46, width * 0.92, height * 0.36, width * 1.02, height * 0.22);
  ctx.stroke();
}
