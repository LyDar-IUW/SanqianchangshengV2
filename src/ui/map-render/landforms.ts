import { fade, mix } from '../palette';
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
  /** 建筑材质/地域风格：classic 宫观 / coastal 海岛青瓦 / adobe 夯土平顶 / crystal 星墟晶金 */
  styleTag?: 'classic' | 'coastal' | 'adobe' | 'crystal';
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
      ctx.fillStyle = fade(i % 2 === 0 ? colors.rim : colors.dark, i % 2 === 0 ? 0.04 : 0.085);
      ctx.fillRect(x - spread / 2, shape.topY, spread, shape.bottomY - shape.topY);
      // 竖向节理裂纹线
      ctx.strokeStyle = fade(colors.dark, 0.28);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x - spread * 0.35, shape.topY + 8);
      ctx.lineTo(x - spread * 0.25, shape.topY + (shape.bottomY - shape.topY) * 0.55);
      ctx.stroke();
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

  ctx.strokeStyle = fade(colors.dark, facets === 'bands' ? 0.42 : 0.35);
  ctx.lineWidth = facets === 'bands' ? 1.05 : 1.2;
  for (let i = 0; i < (facets === 'bands' ? 7 : 4); i++) {
    const y = shape.topY + (shape.bottomY - shape.topY) * (0.14 + i * (facets === 'bands' ? 0.115 : 0.17));
    const inset = width * (0.08 + i * 0.05);
    ctx.beginPath();
    ctx.moveTo(shape.left + inset, y + hash01(i * 3 + 1, seed) * 8);
    ctx.quadraticCurveTo(shape.tipX, y + 7, shape.right - inset, y + hash01(i * 3 + 2, seed) * 8);
    ctx.stroke();
    if (facets === 'bands') {
      ctx.strokeStyle = fade(colors.rim, 0.22);
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(shape.left + inset, y - 1.2);
      ctx.quadraticCurveTo(shape.tipX, y + 5.5, shape.right - inset, y - 1);
      ctx.stroke();
      ctx.strokeStyle = fade(colors.dark, 0.42);
      ctx.lineWidth = 1.05;
    }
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


/* ------------------------------------------------------------------ */
/* 地面贴合几何：与 islandShape + fillRock 的顶面草地带严格对齐            */
/* ------------------------------------------------------------------ */

/**
 * 顶面可站立表面高度：顶盖外缘线 top[i].y 与前唇下缘之间偏前 68% 处，
 * 保证树根、建筑台基落在可见草地/岩顶色带内，既不悬空也不探出悬崖前沿。
 */
export function groundSurfaceY(
  dxFromCenter: number,
  groundWidth: number,
  topY: number,
  profile: Profile = 'cone',
): number {
  const half = Math.max(1, groundWidth / 2);
  const edge = Math.min(1, Math.abs(dxFromCenter) / half);
  const backRimY = topY + edge * edge * (profile === 'shard' ? 6 : 9);
  const frontLipY = topY + (profile === 'shard' ? 14 : 16);
  return backRimY + (frontLipY - backRimY) * 0.68;
}

/* ------------------------------------------------------------------ */
/* 精细建筑与植被绘制积木                                                */
/* ------------------------------------------------------------------ */

interface BuildTones {
  wallLight: string;
  wallShade: string;
  roofLight: string;
  roofDark: string;
  wood: string;
  woodDark: string;
  stone: string;
  stoneDark: string;
  lacquer: string;
}

function tonesOf(colors: BuildColors): BuildTones {
  return {
    wallLight: mix(colors.wall, '#ffffff', 0.14),
    wallShade: mix(colors.wall, colors.shadow, 0.28),
    roofLight: mix(colors.roof, colors.trim, 0.22),
    roofDark: mix(colors.roof, colors.shadow, 0.42),
    wood: mix(colors.shadow, '#6b3326', 0.52),
    woodDark: mix(colors.shadow, '#2c1712', 0.5),
    stone: mix(colors.wall, colors.shadow, 0.24),
    stoneDark: mix(colors.wall, colors.shadow, 0.48),
    lacquer: mix(colors.shadow, '#10201e', 0.35),
  };
}

function rrPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/** 石砌台基：多级台阶从底向上收分，带压顶石亮线与砖缝 */
function drawStonePlinth(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  width: number,
  levels: number,
  colors: BuildColors,
  t: BuildTones,
): number {
  const stepH = Math.max(2, Math.min(3.4, width * 0.032));
  for (let i = 0; i < levels; i++) {
    const w = width + (levels - 1 - i) * Math.max(4, width * 0.06);
    const y = baseY - (i + 1) * stepH;
    ctx.fillStyle = i % 2 === 0 ? t.stone : t.stoneDark;
    ctx.fillRect(cx - w / 2, y, w, stepH);
    ctx.fillStyle = fade(t.wallLight, 0.55);
    ctx.fillRect(cx - w / 2, y, w, 0.9);
    ctx.fillStyle = fade(colors.shadow, 0.5);
    ctx.fillRect(cx - w / 2, y + stepH - 0.8, w, 0.8);
    // 砖缝竖线
    ctx.strokeStyle = fade(colors.shadow, 0.32);
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    const joints = Math.max(3, Math.round(w / 14));
    for (let j = 1; j < joints; j++) {
      const jx = cx - w / 2 + (w * j) / joints + (i % 2 === 0 ? 2 : -2);
      ctx.moveTo(jx, y + 0.8);
      ctx.lineTo(jx, y + stepH - 0.8);
    }
    ctx.stroke();
  }
  return baseY - levels * stepH;
}

function roofPath(ctx: CanvasRenderingContext2D, cx: number, y: number, width: number, height: number, lift: number): void {
  const tipY = y - lift;
  ctx.beginPath();
  ctx.moveTo(cx - width / 2, tipY);
  ctx.quadraticCurveTo(cx - width * 0.3, y - height * 0.25, cx - width * 0.14, y - height);
  ctx.lineTo(cx + width * 0.14, y - height);
  ctx.quadraticCurveTo(cx + width * 0.3, y - height * 0.25, cx + width / 2, tipY);
  ctx.quadraticCurveTo(cx, y + height * 0.22, cx - width / 2, tipY);
  ctx.closePath();
}

/**
 * 精细屋顶：琉璃/青瓦渐变 + 瓦垄竖线 + 檐口瓦当 + 正脊鎏金 + 两端鸱吻 + 角下风铎；
 * 夯土（adobe）材质则画厚土檐与木椽头。
 */
export function curvedRoof(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  width: number,
  height: number,
  colors: BuildColors,
  lift = 6,
  options?: { bells?: boolean },
): void {
  const t = tonesOf(colors);

  if (colors.styleTag === 'adobe') {
    // 夯土厚顶 + 女儿墙压顶砖 + 外露木椽头
    const roofH = height * 0.72;
    ctx.beginPath();
    ctx.moveTo(cx - width / 2, y - lift * 0.3);
    ctx.quadraticCurveTo(cx, y - roofH * 0.42, cx + width / 2, y - lift * 0.3);
    ctx.lineTo(cx + width / 2 - 2, y + 2.5);
    ctx.lineTo(cx - width / 2 + 2, y + 2.5);
    ctx.closePath();
    ctx.fillStyle = t.roofDark;
    ctx.fill();
    ctx.strokeStyle = fade(colors.shadow, 0.6);
    ctx.lineWidth = 0.8;
    ctx.stroke();
    // 椽头一排
    ctx.fillStyle = t.woodDark;
    const rafters = Math.max(5, Math.round(width / 7));
    for (let i = 0; i < rafters; i++) {
      const rx = cx - width * 0.44 + (width * 0.88 * i) / (rafters - 1);
      ctx.fillRect(rx - 1.1, y + 2, 2.2, 2.4);
    }
    // 顶面压顶亮边
    ctx.strokeStyle = fade(t.roofLight, 0.7);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - width * 0.46, y - roofH * 0.32);
    ctx.quadraticCurveTo(cx, y - roofH * 0.58, cx + width * 0.46, y - roofH * 0.32);
    ctx.stroke();
    return;
  }

  if (colors.styleTag === 'crystal') {
    // 星墟晶金几何攒尖顶：切面棱线 + 冷青能量脊线
    const tipX = cx;
    const apexY = y - height;
    ctx.beginPath();
    ctx.moveTo(cx - width / 2, y - lift);
    ctx.lineTo(tipX - width * 0.12, apexY);
    ctx.lineTo(tipX + width * 0.12, apexY);
    ctx.lineTo(cx + width / 2, y - lift);
    ctx.lineTo(cx, y + height * 0.18);
    ctx.closePath();
    const cg = ctx.createLinearGradient(cx - width / 2, apexY, cx + width / 2, y);
    cg.addColorStop(0, t.roofLight);
    cg.addColorStop(0.5, colors.roof);
    cg.addColorStop(1, t.roofDark);
    ctx.fillStyle = cg;
    ctx.fill();
    ctx.strokeStyle = fade(colors.trim, 0.85);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tipX, apexY);
    ctx.lineTo(cx, y + height * 0.18);
    ctx.moveTo(cx - width * 0.24, y - height * 0.5);
    ctx.lineTo(cx - width * 0.2, y + height * 0.06);
    ctx.moveTo(cx + width * 0.24, y - height * 0.5);
    ctx.lineTo(cx + width * 0.2, y + height * 0.06);
    ctx.strokeStyle = fade(colors.trim, 0.6);
    ctx.stroke();
    ctx.fillStyle = colors.trim;
    ctx.beginPath();
    ctx.moveTo(cx, apexY - 5);
    ctx.lineTo(cx + 2.6, apexY - 1);
    ctx.lineTo(cx, apexY + 2);
    ctx.lineTo(cx - 2.6, apexY - 1);
    ctx.closePath();
    ctx.fill();
    return;
  }

  const tipY = y - lift;
  roofPath(ctx, cx, y, width, height, lift);
  const grad = ctx.createLinearGradient(0, y - height, 0, y + height * 0.22);
  grad.addColorStop(0, t.roofLight);
  grad.addColorStop(0.45, colors.roof);
  grad.addColorStop(1, t.roofDark);
  ctx.fillStyle = grad;
  ctx.fill();

  // 瓦垄与纹理（裁剪在屋面内，边缘干净）
  ctx.save();
  roofPath(ctx, cx, y, width, height, lift);
  ctx.clip();
  ctx.strokeStyle = fade(t.roofDark, 0.62);
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  const ribs = Math.max(6, Math.min(18, Math.round(width / 8)));
  for (let i = 1; i < ribs; i++) {
    const tPos = i / ribs;
    const ex = cx - width / 2 + width * tPos;
    const rx = cx + (ex - cx) * 0.52;
    ctx.moveTo(rx, y - height - 2);
    ctx.quadraticCurveTo(rx + (ex - rx) * 0.35, y - height * 0.35, ex, y + height * 0.35);
  }
  ctx.stroke();
  ctx.restore();

  // 屋面外轮廓细描（提升边缘清晰度）
  roofPath(ctx, cx, y, width, height, lift);
  ctx.strokeStyle = fade(colors.shadow, 0.72);
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // 檐口瓦当短线
  ctx.strokeStyle = fade(colors.trim, 0.52);
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  const drips = Math.max(6, Math.round(width / 9));
  for (let i = 0; i <= drips; i++) {
    const u = i / drips;
    const x = cx - width / 2 + width * u;
    // 近似檐口曲线高度（二次贝塞尔）
    const ey = (1 - u) * (1 - u) * tipY + 2 * (1 - u) * u * (y + height * 0.22) + u * u * tipY;
    ctx.moveTo(x, ey - 1.2);
    ctx.lineTo(x, ey + 1.2);
  }
  ctx.stroke();

  // 正脊与鸱吻
  ctx.fillStyle = colors.trim;
  rrPath(ctx, cx - width * 0.17, y - height - 2.6, width * 0.34, 3, 1);
  ctx.fill();
  ctx.strokeStyle = colors.trim;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const side of [-1, 1]) {
    const rx = cx + side * width * 0.17;
    ctx.moveTo(rx, y - height - 1);
    ctx.quadraticCurveTo(rx + side * 4, y - height - 5.5, rx + side * 2.5, y - height - 6.5);
  }
  ctx.stroke();
  ctx.lineCap = 'butt';

  // 檐角风铎
  if (options?.bells) {
    for (const side of [-1, 1]) {
      const bx = cx + side * width * 0.47;
      ctx.strokeStyle = fade(colors.trim, 0.85);
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(bx, tipY);
      ctx.lineTo(bx, tipY + 5);
      ctx.stroke();
      ctx.fillStyle = colors.trim;
      ctx.beginPath();
      ctx.moveTo(bx - 2, tipY + 7.5);
      ctx.lineTo(bx, tipY + 4);
      ctx.lineTo(bx + 2, tipY + 7.5);
      ctx.closePath();
      ctx.fill();
    }
  }
}

