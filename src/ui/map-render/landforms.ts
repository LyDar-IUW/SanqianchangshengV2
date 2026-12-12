import { fade } from '../palette';
import type { Point } from './layout';
import { hash01, noise1d } from './noise';
import type { Light } from './style';

/**
 * 地貌与建筑的绘制积木，供各地图样式组合。
 * 全部由带种子的噪声与固定几何生成：同一 seed 下每次绘制结果一致。
 */

const TAU = Math.PI * 2;

export interface RockColors {
  /** 山体受光面 */
  body: string;
  /** 山体背光面与底部 */
  dark: string;
  /** 受光边缘 */
  rim: string;
  /** 顶面 */
  top: string;
}

export interface BuildColors {
  wall: string;
  roof: string;
  trim: string;
  shadow: string;
}

export interface TreeColors {
  leaf: string;
  leafLight: string;
  trunk: string;
}

/** 浮岛：顶面是一段缓坡，底部收成倒锥 */
export interface Shape {
  top: Point[];
  under: Point[];
  left: number;
  right: number;
  topY: number;
  bottomY: number;
  tipX: number;
}

/**
 * 地貌主体轮廓。
 * - cone：浮岛，顶面之下收成倒锥
 * - mound：土丘，两侧向外铺开，底部落在地面上
 * - mesa：台地，陡壁之后才向外摊出坡脚
 * - shard：晶簇，棱角分明
 */
export type Profile = 'cone' | 'mound' | 'mesa' | 'shard';

export function islandShape(
  cx: number,
  topY: number,
  width: number,
  depth: number,
  seed: number,
  profile: Profile = 'cone',
  jag = 1,
): Shape {
  const half = width / 2;
  const top: Point[] = [];
  const steps = profile === 'shard' ? 4 : 12;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const edge = Math.abs(t - 0.5) * 2;
    const rough = profile === 'shard' ? 16 : 4;
    top.push({
      x: cx - half + width * t,
      y: topY + edge * edge * (profile === 'shard' ? 6 : 9) + (hash01(i * 7 + 1, seed) - 0.5) * rough,
    });
  }

  const tipX = cx + (hash01(91, seed) - 0.5) * width * (profile === 'cone' ? 0.26 : 0.1);
  const bottomY = topY + depth;
  const links = profile === 'shard' ? 3 : 9;

  if (profile === 'cone' || profile === 'shard') {
    const chain = (side: 0 | 1): Point[] => {
      const fromX = side === 0 ? cx + half : cx - half;
      const points: Point[] = [];
      for (let i = 1; i <= links; i++) {
        const t = i / links;
        const wobble = (1 - t) * jag;
        points.push({
          x:
            fromX +
            (tipX - fromX) * Math.pow(t, 0.8) +
            (hash01(i * 13 + side * 31 + 3, seed) - 0.5) * width * 0.1 * wobble,
          y:
            topY +
            10 +
            (depth - 10) * Math.pow(t, profile === 'shard' ? 1 : 1.3) +
            (hash01(i * 17 + side * 5 + 9, seed) - 0.5) * depth * 0.14 * wobble,
        });
      }
      return points;
    };

    const right = chain(0);
    const left = chain(1).reverse().slice(1);
    return { top, under: [...right, ...left], left: cx - half, right: cx + half, topY, bottomY, tipX };
  }

  // mound 与 mesa：两侧向下向外铺开，底边是一条平线
  const foot = half * (profile === 'mesa' ? 1.18 : 1.3 + hash01(57, seed) * 0.18);
  const right: Point[] = [];
  const left: Point[] = [];
  const slope = profile === 'mesa' ? 2.4 : 0.7;
  for (let i = 1; i <= links; i++) {
    const t = i / links;
    const x =
      cx + half + (foot - half) * Math.pow(t, slope) + (hash01(i * 13 + 3, seed) - 0.5) * width * 0.05 * jag;
    const y =
      topY + 10 + (depth - 10) * Math.pow(t, profile === 'mesa' ? 0.9 : 1.15) + (hash01(i * 17 + 9, seed) - 0.5) * depth * 0.08 * jag;
    right.push({ x, y });
    left.push({ x: 2 * cx - x, y });
  }

  return {
    top,
    under: [...right, ...left.reverse()],
    left: cx - half,
    right: cx + half,
    topY,
    bottomY,
    tipX: cx,
  };
}

function traceShape(ctx: CanvasRenderingContext2D, shape: Shape): void {
  ctx.beginPath();
  shape.top.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  for (const point of shape.under) ctx.lineTo(point.x, point.y);
  ctx.closePath();
}

/** 山体：自上而下由亮转暗，底部化入云雾；左受光、右背光，中间带几道棱面与岩层 */
export function fillRock(
  ctx: CanvasRenderingContext2D,
  shape: Shape,
  colors: RockColors,
  seed: number,
  facets: 'cone' | 'bands' = 'cone',
): void {
  const width = shape.right - shape.left;

  ctx.save();
  traceShape(ctx, shape);
  const body = ctx.createLinearGradient(0, shape.topY, 0, shape.bottomY);
  body.addColorStop(0, fade(colors.body, 0.97));
  body.addColorStop(0.55, fade(colors.dark, 0.9));
  body.addColorStop(1, fade(colors.dark, 0));
  ctx.fillStyle = body;
  ctx.fill();
  ctx.clip();

  const shade = ctx.createLinearGradient(shape.left, 0, shape.right, 0);
  shade.addColorStop(0, fade(colors.rim, 0.2));
  shade.addColorStop(0.42, fade(colors.rim, 0));
  shade.addColorStop(1, fade(colors.dark, 0.55));
  ctx.fillStyle = shade;
  ctx.fillRect(shape.left - 4, shape.topY - 4, width + 8, shape.bottomY - shape.topY + 8);

  const count = 7;
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const x = shape.left + width * t;
    const spread = width / count;
    const lit = t < 0.45;

    if (facets === 'bands') {
      ctx.fillStyle = fade(i % 2 === 0 ? colors.rim : colors.dark, i % 2 === 0 ? 0.06 : 0.13);
      ctx.fillRect(x - spread / 2, shape.topY, spread, shape.bottomY - shape.topY);
      continue;
    }

    ctx.fillStyle = fade(lit ? colors.rim : colors.dark, lit ? 0.09 : 0.24);
    ctx.beginPath();
    ctx.moveTo(x - spread * 0.5, shape.topY);
    ctx.lineTo(x + spread * 0.5, shape.topY);
    ctx.lineTo(shape.tipX + (x - shape.tipX) * 0.2, shape.bottomY * 0.94);
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = fade(colors.dark, 0.35);
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 4; i++) {
    const y = shape.topY + (shape.bottomY - shape.topY) * (0.2 + i * 0.17);
    const inset = width * (0.12 + i * 0.08);
    ctx.beginPath();
    ctx.moveTo(shape.left + inset, y + hash01(i * 3 + 1, seed) * 8);
    ctx.quadraticCurveTo(shape.tipX, y + 10, shape.right - inset, y + hash01(i * 3 + 2, seed) * 8);
    ctx.stroke();
  }
  ctx.restore();

  ctx.fillStyle = fade(colors.top, 0.95);
  ctx.beginPath();
  shape.top.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  for (let i = shape.top.length - 1; i >= 0; i--) {
    const point = shape.top[i];
    if (!point) continue;
    const edge = Math.abs(i / (shape.top.length - 1) - 0.5) * 2;
    ctx.lineTo(point.x, point.y + 7 + (1 - edge * edge) * 9);
  }
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = fade(colors.rim, 0.8);
  ctx.lineWidth = 1.8;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  shape.top.slice(0, Math.ceil(shape.top.length * 0.6)).forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.stroke();
}

/** 山峰：三角轮廓加噪声起伏，底部渐隐 */
export function drawPeak(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  width: number,
  height: number,
  seed: number,
  colors: RockColors,
): void {
  const points: Point[] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const profile = 1 - Math.pow(Math.abs(t - 0.5) * 2, 1.4);
    const rough = (noise1d(i * 0.8, seed) - 0.5) * 0.34;
    points.push({
      x: cx - width / 2 + width * t,
      y: baseY - height * Math.max(0, profile + rough * profile),
    });
  }

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - width / 2, baseY);
  for (const point of points) ctx.lineTo(point.x, point.y);
  ctx.lineTo(cx + width / 2, baseY);
  ctx.closePath();

  const body = ctx.createLinearGradient(0, baseY - height, 0, baseY);
  body.addColorStop(0, fade(colors.body, 0.95));
  body.addColorStop(1, fade(colors.dark, 0.8));
  ctx.fillStyle = body;
  ctx.fill();
  ctx.clip();

  const shade = ctx.createLinearGradient(cx - width / 2, 0, cx + width / 2, 0);
  shade.addColorStop(0, fade(colors.rim, 0.26));
  shade.addColorStop(0.45, fade(colors.rim, 0));
  shade.addColorStop(1, fade(colors.dark, 0.6));
  ctx.fillStyle = shade;
  ctx.fillRect(cx - width / 2, baseY - height, width, height);
  ctx.restore();

  ctx.strokeStyle = fade(colors.rim, 0.7);
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  points.slice(0, Math.ceil(steps * 0.55)).forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.stroke();
}