/** 花窗：外框 + 暖光纸窗 + 十字棂格 */
function drawLatticeWindow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  glow: string,
  colors: BuildColors,
  t: BuildTones,
): void {
  ctx.fillStyle = t.woodDark;
  ctx.fillRect(x - w / 2 - 0.8, y - h / 2 - 0.8, w + 1.6, h + 1.6);
  ctx.fillStyle = fade(glow, 0.88);
  ctx.fillRect(x - w / 2, y - h / 2, w, h);
  ctx.strokeStyle = fade(t.woodDark, 0.85);
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  if (w >= 4) {
    ctx.moveTo(x - w * 0.18, y - h / 2);
    ctx.lineTo(x - w * 0.18, y + h / 2);
    ctx.moveTo(x + w * 0.18, y - h / 2);
    ctx.lineTo(x + w * 0.18, y + h / 2);
  }
  ctx.moveTo(x - w / 2, y);
  ctx.lineTo(x + w / 2, y);
  ctx.stroke();
  void colors;
}

/** 双扇木门：门框、门板缝、铜门钉与铺首环 */
function drawWoodDoor(ctx: CanvasRenderingContext2D, x: number, bottomY: number, w: number, h: number, colors: BuildColors, t: BuildTones): void {
  ctx.fillStyle = t.woodDark;
  ctx.fillRect(x - w / 2 - 1, bottomY - h - 1.2, w + 2, h + 1.2);
  ctx.fillStyle = t.wood;
  ctx.fillRect(x - w / 2, bottomY - h, w / 2 - 0.3, h);
  ctx.fillRect(x + 0.3, bottomY - h, w / 2 - 0.3, h);
  ctx.fillStyle = colors.trim;
  for (const side of [-1, 1]) {
    for (let r = 0; r < 2; r++) {
      ctx.fillRect(x + side * w * 0.24 - 0.6, bottomY - h * (0.3 + r * 0.3), 1.2, 1.2);
    }
  }
}