/** 横向山影：横贯整张地图的远景 */
export function drawRange(
  ctx: CanvasRenderingContext2D,
  width: number,
  baseY: number,
  amplitude: number,
  frequency: number,
  seed: number,
  colors: RockColors,
  opacity: number,
): void {
  const points: Point[] = [];
  for (let x = -20; x <= width + 20; x += 16) {
    const ridge = 1 - Math.abs(noise1d(x * frequency, seed) * 2 - 1);
    const value =
      ridge * 0.55 + noise1d(x * frequency * 2.3, seed + 7) * 0.3 + noise1d(x * frequency * 5.1, seed + 13) * 0.15;
    points.push({ x, y: baseY - value * amplitude });
  }

  const fadeY = baseY + amplitude * 0.9;
  const gradient = ctx.createLinearGradient(0, baseY - amplitude, 0, fadeY);
  gradient.addColorStop(0, fade(colors.body, opacity));
  gradient.addColorStop(1, fade(colors.dark, 0));
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(points[0]?.x ?? 0, fadeY);
  for (const point of points) ctx.lineTo(point.x, point.y);
  ctx.lineTo(width + 20, fadeY);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = fade(colors.rim, opacity * 0.55);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.stroke();
}

/** 一团柔和的雾 */
export function drawMist(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  opacity: number,
): void {
  const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, rx);
  gradient.addColorStop(0, fade(color, opacity));
  gradient.addColorStop(0.6, fade(color, opacity * 0.45));
  gradient.addColorStop(1, fade(color, 0));

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  ctx.translate(-cx, -cy);
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(cx, cy, rx, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** 飞瀑：自上而下渐隐 */
export function drawWaterfall(
  ctx: CanvasRenderingContext2D,
  x: number,
  topY: number,
  length: number,
  width: number,
  color: string,
): void {
  const gradient = ctx.createLinearGradient(0, topY, 0, topY + length);
  gradient.addColorStop(0, fade(color, 0.9));
  gradient.addColorStop(0.7, fade(color, 0.4));
  gradient.addColorStop(1, fade(color, 0));
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(x - width / 2, topY);
  ctx.lineTo(x + width / 2, topY);
  ctx.lineTo(x + width * 0.9, topY + length);
  ctx.lineTo(x - width * 0.9, topY + length);
  ctx.closePath();
  ctx.fill();
}

/** 歇山式屋顶：檐角起翘，正脊描金 */
export function curvedRoof(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  width: number,
  height: number,
  colors: BuildColors,
  lift = 6,
): void {
  const tipY = y - lift;
  ctx.beginPath();
  ctx.moveTo(cx - width / 2, tipY);
  ctx.quadraticCurveTo(cx - width * 0.3, y - height * 0.25, cx - width * 0.14, y - height);
  ctx.lineTo(cx + width * 0.14, y - height);
  ctx.quadraticCurveTo(cx + width * 0.3, y - height * 0.25, cx + width / 2, tipY);
  ctx.quadraticCurveTo(cx, y + height * 0.22, cx - width / 2, tipY);
  ctx.closePath();
  ctx.fillStyle = colors.roof;
  ctx.fill();

  ctx.strokeStyle = fade(colors.trim, 0.9);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - width * 0.16, y - height);
  ctx.lineTo(cx + width * 0.16, y - height);
  ctx.stroke();

  ctx.strokeStyle = fade(colors.trim, 0.5);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - width / 2, tipY);
  ctx.quadraticCurveTo(cx, y + height * 0.22, cx + width / 2, tipY);
  ctx.stroke();
}

/** 殿宇：墙身、台基、单檐屋顶与一排亮窗 */
export function drawHall(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  width: number,
  height: number,
  colors: BuildColors,
  glow: string,
): Light[] {
  const lights: Light[] = [];

  ctx.fillStyle = colors.wall;
  ctx.fillRect(cx - width / 2, baseY - height, width, height);
  ctx.fillStyle = fade(colors.shadow, 0.4);
  ctx.fillRect(cx + width * 0.16, baseY - height, width * 0.34, height);
  ctx.fillStyle = colors.shadow;
  ctx.fillRect(cx - width / 2 - 3, baseY - 3, width + 6, 3);
  curvedRoof(ctx, cx, baseY - height, width * 1.28, height * 0.62, colors);

  const windows = Math.max(2, Math.round(width / 22));
  for (let i = 0; i < windows; i++) {
    const x = cx - width / 2 + (width * (i + 0.5)) / windows;
    ctx.fillStyle = fade(glow, 0.85);
    ctx.fillRect(x - 2.2, baseY - height * 0.62, 4.4, height * 0.34);
    lights.push({ x, y: baseY - height * 0.45, radius: 13, color: glow, strength: 0.8 });
  }

  return lights;
}

/** 楼阁：层层收分的多檐塔 */
export function drawPagoda(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  width: number,
  tiers: number,
  colors: BuildColors,
  glow: string,
): Light[] {
  const lights: Light[] = [];
  let y = baseY;
  let tierWidth = width;

  for (let i = 0; i < tiers; i++) {
    const height = tierWidth * 0.44;
    ctx.fillStyle = colors.wall;
    ctx.fillRect(cx - tierWidth * 0.36, y - height, tierWidth * 0.72, height);
    ctx.fillStyle = fade(colors.shadow, 0.4);
    ctx.fillRect(cx + tierWidth * 0.1, y - height, tierWidth * 0.26, height);
    curvedRoof(ctx, cx, y - height, tierWidth * 1.12, height * 0.5, colors, 5);
    ctx.fillStyle = fade(glow, 0.85);
    ctx.fillRect(cx - 2.4, y - height * 0.62, 4.8, height * 0.4);
    lights.push({ x: cx, y: y - height * 0.42, radius: 12, color: glow, strength: 0.8 });
    y -= height * 1.36;
    tierWidth *= 0.8;
  }

  ctx.strokeStyle = colors.trim;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, y);
  ctx.lineTo(cx, y - width * 0.22);
  ctx.stroke();
  ctx.fillStyle = colors.trim;
  ctx.beginPath();
  ctx.arc(cx, y - width * 0.24, 2.6, 0, TAU);
  ctx.fill();

  return lights;
}

/** 山门：两根门柱、额枋、屋顶与台阶，柱上挂灯 */
export function drawGate(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  width: number,
  height: number,
  colors: BuildColors,
  glow: string,
): Light[] {
  const pillar = width * 0.13;

  ctx.fillStyle = colors.wall;
  ctx.fillRect(cx - width / 2, baseY - height, pillar, height);
  ctx.fillRect(cx + width / 2 - pillar, baseY - height, pillar, height);
  ctx.fillRect(cx - width / 2 - 5, baseY - height * 0.95, width + 10, height * 0.13);
  ctx.fillStyle = fade(colors.shadow, 0.35);
  ctx.fillRect(cx + width / 2 - pillar * 0.45, baseY - height, pillar * 0.45, height);
  curvedRoof(ctx, cx, baseY - height * 0.82, width * 1.22, height * 0.46, colors, 8);

  ctx.fillStyle = fade(colors.wall, 0.8);
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(cx - width * 0.3 + i * 3, baseY - 3 + i * 3, width * 0.6 - i * 6, 3);
  }

  const lights: Light[] = [];
  for (const side of [-1, 1]) {
    const x = cx + side * (width / 2 - pillar / 2);
    ctx.fillStyle = fade(glow, 0.9);
    ctx.fillRect(x - 2.4, baseY - height * 0.6, 4.8, 7);
    lights.push({ x, y: baseY - height * 0.55, radius: 15, color: glow, strength: 0.9 });
  }
  return lights;
}