/** 悬挂宫灯：灯绳、灯盖、灯身渐变高光、灯穗与暖光点 */
function drawLantern(
  ctx: CanvasRenderingContext2D,
  x: number,
  topY: number,
  scale: number,
  glow: string,
  colors: BuildColors,
): Light {
  const w = 5.2 * scale;
  const h = 6.4 * scale;
  const cord = 3 * scale;
  ctx.strokeStyle = fade(colors.shadow, 0.8);
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(x, topY);
  ctx.lineTo(x, topY + cord);
  ctx.stroke();

  const ly = topY + cord + h / 2;
  ctx.fillStyle = '#d4643e';
  ctx.beginPath();
  ctx.ellipse(x, ly, w / 2, h / 2, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = fade('#ffe4a8', 0.55);
  ctx.beginPath();
  ctx.ellipse(x - w * 0.14, ly, w * 0.18, h * 0.34, 0, 0, TAU);
  ctx.fill();
  // 灯骨竖线
  ctx.strokeStyle = 'rgba(90, 32, 20, 0.5)';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.22, ly - h * 0.45);
  ctx.lineTo(x - w * 0.22, ly + h * 0.45);
  ctx.moveTo(x + w * 0.22, ly - h * 0.45);
  ctx.lineTo(x + w * 0.22, ly + h * 0.45);
  ctx.stroke();

  ctx.fillStyle = colors.trim;
  ctx.fillRect(x - w * 0.3, ly - h / 2 - 1.2, w * 0.6, 1.4);
  ctx.fillRect(x - w * 0.28, ly + h / 2 - 0.2, w * 0.56, 1.3);
  ctx.strokeStyle = fade(colors.trim, 0.85);
  ctx.beginPath();
  ctx.moveTo(x, ly + h / 2 + 1);
  ctx.lineTo(x, ly + h / 2 + 4 * scale);
  ctx.stroke();

  return { x, y: ly, radius: 11 * scale, color: glow, strength: 0.72 };
}

/** 斗拱层：柱顶小斗与重拱叠块 */
function drawBracketRow(ctx: CanvasRenderingContext2D, xs: readonly number[], y: number, scale: number, t: BuildTones, colors: BuildColors): void {
  for (const x of xs) {
    ctx.fillStyle = t.woodDark;
    ctx.fillRect(x - 3.2 * scale, y - 3.2 * scale, 6.4 * scale, 1.5 * scale);
    ctx.fillStyle = colors.trim;
    ctx.fillRect(x - 2.1 * scale, y - 1.8 * scale, 4.2 * scale, 1.2 * scale);
    ctx.fillStyle = t.wood;
    ctx.fillRect(x - 3.8 * scale, y - 0.7 * scale, 7.6 * scale, 1.2 * scale);
  }
}

/** 殿宇：台基 + 柱网 + 额枋斗拱 + 花窗木门 + 匾额 + 宫灯 + 瓦垄歇山顶 */
export function drawHall(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  width: number,
  height: number,
  colors: BuildColors,
  glow: string,
): Light[] {
  const t = tonesOf(colors);
  const wallBaseY = drawStonePlinth(ctx, cx, baseY, width * 1.06, 3, colors, t);
  const wallTop = wallBaseY - height;
  const lights: Light[] = [];

  // 立面墙体与右侧背光面
  ctx.fillStyle = colors.wall;
  ctx.fillRect(cx - width / 2, wallTop, width, wallBaseY - wallTop);
  ctx.fillStyle = fade(t.wallShade, 0.55);
  ctx.fillRect(cx + width * 0.18, wallTop, width * 0.32, wallBaseY - wallTop);
  // 墙面粉刷细纹
  ctx.strokeStyle = fade(colors.shadow, 0.1);
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  for (let r = 1; r <= 2; r++) {
    const yy = wallTop + ((wallBaseY - wallTop) * r) / 3;
    ctx.moveTo(cx - width / 2, yy);
    ctx.lineTo(cx + width / 2, yy);
  }
  ctx.stroke();

  // 开间柱网
  const bays = width >= 64 ? 5 : width >= 40 ? 3 : 3;
  const colW = Math.max(1.8, width * 0.026);
  const colXs: number[] = [];
  for (let i = 0; i <= bays; i++) colXs.push(cx - width / 2 + (width * i) / bays);
  for (const x of colXs) {
    ctx.fillStyle = t.wood;
    ctx.fillRect(x - colW / 2, wallTop, colW, wallBaseY - wallTop);
    ctx.fillStyle = fade(t.wallLight, 0.28);
    ctx.fillRect(x - colW / 2, wallTop, 0.6, wallBaseY - wallTop);
  }

  // 额枋横梁
  const beamH = Math.max(2.2, height * 0.12);
  ctx.fillStyle = t.woodDark;
  ctx.fillRect(cx - width / 2 - 2, wallTop - 0.5, width + 4, beamH);
  ctx.fillStyle = colors.trim;
  ctx.fillRect(cx - width / 2 - 2, wallTop + beamH - 1, width + 4, 0.8);

  // 门窗：当心间大门，次间花窗（夯土则小窗深框）
  for (let b = 0; b < bays; b++) {
    const bx = (colXs[b]! + colXs[b + 1]!) / 2;
    const bayW = (width / bays) - colW * 2.2;
    if (b === Math.floor(bays / 2)) {
      drawWoodDoor(ctx, bx, wallBaseY, Math.min(bayW * 0.9, 14), height * 0.72, colors, t);
    } else if (colors.styleTag === 'adobe') {
      ctx.fillStyle = t.stoneDark;
      ctx.fillRect(bx - 3.4, wallTop + height * 0.3, 6.8, height * 0.36);
      ctx.fillStyle = fade(glow, 0.78);
      ctx.fillRect(bx - 2.2, wallTop + height * 0.35, 4.4, height * 0.26);
      lights.push({ x: bx, y: wallTop + height * 0.48, radius: 9, color: glow, strength: 0.55 });
    } else {
      const ww = Math.min(10, bayW * 0.72);
      const wh = height * 0.44;
      drawLatticeWindow(ctx, bx, wallTop + height * 0.52, ww, wh, glow, colors, t);
      lights.push({ x: bx, y: wallTop + height * 0.52, radius: 10, color: glow, strength: 0.62 });
    }
  }

  // 匾额（无文字纹样，避免乱码，保持场景古风）
  const plaqueW = Math.min(22, width * 0.24);
  const plaqueH = Math.max(4.5, height * 0.2);
  ctx.fillStyle = t.lacquer;
  ctx.fillRect(cx - plaqueW / 2, wallTop + beamH * 0.2 - plaqueH / 2 + 1, plaqueW, plaqueH);
  ctx.strokeStyle = colors.trim;
  ctx.lineWidth = 0.8;
  ctx.strokeRect(cx - plaqueW / 2 + 0.5, wallTop + beamH * 0.2 - plaqueH / 2 + 1.5, plaqueW - 1, plaqueH - 1);

  drawBracketRow(ctx, colXs, wallTop, Math.max(0.65, width / 110), t, colors);

  // 檐下宫灯两盏
  lights.push(drawLantern(ctx, cx - width * 0.42, wallTop + 0.5, Math.max(0.6, width / 115), glow, colors));
  lights.push(drawLantern(ctx, cx + width * 0.42, wallTop + 0.5, Math.max(0.6, width / 115), glow, colors));

  curvedRoof(ctx, cx, wallTop - 1, width * 1.32, height * 0.64, colors, Math.max(4, height * 0.2), { bells: colors.styleTag !== 'adobe' });
  return lights;
}

/** 楼阁：收分墙体、平座栏杆、拱窗花格、风铎飞檐、相轮塔刹 */
export function drawPagoda(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  width: number,
  tiers: number,
  colors: BuildColors,
  glow: string,
): Light[] {
  const t = tonesOf(colors);
  const lights: Light[] = [];
  let y = drawStonePlinth(ctx, cx, baseY, width * 0.94, 2, colors, t);
  let tierWidth = width;

  for (let i = 0; i < tiers; i++) {
    const wallH = tierWidth * 0.42;
    const halfBottom = tierWidth * 0.36;
    const halfTop = tierWidth * 0.3;

    // 平座栏杆（首层以上外挑木台与栏杆）
    if (i > 0) {
      ctx.fillStyle = t.woodDark;
      ctx.fillRect(cx - halfBottom * 1.22, y - 1.8, halfBottom * 2.44, 2);
      ctx.strokeStyle = t.wood;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(cx - halfBottom * 1.18, y - 5.2);
      ctx.lineTo(cx + halfBottom * 1.18, y - 5.2);
      for (let p = 0; p <= 4; p++) {
        const px = cx - halfBottom * 1.16 + (halfBottom * 2.32 * p) / 4;
        ctx.moveTo(px, y - 5.2);
        ctx.lineTo(px, y - 1.8);
      }
      ctx.stroke();
    }

    // 收分梯形墙身
    ctx.beginPath();
    ctx.moveTo(cx - halfBottom, y);
    ctx.lineTo(cx - halfTop, y - wallH);
    ctx.lineTo(cx + halfTop, y - wallH);
    ctx.lineTo(cx + halfBottom, y);
    ctx.closePath();
    ctx.fillStyle = colors.wall;
    ctx.fill();
    ctx.strokeStyle = fade(colors.shadow, 0.45);
    ctx.lineWidth = 0.7;
    ctx.stroke();

    // 右侧面阴影与角柱
    ctx.beginPath();
    ctx.moveTo(cx + halfTop * 0.28, y - wallH);
    ctx.lineTo(cx + halfTop, y - wallH);
    ctx.lineTo(cx + halfBottom, y);
    ctx.lineTo(cx + halfBottom * 0.28, y);
    ctx.closePath();
    ctx.fillStyle = fade(t.wallShade, 0.65);
    ctx.fill();
    ctx.fillStyle = t.wood;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + side * halfBottom - 1, y);
      ctx.lineTo(cx + side * halfTop - 0.9, y - wallH);
      ctx.lineTo(cx + side * halfTop + 0.9, y - wallH);
      ctx.lineTo(cx + side * halfBottom + 1, y);
      ctx.closePath();
      ctx.fill();
    }

    // 拱形花窗
    const winW = Math.max(4, tierWidth * 0.15);
    const winH = wallH * 0.52;
    const wy = y - wallH * 0.48;
    ctx.fillStyle = t.woodDark;
    ctx.beginPath();
    ctx.moveTo(cx - winW / 2 - 1, wy + winH / 2);
    ctx.lineTo(cx - winW / 2 - 1, wy - winH * 0.2);
    ctx.arc(cx, wy - winH * 0.2, winW / 2 + 1, Math.PI, 0);
    ctx.lineTo(cx + winW / 2 + 1, wy + winH / 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = fade(glow, 0.88);
    ctx.fillRect(cx - winW / 2, wy - winH * 0.2, winW, winH * 0.7);
    ctx.strokeStyle = fade(t.woodDark, 0.8);
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(cx, wy - winH * 0.48);
    ctx.lineTo(cx, wy + winH * 0.5);
    ctx.stroke();
    lights.push({ x: cx, y: wy, radius: 11, color: glow, strength: 0.68 });

    // 柱头斗拱与飞檐
    drawBracketRow(ctx, [cx - halfTop * 0.8, cx, cx + halfTop * 0.8], y - wallH, Math.max(0.5, tierWidth / 90), t, colors);
    curvedRoof(ctx, cx, y - wallH, tierWidth * 1.16, wallH * 0.54, colors, Math.max(3.5, tierWidth * 0.09), { bells: true });
    y -= wallH * 1.34;
    tierWidth *= 0.8;
  }

  // 塔刹：覆盆座 + 五重相轮 + 宝珠
  ctx.fillStyle = t.woodDark;
  ctx.beginPath();
  ctx.moveTo(cx - 5, y);
  ctx.lineTo(cx - 3.4, y - 4);
  ctx.lineTo(cx + 3.4, y - 4);
  ctx.lineTo(cx + 5, y);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = colors.trim;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let r = 0; r < 5; r++) {
    const rw = 3.8 - r * 0.65;
    const ry = y - 5.5 - r * 2.8;
    ctx.moveTo(cx - rw, ry);
    ctx.lineTo(cx + rw, ry);
  }
  ctx.moveTo(cx, y - 4);
  ctx.lineTo(cx, y - width * 0.32);
  ctx.stroke();
  ctx.fillStyle = colors.trim;
  ctx.beginPath();
  ctx.arc(cx, y - width * 0.32 - 1.5, 2.4, 0, TAU);
  ctx.fill();

  return lights;
}