/** 民居：高低错落的一排小屋 */
export function drawHouses(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  spread: number,
  count: number,
  seed: number,
  colors: BuildColors,
  glow: string,
): Light[] {
  const lights: Light[] = [];

  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const x = cx - spread / 2 + spread * t + (hash01(i * 5 + 1, seed) - 0.5) * spread * 0.14;
    const width = 24 + hash01(i * 5 + 2, seed) * 16;
    const height = 15 + hash01(i * 5 + 3, seed) * 9;
    const y = baseY - hash01(i * 5 + 4, seed) * 12;

    ctx.fillStyle = colors.wall;
    ctx.fillRect(x - width / 2, y - height, width, height);
    ctx.fillStyle = fade(colors.shadow, 0.38);
    ctx.fillRect(x + width * 0.15, y - height, width * 0.35, height);
    curvedRoof(ctx, x, y - height, width * 1.3, height * 0.7, colors, 3);

    const windowX = x - width * 0.2;
    ctx.fillStyle = fade(glow, 0.85);
    ctx.fillRect(windowX - 1.8, y - height * 0.6, 3.6, height * 0.36);
    lights.push({ x: windowX, y: y - height * 0.42, radius: 10, color: glow, strength: 0.7 });
  }

  return lights;
}

/** 亭：四柱单檐，亭心一灯 */
export function drawPavilion(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  width: number,
  height: number,
  colors: BuildColors,
  glow: string,
): Light[] {
  ctx.fillStyle = colors.wall;
  ctx.fillRect(cx - width * 0.42, baseY - 3, width * 0.84, 3);
  ctx.strokeStyle = colors.wall;
  ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + side * width * 0.34, baseY - 3);
    ctx.lineTo(cx + side * width * 0.34, baseY - height);
    ctx.stroke();
  }
  curvedRoof(ctx, cx, baseY - height, width * 1.1, height * 0.75, colors, 5);
  ctx.fillStyle = colors.trim;
  ctx.beginPath();
  ctx.arc(cx, baseY - height * 1.75, 2.2, 0, TAU);
  ctx.fill();

  return [{ x: cx, y: baseY - height * 0.5, radius: 11, color: glow, strength: 0.75 }];
}

/** 松：三层树冠 */
export function drawPine(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  height: number,
  colors: TreeColors,
): void {
  ctx.fillStyle = colors.trunk;
  ctx.fillRect(x - 1.4, baseY - height * 0.34, 2.8, height * 0.34);

  for (let i = 0; i < 3; i++) {
    const t = i / 3;
    const half = height * (0.3 - t * 0.16);
    const y = baseY - height * (0.26 + t * 0.24);
    ctx.fillStyle = i === 2 ? colors.leafLight : colors.leaf;
    ctx.beginPath();
    ctx.moveTo(x - half, y);
    ctx.lineTo(x, y - height * 0.3);
    ctx.lineTo(x + half, y);
    ctx.closePath();
    ctx.fill();
  }
}

export function drawForest(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  spread: number,
  count: number,
  seed: number,
  colors: TreeColors,
  minHeight = 20,
  maxHeight = 46,
): void {
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const x = cx - spread / 2 + spread * t + (hash01(i * 7 + 1, seed) - 0.5) * spread * 0.1;
    const height = minHeight + hash01(i * 7 + 2, seed) * (maxHeight - minHeight);
    drawPine(ctx, x, baseY - hash01(i * 7 + 3, seed) * 8, height, colors);
  }
}

/** 遗迹：断柱、残拱与碎石 */
export function drawRuin(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  spread: number,
  seed: number,
  colors: BuildColors,
  glow: string,
): Light[] {
  const count = 4;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const x = cx - spread / 2 + spread * t;
    const height = 22 + hash01(i * 9 + 1, seed) * 34;
    const width = 8 + hash01(i * 9 + 2, seed) * 4;

    ctx.fillStyle = colors.wall;
    ctx.fillRect(x - width / 2, baseY - height, width, height);
    ctx.fillRect(x - width * 0.8, baseY - 3, width * 1.6, 3);
    ctx.fillStyle = fade(colors.shadow, 0.4);
    ctx.fillRect(x + width * 0.15, baseY - height, width * 0.35, height);

    if (i === 1) {
      ctx.strokeStyle = colors.wall;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x + width / 2, baseY - height + 6);
      ctx.quadraticCurveTo(x + spread * 0.2, baseY - height - 16, x + spread * 0.36, baseY - height + 12);
      ctx.stroke();
    }
  }

  for (let i = 0; i < 6; i++) {
    const x = cx - spread * 0.6 + hash01(i * 11 + 1, seed) * spread * 1.2;
    const size = 3 + hash01(i * 11 + 2, seed) * 5;
    ctx.fillStyle = fade(colors.wall, 0.85);
    ctx.fillRect(x, baseY - size * 0.7, size, size * 0.7);
  }

  return [{ x: cx, y: baseY - 6, radius: 26, color: glow, strength: 0.45 }];
}