/** 三间三楼牌坊山门：四柱、夹杆石鼓、大小三楼瓦顶、彩绘额枋匾额、宫灯、石阶栏杆 */
export function drawGate(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  width: number,
  height: number,
  colors: BuildColors,
  glow: string,
): Light[] {
  const t = tonesOf(colors);
  const lights: Light[] = [];
  const stepBase = drawStonePlinth(ctx, cx, baseY, width * 1.08, 3, colors, t);

  const pillarW = Math.max(4.5, width * 0.075);
  const innerX = width * 0.31;
  const outerX = width * 0.49;
  const innerTop = baseY - height * 0.94;
  const outerTop = baseY - height * 0.78;

  // 两侧外柱与内侧柱（先外后内层次分明）
  for (const side of [-1, 1]) {
    const ox = cx + side * outerX;
    const ix = cx + side * innerX;
    // 外柱
    ctx.fillStyle = t.wood;
    ctx.fillRect(ox - pillarW * 0.42, outerTop, pillarW * 0.84, stepBase - outerTop);
    // 内柱
    ctx.fillStyle = t.wood;
    ctx.fillRect(ix - pillarW / 2, innerTop, pillarW, stepBase - innerTop);
    ctx.fillStyle = fade(t.wallLight, 0.25);
    ctx.fillRect(ix - pillarW / 2, innerTop, pillarW * 0.26, stepBase - innerTop);

    // 夹杆石鼓座（抱鼓石）
    for (const px of [ox, ix]) {
      ctx.fillStyle = t.stoneDark;
      ctx.beginPath();
      ctx.moveTo(px - pillarW * 0.95, stepBase);
      ctx.lineTo(px - pillarW * 0.8, stepBase - height * 0.14);
      ctx.lineTo(px + pillarW * 0.8, stepBase - height * 0.14);
      ctx.lineTo(px + pillarW * 0.95, stepBase);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = t.stone;
      ctx.beginPath();
      ctx.arc(px, stepBase - height * 0.14, pillarW * 0.72, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = fade(colors.trim, 0.45);
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }

    // 次间小额枋与小楼屋顶
    const midX = (ox + ix) / 2;
    ctx.fillStyle = t.woodDark;
    ctx.fillRect(Math.min(ox, ix), outerTop + 2, Math.abs(ix - ox), height * 0.09);
    curvedRoof(ctx, midX, outerTop + 1, width * 0.3, height * 0.32, colors, 4);
  }

  // 明间大额枋与彩绘带
  const beamY = innerTop + height * 0.08;
  ctx.fillStyle = t.woodDark;
  ctx.fillRect(cx - innerX - pillarW / 2, beamY, innerX * 2 + pillarW, height * 0.12);
  ctx.fillStyle = colors.trim;
  ctx.fillRect(cx - innerX, beamY + 2, innerX * 2, 1.2);
  ctx.fillStyle = fade('#3f8f86', 0.8);
  ctx.fillRect(cx - innerX + 4, beamY + height * 0.07, innerX * 2 - 8, 1.5);

  // 匾额
  const pw = width * 0.22;
  const ph = height * 0.15;
  rrPath(ctx, cx - pw / 2, beamY + height * 0.04, pw, ph, 2);
  ctx.fillStyle = t.lacquer;
  ctx.fill();
  ctx.strokeStyle = colors.trim;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.fillStyle = colors.trim;
  ctx.beginPath();
  ctx.moveTo(cx, beamY + ph * 0.32 + height * 0.04);
  ctx.lineTo(cx + 3, beamY + ph * 0.62 + height * 0.04);
  ctx.lineTo(cx, beamY + ph * 0.92 + height * 0.04);
  ctx.lineTo(cx - 3, beamY + ph * 0.62 + height * 0.04);
  ctx.closePath();
  ctx.fill();

  // 明楼大屋顶
  curvedRoof(ctx, cx, innerTop + height * 0.04, width * 0.78, height * 0.5, colors, 7, { bells: true });

  // 宫灯悬挂两侧
  for (const side of [-1, 1]) {
    lights.push(drawLantern(ctx, cx + side * innerX * 0.78, beamY + height * 0.12, 0.95, glow, colors));
  }

  // 台阶两侧望柱头
  for (const side of [-1, 1]) {
    const px = cx + side * width * 0.42;
    ctx.fillStyle = t.stone;
    ctx.fillRect(px - 1.6, stepBase - height * 0.12, 3.2, height * 0.12);
    ctx.fillStyle = t.wallLight;
    ctx.beginPath();
    ctx.arc(px, stepBase - height * 0.12 - 1.5, 2.1, 0, TAU);
    ctx.fill();
  }

  return lights;
}

/** 民居群落：按地面深度排序后由远及近绘制，每户带台基、木柱、花窗、木门、瓦顶 */
export function drawHouses(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  spread: number,
  count: number,
  seed: number,
  colors: BuildColors,
  glow: string,
  surfaceYAt?: (x: number) => number,
): Light[] {
  const t = tonesOf(colors);
  const items: { x: number; y: number; width: number; height: number; i: number }[] = [];

  for (let i = 0; i < count; i++) {
    const u = count === 1 ? 0.5 : i / (count - 1);
    const x = cx - spread / 2 + spread * u + (hash01(i * 5 + 1, seed) - 0.5) * spread * 0.1;
    const width = 28 + hash01(i * 5 + 2, seed) * 18;
    const height = 18 + hash01(i * 5 + 3, seed) * 10;
    // 沿地面起伏贴合：只沿地面表面，不向上悬空
    const y = surfaceYAt ? surfaceYAt(x) : baseY + hash01(i * 5 + 4, seed) * 4;
    items.push({ x, y, width, height, i });
  }
  items.sort((a, b) => a.y - b.y);

  const lights: Light[] = [];
  for (const item of items) {
    const { x, y, width, height, i } = item;
    const houseBase = drawStonePlinth(ctx, x, y, width, 1, colors, t);
    const wallTop = houseBase - height;

    ctx.fillStyle = colors.wall;
    ctx.fillRect(x - width / 2, wallTop, width, houseBase - wallTop);
    ctx.fillStyle = fade(t.wallShade, 0.5);
    ctx.fillRect(x + width * 0.2, wallTop, width * 0.3, houseBase - wallTop);
    ctx.strokeStyle = fade(colors.shadow, 0.55);
    ctx.lineWidth = 0.7;
    ctx.strokeRect(x - width / 2, wallTop, width, houseBase - wallTop);

    // 木角柱与腰线
    ctx.fillStyle = t.wood;
    ctx.fillRect(x - width / 2, wallTop, 1.5, houseBase - wallTop);
    ctx.fillRect(x + width / 2 - 1.5, wallTop, 1.5, houseBase - wallTop);
    ctx.fillRect(x - width / 2, wallTop + 1, width, 1.2);

    // 门窗并排
    const doorW = Math.min(7, width * 0.24);
    drawWoodDoor(ctx, x + width * 0.18, houseBase, doorW, height * 0.68, colors, t);
    drawLatticeWindow(ctx, x - width * 0.2, wallTop + height * 0.5, Math.min(7, width * 0.24), height * 0.36, glow, colors, t);
    lights.push({ x: x - width * 0.2, y: wallTop + height * 0.5, radius: 9, color: glow, strength: 0.62 });

    // 小烟囱（约半数房屋）
    if (hash01(i * 9 + 7, seed) > 0.45 && colors.styleTag !== 'adobe') {
      ctx.fillStyle = t.stoneDark;
      ctx.fillRect(x + width * 0.28, wallTop - height * 0.48, 3.5, height * 0.3);
      ctx.fillStyle = t.stone;
      ctx.fillRect(x + width * 0.28 - 0.6, wallTop - height * 0.48 - 1, 4.7, 1.4);
    }

    curvedRoof(ctx, x, wallTop + 0.5, width * 1.3, height * 0.62, colors, Math.max(2.5, height * 0.16));

    // 屋前小竹篱/柴堆点缀
    if (hash01(i * 11 + 3, seed) > 0.5) {
      ctx.strokeStyle = fade(t.woodDark, 0.7);
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      const fx = x - width * 0.68;
      ctx.moveTo(fx, y - 3.5);
      ctx.lineTo(fx + 9, y - 3.5);
      for (let p = 0; p < 4; p++) {
        ctx.moveTo(fx + p * 3, y);
        ctx.lineTo(fx + p * 3, y - 4.5);
      }
      ctx.stroke();
    }
  }
  return lights;
}

/** 亭：石台、前后四柱、坐凳栏杆、梁上悬灯、攒尖飞檐宝顶 */
export function drawPavilion(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  width: number,
  height: number,
  colors: BuildColors,
  glow: string,
): Light[] {
  const t = tonesOf(colors);
  const floorY = drawStonePlinth(ctx, cx, baseY, width, 2, colors, t);
  const topY = floorY - height;

  // 后排柱（略暗）
  ctx.fillStyle = t.woodDark;
  ctx.fillRect(cx - width * 0.24 - 1.1, topY, 2.2, floorY - topY);
  ctx.fillRect(cx + width * 0.24 - 1.1, topY, 2.2, floorY - topY);

  // 梁上悬灯（先画灯，柱与栏杆在四周）
  const light = drawLantern(ctx, cx, topY + 1, 0.92, glow, colors);

  // 坐凳栏杆（美人靠）
  ctx.strokeStyle = t.wood;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - width * 0.36, floorY - height * 0.26);
  ctx.lineTo(cx + width * 0.36, floorY - height * 0.26);
  ctx.moveTo(cx - width * 0.36, floorY - height * 0.12);
  ctx.lineTo(cx + width * 0.36, floorY - height * 0.12);
  for (let i = 0; i <= 6; i++) {
    const rx = cx - width * 0.35 + (width * 0.7 * i) / 6;
    ctx.moveTo(rx, floorY - height * 0.26);
    ctx.lineTo(rx, floorY - height * 0.12);
  }
  ctx.stroke();

  // 前排柱与额枋
  ctx.fillStyle = t.wood;
  for (const side of [-1, 1]) {
    ctx.fillRect(cx + side * width * 0.36 - 1.5, topY, 3, floorY - topY);
    ctx.fillStyle = fade(t.wallLight, 0.3);
    ctx.fillRect(cx + side * width * 0.36 - 1.5, topY, 0.8, floorY - topY);
    ctx.fillStyle = t.wood;
  }
  ctx.fillStyle = t.woodDark;
  ctx.fillRect(cx - width * 0.4, topY - 1, width * 0.8, 3);
  ctx.fillStyle = colors.trim;
  ctx.fillRect(cx - width * 0.4, topY + 1.8, width * 0.8, 0.7);

  curvedRoof(ctx, cx, topY, width * 1.2, height * 0.72, colors, Math.max(4, width * 0.16), { bells: true });

  // 攒尖宝顶（宝珠 + 莲座）
  const apexY = topY - height * 0.72;
  ctx.fillStyle = colors.trim;
  ctx.beginPath();
  ctx.moveTo(cx - 3, apexY + 1);
  ctx.lineTo(cx + 3, apexY + 1);
  ctx.lineTo(cx, apexY - 3.5);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, apexY - 4.5, 2, 0, TAU);
  ctx.fill();

  return [light];
}

/** 松：树干分叉、根部接地影、四层松云团针叶盘（非简单三角） */
export function drawPine(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  height: number,
  colors: TreeColors,
): void {
  drawRootShadow(ctx, x, baseY, height * 0.46);
  // 微曲树干
  ctx.strokeStyle = colors.trunk;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1.8, height * 0.075);
  ctx.beginPath();
  ctx.moveTo(x, baseY);
  ctx.quadraticCurveTo(x - height * 0.04, baseY - height * 0.4, x + height * 0.02, baseY - height * 0.86);
  ctx.stroke();

  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const cy = baseY - height * (0.3 + t * 0.55);
    const half = height * (0.34 - t * 0.18);
    const thick = height * (0.1 - t * 0.02);
    // 松针底盘（墨绿）
    ctx.fillStyle = colors.leaf;
    ctx.beginPath();
    ctx.moveTo(x - half, cy);
    ctx.bezierCurveTo(x - half * 0.7, cy - thick * 1.4, x + half * 0.6, cy - thick * 1.5, x + half, cy - thick * 0.15);
    ctx.quadraticCurveTo(x + half * 0.5, cy + thick * 0.75, x, cy + thick * 0.6);
    ctx.quadraticCurveTo(x - half * 0.5, cy + thick * 0.8, x - half, cy);
    ctx.closePath();
    ctx.fill();
    // 受光上层（浅绿偏左上）
    ctx.fillStyle = i % 2 === 0 ? colors.leafLight : mix(colors.leaf, colors.leafLight, 0.65);
    ctx.beginPath();
    ctx.ellipse(x - half * 0.12, cy - thick * 0.55, half * 0.72, thick * 0.62, -0.06, 0, TAU);
    ctx.fill();
  }
}

function drawRootShadow(ctx: CanvasRenderingContext2D, x: number, baseY: number, width: number): void {
  ctx.fillStyle = 'rgba(12, 24, 20, 0.3)';
  ctx.beginPath();
  ctx.ellipse(x, baseY, width / 2, Math.max(1, width * 0.13), 0, 0, TAU);
  ctx.fill();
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
  surfaceYAt?: (x: number) => number,
): void {
  const items: { x: number; y: number; height: number }[] = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const x = cx - spread / 2 + spread * t + (hash01(i * 7 + 1, seed) - 0.5) * spread * 0.1;
    const height = minHeight + hash01(i * 7 + 2, seed) * (maxHeight - minHeight);
    const y = surfaceYAt ? surfaceYAt(x) : baseY;
    items.push({ x, y, height });
  }
  items.sort((a, b) => a.y - b.y);
  for (const item of items) drawPine(ctx, item.x, item.y, item.height, colors);
}

/** 遗迹：凿槽断柱、残缺额枋、倒地柱身、刻纹碎石与幽光 */
export function drawRuin(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  spread: number,
  seed: number,
  colors: BuildColors,
  glow: string,
): Light[] {
  const t = tonesOf(colors);
  const count = 4;
  const columns: { x: number; height: number; width: number; i: number }[] = [];
  for (let i = 0; i < count; i++) {
    const u = i / (count - 1);
    const x = cx - spread / 2 + spread * u;
    const height = 22 + hash01(i * 9 + 1, seed) * 36;
    const width = 9 + hash01(i * 9 + 2, seed) * 4;
    columns.push({ x, height, width, i });
  }

  // 后方残拱先画
  const leftCol = columns[1]!;
  const rightCol = columns[2]!;
  ctx.strokeStyle = t.stone;
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(leftCol.x + 3, baseY - leftCol.height + 4);
  ctx.quadraticCurveTo((leftCol.x + rightCol.x) / 2, baseY - leftCol.height - 20, rightCol.x - 3, baseY - rightCol.height + 6);
  ctx.stroke();
  ctx.strokeStyle = fade(colors.shadow, 0.5);
  ctx.lineWidth = 1;
  ctx.stroke();

  for (const c of columns) {
    const { x, height, width, i } = c;
    // 方形柱础与柱座线脚
    ctx.fillStyle = t.stoneDark;
    ctx.fillRect(x - width * 0.95, baseY - 3.5, width * 1.9, 3.5);
    ctx.fillStyle = t.stone;
    ctx.fillRect(x - width * 0.8, baseY - 5.5, width * 1.6, 2.5);
    // 破损锯齿柱顶
    ctx.beginPath();
    ctx.moveTo(x - width / 2, baseY - 5.5);
    ctx.lineTo(x - width / 2, baseY - height + 2);
    ctx.lineTo(x - width * 0.2, baseY - height - 2 - hash01(i, seed) * 3);
    ctx.lineTo(x + width * 0.18, baseY - height + 1);
    ctx.lineTo(x + width / 2, baseY - height - 1);
    ctx.lineTo(x + width / 2, baseY - 5.5);
    ctx.closePath();
    ctx.fillStyle = colors.wall;
    ctx.fill();
    // 背光半侧
    ctx.fillStyle = fade(t.wallShade, 0.6);
    ctx.fillRect(x + width * 0.1, baseY - height + 1, width * 0.4, height - 6.5);
    // 柱身凹槽（3 道竖向细槽线）
    ctx.strokeStyle = fade(colors.shadow, 0.38);
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (let f = 1; f <= 3; f++) {
      const fx = x - width / 2 + (width * f) / 4;
      ctx.moveTo(fx, baseY - 7);
      ctx.lineTo(fx, baseY - height + 4);
    }
    ctx.stroke();
    // 风化裂纹
    ctx.strokeStyle = fade(colors.shadow, 0.55);
    ctx.beginPath();
    const cy = baseY - height * 0.55;
    ctx.moveTo(x - width * 0.3, cy);
    ctx.lineTo(x + width * 0.1, cy + 4);
    ctx.lineTo(x - width * 0.1, cy + 8);
    ctx.stroke();
  }

  // 倒地断柱（带柱鼓环纹与接地暗面）
  const fx = cx + spread * 0.12;
  ctx.fillStyle = 'rgba(10, 20, 18, 0.28)';
  ctx.beginPath();
  ctx.ellipse(fx + 6, baseY - 1, spread * 0.22, 3.5, -0.15, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.translate(fx, baseY - 3);
  ctx.rotate(-0.14);
  ctx.fillStyle = t.stone;
  ctx.fillRect(-spread * 0.16, -6, spread * 0.32, 6);
  ctx.strokeStyle = fade(colors.shadow, 0.45);
  ctx.lineWidth = 0.8;
  for (let r = 0; r < 4; r++) {
    const rx = -spread * 0.14 + r * spread * 0.09;
    ctx.beginPath();
    ctx.moveTo(rx, -6);
    ctx.lineTo(rx, 0);
    ctx.stroke();
  }
  ctx.restore();

  // 刻面碎石
  for (let i = 0; i < 7; i++) {
    const x = cx - spread * 0.62 + hash01(i * 11 + 1, seed) * spread * 1.24;
    const sz = 3 + hash01(i * 11 + 2, seed) * 5;
    const y = baseY - hash01(i * 11 + 3, seed) * 2;
    ctx.fillStyle = t.stoneDark;
    ctx.fillRect(x, y - sz * 0.7, sz, sz * 0.7);
    ctx.fillStyle = t.stone;
    ctx.beginPath();
    ctx.moveTo(x, y - sz * 0.7);
    ctx.lineTo(x + sz * 0.5, y - sz);
    ctx.lineTo(x + sz, y - sz * 0.7);
    ctx.closePath();
    ctx.fill();
  }

  // 幽光苔痕
  ctx.strokeStyle = fade(glow, 0.5);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(leftCol.x - 2, baseY - 10);
  ctx.lineTo(leftCol.x + 1, baseY - 15);
  ctx.lineTo(leftCol.x - 1, baseY - 19);
  ctx.stroke();

  return [{ x: cx, y: baseY - 8, radius: 28, color: glow, strength: 0.5 }];
}

/** 梯田：田埂亮边 + 田内平行垄沟 + 禾苗细簇 */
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
    const y = baseY + t * 18;
    const half = (width / 2) * (1 - t * 0.1);
    const bandH = 7;
    ctx.beginPath();
    ctx.moveTo(cx - half, y - 5);
    ctx.quadraticCurveTo(cx, y - 10, cx + half, y - 5);
    ctx.lineTo(cx + half, y - 5 + bandH);
    ctx.quadraticCurveTo(cx, y - 10 + bandH, cx - half, y - 5 + bandH);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? field : mix(field, ridge, 0.18);
    ctx.fill();
    ctx.strokeStyle = ridge;
    ctx.lineWidth = 1;
    ctx.stroke();

    // 垄沟细线
    ctx.strokeStyle = fade(ridge, 0.42);
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    for (let r = 1; r <= 2; r++) {
      const ry = y - 5 + (bandH * r) / 3;
      ctx.moveTo(cx - half * 0.88, ry);
      ctx.quadraticCurveTo(cx, ry - 5, cx + half * 0.88, ry);
    }
    ctx.stroke();

    // 禾苗小点簇（一次路径描边）
    ctx.strokeStyle = fade(mix(field, '#e2f2b2', 0.5), 0.75);
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    const tufts = Math.max(4, Math.round(half / 12));
    for (let k = 0; k < tufts; k++) {
      const tx = cx - half * 0.8 + (half * 1.6 * k) / Math.max(1, tufts - 1);
      const ty = y - 3 + (k % 2);
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx - 1.2, ty - 3);
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx + 1.2, ty - 3.2);
    }
    ctx.stroke();
  }
}