/** 梯田：几道弧形田垄 */
export function drawTerraces(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  width: number,
  rows: number,
  field: string,
  ridge: string,
): void {
  for (let i = 0; i < rows; i++) {
    const t = i / rows;
    const y = baseY + t * 16;
    const half = (width / 2) * (1 - t * 0.12);
    ctx.beginPath();
    ctx.moveTo(cx - half, y - 5);
    ctx.quadraticCurveTo(cx, y - 9, cx + half, y - 5);
    ctx.lineTo(cx + half, y);
    ctx.quadraticCurveTo(cx, y - 4, cx - half, y);
    ctx.closePath();
    ctx.fillStyle = field;
    ctx.fill();
    ctx.strokeStyle = ridge;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

/** 洞口：岩壁上的一处暗拱 */
export function drawCaveMouth(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  width: number,
  height: number,
  dark: string,
  rim: string,
  glow: string,
): Light[] {
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(cx - width / 2, baseY);
  ctx.lineTo(cx - width / 2, baseY - height * 0.45);
  ctx.quadraticCurveTo(cx, baseY - height * 1.25, cx + width / 2, baseY - height * 0.45);
  ctx.lineTo(cx + width / 2, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = fade(rim, 0.6);
  ctx.lineWidth = 1.5;
  ctx.stroke();

  return [{ x: cx, y: baseY - height * 0.35, radius: width * 0.55, color: glow, strength: 0.7 }];
}

/** 阔叶树：圆冠 */
export function drawRoundTree(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  height: number,
  colors: TreeColors,
): void {
  ctx.fillStyle = colors.trunk;
  ctx.fillRect(x - 1.6, baseY - height * 0.45, 3.2, height * 0.45);

  ctx.fillStyle = colors.leaf;
  ctx.beginPath();
  ctx.ellipse(x, baseY - height * 0.68, height * 0.3, height * 0.34, 0, 0, TAU);
  ctx.fill();

  ctx.fillStyle = colors.leafLight;
  ctx.beginPath();
  ctx.ellipse(x - height * 0.08, baseY - height * 0.76, height * 0.18, height * 0.2, 0, 0, TAU);
  ctx.fill();
}

/** 枯树：几根光秃的枝桠 */
export function drawDeadTree(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  height: number,
  colors: TreeColors,
): void {
  ctx.strokeStyle = colors.trunk;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, baseY);
  ctx.lineTo(x, baseY - height * 0.7);
  ctx.moveTo(x, baseY - height * 0.38);
  ctx.lineTo(x - height * 0.22, baseY - height * 0.6);
  ctx.moveTo(x, baseY - height * 0.52);
  ctx.lineTo(x + height * 0.2, baseY - height * 0.78);
  ctx.stroke();
  ctx.lineCap = 'butt';
}

/** 晶簇：三根高低不一的晶柱 */
export function drawSpike(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  height: number,
  colors: TreeColors,
): void {
  for (let i = -1; i <= 1; i++) {
    const tall = height * (i === 0 ? 1 : 0.6);
    const half = height * 0.15;
    const px = x + i * height * 0.18;
    ctx.fillStyle = i === 0 ? colors.leafLight : colors.leaf;
    ctx.beginPath();
    ctx.moveTo(px - half, baseY);
    ctx.lineTo(px, baseY - tall);
    ctx.lineTo(px + half, baseY);
    ctx.closePath();
    ctx.fill();
  }
}

/** 在一段横向范围内错落地排开若干株植物 */
export function scatter(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  spread: number,
  count: number,
  seed: number,
  draw: (x: number, y: number, height: number) => void,
  minHeight: number,
  maxHeight: number,
): void {
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const x = cx - spread / 2 + spread * t + (hash01(i * 7 + 1, seed) - 0.5) * spread * 0.1;
    const height = minHeight + hash01(i * 7 + 2, seed) * (maxHeight - minHeight);
    draw(x, baseY - hash01(i * 7 + 3, seed) * 8, height);
  }
}

/** 水波：只画朝向镜头的半圈 */
export function drawRipples(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  rings: number,
): void {
  ctx.strokeStyle = fade(color, 0.45);
  ctx.lineWidth = 1.4;
  for (let i = 0; i < rings; i++) {
    const k = 1 + i * 0.16;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * k, ry * k, 0, 0, Math.PI);
    ctx.stroke();
  }
}