/** 洞府：券石拱圈（楔形石环）、内凹深洞、门前石灯与幽光岩纹 */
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
  const archR = width * 0.5;
  // 外圈券石拱（厚拱环）
  ctx.beginPath();
  ctx.moveTo(cx - archR * 1.22, baseY);
  ctx.lineTo(cx - archR * 1.22, baseY - height * 0.42);
  ctx.quadraticCurveTo(cx, baseY - height * 1.42, cx + archR * 1.22, baseY - height * 0.42);
  ctx.lineTo(cx + archR * 1.22, baseY);
  ctx.closePath();
  ctx.fillStyle = mix(rim, dark, 0.55);
  ctx.fill();
  ctx.strokeStyle = fade(dark, 0.8);
  ctx.lineWidth = 1;
  ctx.stroke();

  // 楔形拱石分缝
  ctx.strokeStyle = fade(dark, 0.65);
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (let i = 1; i < 8; i++) {
    const u = i / 8;
    const angle = Math.PI * (1 - u);
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    const ox = cx + cosA * archR * 1.2;
    const oy = baseY - height * 0.42 - sinA * height * 0.56;
    const ix = cx + cosA * archR * 0.98;
    const iy = baseY - height * 0.42 - sinA * height * 0.38;
    ctx.moveTo(ox, oy);
    ctx.lineTo(ix, iy);
  }
  ctx.stroke();

  // 深洞内壁（两层内缩拱制造纵深）
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(cx - archR * 0.94, baseY);
  ctx.lineTo(cx - archR * 0.94, baseY - height * 0.4);
  ctx.quadraticCurveTo(cx, baseY - height * 1.14, cx + archR * 0.94, baseY - height * 0.4);
  ctx.lineTo(cx + archR * 0.94, baseY);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = fade(rim, 0.28);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(cx - archR * 0.74, baseY);
  ctx.lineTo(cx - archR * 0.74, baseY - height * 0.38);
  ctx.quadraticCurveTo(cx, baseY - height * 0.96, cx + archR * 0.74, baseY - height * 0.38);
  ctx.lineTo(cx + archR * 0.74, baseY);
  ctx.stroke();

  // 洞内幽光晶纹与门槛石
  ctx.strokeStyle = fade(glow, 0.62);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - archR * 0.4, baseY - height * 0.55);
  ctx.lineTo(cx - archR * 0.3, baseY - height * 0.68);
  ctx.lineTo(cx - archR * 0.36, baseY - height * 0.78);
  ctx.moveTo(cx + archR * 0.38, baseY - height * 0.4);
  ctx.lineTo(cx + archR * 0.46, baseY - height * 0.54);
  ctx.stroke();

  ctx.fillStyle = mix(rim, dark, 0.45);
  ctx.fillRect(cx - archR * 1.1, baseY - 2.5, archR * 2.2, 2.5);

  // 两侧石灯
  const lights: Light[] = [{ x: cx, y: baseY - height * 0.35, radius: width * 0.5, color: glow, strength: 0.72 }];
  for (const side of [-1, 1]) {
    const sx = cx + side * archR * 1.45;
    ctx.fillStyle = mix(rim, dark, 0.4);
    ctx.fillRect(sx - 2.4, baseY - 7, 4.8, 7);
    ctx.fillStyle = fade(glow, 0.9);
    ctx.fillRect(sx - 2, baseY - 11, 4, 4);
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(sx - 4, baseY - 11);
    ctx.lineTo(sx, baseY - 14.5);
    ctx.lineTo(sx + 4, baseY - 11);
    ctx.closePath();
    ctx.fill();
    lights.push({ x: sx, y: baseY - 9, radius: 11, color: glow, strength: 0.6 });
  }
  return lights;
}

/** 阔叶树：分叉树干、树根接地影、多叶团层次树冠（非圆饼剪影） */
export function drawRoundTree(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  height: number,
  colors: TreeColors,
): void {
  drawRootShadow(ctx, x, baseY, height * 0.58);
  const topY = baseY - height * 0.56;
  // 主树干与左右分枝
  ctx.strokeStyle = colors.trunk;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(2, height * 0.085);
  ctx.beginPath();
  ctx.moveTo(x, baseY);
  ctx.lineTo(x, baseY - height * 0.38);
  ctx.stroke();
  ctx.lineWidth = Math.max(1.2, height * 0.05);
  ctx.beginPath();
  ctx.moveTo(x, baseY - height * 0.26);
  ctx.lineTo(x - height * 0.16, topY);
  ctx.moveTo(x, baseY - height * 0.3);
  ctx.lineTo(x + height * 0.16, topY + height * 0.03);
  ctx.stroke();

  const cx = x;
  const cy = baseY - height * 0.66;
  // 背层深叶团
  ctx.fillStyle = mix(colors.leaf, colors.trunk, 0.18);
  ctx.beginPath();
  ctx.arc(cx - height * 0.18, cy + height * 0.06, height * 0.21, 0, TAU);
  ctx.arc(cx + height * 0.19, cy + height * 0.05, height * 0.22, 0, TAU);
  ctx.arc(cx, cy + height * 0.14, height * 0.23, 0, TAU);
  ctx.fill();

  // 主叶团（3 个大圆瓣）
  ctx.fillStyle = colors.leaf;
  ctx.beginPath();
  ctx.arc(cx - height * 0.14, cy - height * 0.04, height * 0.24, 0, TAU);
  ctx.arc(cx + height * 0.15, cy - height * 0.03, height * 0.24, 0, TAU);
  ctx.arc(cx, cy - height * 0.16, height * 0.25, 0, TAU);
  ctx.fill();

  // 顶部受光小叶团
  ctx.fillStyle = colors.leafLight;
  ctx.beginPath();
  ctx.arc(cx - height * 0.12, cy - height * 0.16, height * 0.15, 0, TAU);
  ctx.arc(cx + height * 0.08, cy - height * 0.24, height * 0.13, 0, TAU);
  ctx.arc(cx - height * 0.26, cy - height * 0.04, height * 0.1, 0, TAU);
  ctx.fill();

  // 叶片高光碎点（一小簇小椭圆增加叶簇质感）
  ctx.fillStyle = mix(colors.leafLight, '#ffffff', 0.12);
  for (let k = 0; k < 4; k++) {
    const lx = cx + (hash01(k + 2, Math.round(height * 13)) - 0.55) * height * 0.4;
    const ly = cy - height * (0.08 + hash01(k + 9, Math.round(height * 7)) * 0.22);
    ctx.beginPath();
    ctx.ellipse(lx, ly, height * 0.045, height * 0.03, -0.3, 0, TAU);
    ctx.fill();
  }
}

/** 枯树：锥形树干、分级粗细的多叉枝桠与根盘 */
export function drawDeadTree(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  height: number,
  colors: TreeColors,
): void {
  drawRootShadow(ctx, x, baseY, height * 0.36);
  ctx.lineCap = 'round';
  // 锥形主干轮廓
  ctx.fillStyle = colors.trunk;
  ctx.beginPath();
  ctx.moveTo(x - height * 0.055, baseY);
  ctx.quadraticCurveTo(x - height * 0.03, baseY - height * 0.4, x - height * 0.01, baseY - height * 0.88);
  ctx.lineTo(x + height * 0.015, baseY - height * 0.92);
  ctx.quadraticCurveTo(x + height * 0.035, baseY - height * 0.4, x + height * 0.06, baseY);
  ctx.closePath();
  ctx.fill();

  // 中枝与细枝分两级线宽
  ctx.strokeStyle = colors.trunk;
  ctx.lineWidth = Math.max(1.4, height * 0.042);
  ctx.beginPath();
  ctx.moveTo(x - height * 0.02, baseY - height * 0.38);
  ctx.lineTo(x - height * 0.24, baseY - height * 0.6);
  ctx.moveTo(x + height * 0.02, baseY - height * 0.5);
  ctx.lineTo(x + height * 0.25, baseY - height * 0.72);
  ctx.moveTo(x + height * 0.01, baseY - height * 0.66);
  ctx.lineTo(x - height * 0.14, baseY - height * 0.84);
  ctx.stroke();

  ctx.lineWidth = Math.max(0.7, height * 0.022);
  ctx.beginPath();
  ctx.moveTo(x - height * 0.24, baseY - height * 0.6);
  ctx.lineTo(x - height * 0.34, baseY - height * 0.76);
  ctx.moveTo(x - height * 0.2, baseY - height * 0.56);
  ctx.lineTo(x - height * 0.14, baseY - height * 0.72);
  ctx.moveTo(x + height * 0.25, baseY - height * 0.72);
  ctx.lineTo(x + height * 0.36, baseY - height * 0.86);
  ctx.moveTo(x + height * 0.22, baseY - height * 0.69);
  ctx.lineTo(x + height * 0.18, baseY - height * 0.88);
  ctx.moveTo(x - height * 0.12, baseY - height * 0.82);
  ctx.lineTo(x - height * 0.22, baseY - height * 0.94);
  ctx.stroke();
  ctx.lineCap = 'butt';
}

/** 晶簇：多面折光晶柱（受光面/背光面/晶脊高光）与根部岩座 */
export function drawSpike(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  height: number,
  colors: TreeColors,
): void {
  drawRootShadow(ctx, x, baseY, height * 0.52);
  for (let i = -1; i <= 1; i++) {
    const tall = height * (i === 0 ? 1 : 0.62);
    const half = height * (i === 0 ? 0.14 : 0.12);
    const px = x + i * height * 0.19;
    const lean = i * height * 0.04;
    // 左受光面
    ctx.fillStyle = colors.leafLight;
    ctx.beginPath();
    ctx.moveTo(px - half, baseY);
    ctx.lineTo(px + lean - half * 0.2, baseY - tall);
    ctx.lineTo(px + lean, baseY - tall * 0.88);
    ctx.lineTo(px, baseY);
    ctx.closePath();
    ctx.fill();
    // 右背光面
    ctx.fillStyle = colors.leaf;
    ctx.beginPath();
    ctx.moveTo(px, baseY);
    ctx.lineTo(px + lean, baseY - tall * 0.88);
    ctx.lineTo(px + lean - half * 0.2, baseY - tall);
    ctx.lineTo(px + half, baseY - tall * 0.08);
    ctx.lineTo(px + half * 0.8, baseY);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(px, baseY);
    ctx.lineTo(px + lean, baseY - tall * 0.88);
    ctx.stroke();
  }
  // 底部碎石基座
  ctx.fillStyle = colors.trunk;
  ctx.beginPath();
  ctx.ellipse(x, baseY, height * 0.28, height * 0.06, 0, 0, Math.PI);
  ctx.fill();
}

/** 在横向范围内排开植物，可按精确地表函数 surfaceYAt 逐株落地 */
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
  surfaceYAt?: (x: number) => number,
): void {
  const items: { x: number; y: number; height: number }[] = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const x = cx - spread / 2 + spread * t + (hash01(i * 7 + 1, seed) - 0.5) * spread * 0.1;
    const height = minHeight + hash01(i * 7 + 2, seed) * (maxHeight - minHeight);
    const y = surfaceYAt ? surfaceYAt(x) : baseY;
    items.push({ x, y, height });
  }
  items.sort((a, b) => a.y - b.y);
  for (const item of items) draw(item.x, item.y, item.height);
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
  ctx.strokeStyle = fade(color, 0.5);
  ctx.lineWidth = 1.3;
  for (let i = 0; i < rings; i++) {
    const k = 1 + i * 0.16;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * k, ry * k, 0, 0, Math.PI);
    ctx.stroke();
  }
}
