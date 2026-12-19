import type { Heat } from '../core/art';
import { fitCanvas } from './canvas';
import {
  ACQUIRE_ANIM_MS,
  ALCHEMY_ANIM_MS,
  BREAKTHROUGH_ANIM_MS,
  CHAPTER_ANIM_MS,
  CONFLICT_ANIM_MS,
  FORGE_ANIM_MS,
  GENERIC_ANIM_MS,
  TRAVEL_ANIM_MS,
  AnimationQueue,
  clamp01,
  easeInOutCubic,
  easeOutCubic,
  readAnimPref,
  readIntensityPref,
  scaleAnimDuration,
  segment,
  shouldPlayAnim,
  writeAnimPref,
  writeIntensityPref,
  type AnimClock,
  type AnimIntensity,
} from './anim-core';
import type { Point } from './map-render/layout';

export type AnimKind =
  | 'travel'
  | 'alchemy'
  | 'forge'
  | 'generic'
  | 'conflict'
  | 'breakthrough'
  | 'acquire'
  | 'chapter';

export interface ConflictAnimOptions {
  outcome: 'continue' | 'win' | 'retreat' | 'timeout' | 'down';
  /** 招式名 / 选项标签 */
  label: string;
  /** 本回合对敌方造成的伤害 */
  damage: number;
  enemyName: string;
  /** 敌方本回合是否出手 */
  enemyActed: boolean;
  intentLabel: string | null;
}

export interface BreakthroughAnimOptions {
  success: boolean;
  /** 成功后的境界名 / 失败提示 */
  title: string;
}

export interface AcquireAnimOptions {
  mode: 'reforge' | 'gain';
  label: string;
  sublabel: string;
  success: boolean;
}

export interface ChapterAnimOptions {
  title: string;
  subtitle: string;
}

export interface TravelAnimOptions {
  /** 出发地在视口中的像素坐标；进出秘境等换图场景传 null */
  from: Point | null;
  to: Point | null;
  destination: string;
}

export interface AlchemyAnimOptions {
  success: boolean;
  heat: Heat;
  recipeName: string;
  resultText: string;
}

export interface CraftFlashOptions {
  success: boolean;
}

type DrawFn = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  elapsed: number,
  lite: boolean,
) => void;

const HEAT_NAME: Record<Heat, string> = { wen: '文火', zhong: '中火', wu: '武火' };

const FONT_STACK = "'STKaiti', 'KaiTi', 'Kaiti SC', 'Noto Serif SC', 'Songti SC', 'SimSun', serif";

function browserClock(): AnimClock {
  return {
    now: () => performance.now(),
    setTimeout: (fn, ms) => window.setTimeout(fn, ms),
    clearTimeout: (id) => window.clearTimeout(id),
    requestFrame: (fn) => window.requestAnimationFrame(fn),
    cancelFrame: (id) => window.cancelAnimationFrame(id),
  };
}

function frac(value: number): number {
  return value - Math.floor(value);
}

/** 确定性伪随机，供云团与火星分布使用 */
function rand(index: number, seed: number): number {
  return frac(Math.abs(Math.sin(index * 12.9898 + seed * 78.233) * 43758.5453));
}

function quadPoint(from: Point, ctrl: Point, to: Point, t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * from.x + 2 * u * t * ctrl.x + t * t * to.x,
    y: u * u * from.y + 2 * u * t * ctrl.y + t * t * to.y,
  };
}

function clampToViewport(point: Point | null, width: number, height: number): Point | null {
  if (!point) return null;
  return {
    x: Math.min(width - 56, Math.max(56, point.x)),
    y: Math.min(height - 84, Math.max(84, point.y)),
  };
}

function drawRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  inner: number,
  outer: number,
  lineWidth: number,
  color: string,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1, (inner + outer) / 2), 0, Math.PI * 2);
  ctx.stroke();
}

/* ------------------------------------------------------------------ */
/* 通用水墨底与云海                                                      */
/* ------------------------------------------------------------------ */

/** 不透明墨幕：需要盖住下方事件卡/结算卡的动效先铺一层，再叠纹理与暗角 */
function drawInkVeil(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  strength: number,
): void {
  if (strength <= 0) return;
  ctx.fillStyle = `rgba(8,15,14,${0.985 * strength})`;
  ctx.fillRect(0, 0, width, height);
}

function drawInkBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  strength: number,
): void {
  if (strength <= 0) return;
  const base = ctx.createLinearGradient(0, 0, 0, height);
  base.addColorStop(0, `rgba(10,18,18,${0.74 * strength})`);
  base.addColorStop(0.5, `rgba(16,28,27,${0.42 * strength})`);
  base.addColorStop(1, `rgba(10,18,18,${0.82 * strength})`);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);

  const vignette = ctx.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * 0.24,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.72,
  );
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, `rgba(4,9,9,${0.58 * strength})`);
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
}

/** 大块柔边水墨云海横向流动（不是小粒子，而是整片雾带与云团） */
function drawInkCloudSea(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  strength: number,
  rgb = '141,192,175',
): void {
  for (let i = 0; i < 7; i++) {
    const speed = 0.12 + rand(i, 3) * 0.16;
    const x = ((((rand(i, 1) + progress * speed + i * 0.13) % 1.3) + 1.3) % 1.3 - 0.15) * width;
    const y = height * (0.06 + rand(i, 2) * 0.88);
    const radius = Math.min(width, height) * (0.16 + rand(i, 4) * 0.18);
    const blob = ctx.createRadialGradient(x, y, 0, x, y, radius);
    blob.addColorStop(0, `rgba(${rgb},${0.2 * strength})`);
    blob.addColorStop(0.55, `rgba(${rgb},${0.09 * strength})`);
    blob.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = blob;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1.7, 0.6);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawInkSwirl(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  progress: number,
  elapsed: number,
): void {
  for (let ring = 0; ring < 3; ring++) {
    const rr = radius * (0.55 + ring * 0.45);
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const angle = (i / 48) * Math.PI * 2 + progress * 4 + ring;
      const wobble = 1 + 0.16 * Math.sin(angle * 3 + ring * 2 + progress * 6);
      const x = cx + Math.cos(angle) * rr * wobble;
      const y = cy + Math.sin(angle) * rr * 0.62 * wobble;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = ring === 1 ? 'rgba(212,184,120,0.52)' : 'rgba(141,192,175,0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 1.1);
  glow.addColorStop(0, `rgba(212,184,120,${0.55 + 0.15 * Math.sin(elapsed / 160)})`);
  glow.addColorStop(1, 'rgba(212,184,120,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 1.1, 0, Math.PI * 2);
  ctx.fill();
}

/* ------------------------------------------------------------------ */
/* 旅途动画：水墨云海 + 路线 + 镜头式推拉 + 抵达揭示                      */
/* ------------------------------------------------------------------ */

function drawTravel(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  elapsed: number,
  options: TravelAnimOptions,
): void {
  const show = segment(progress, 0, 0.12);
  const fade = 1 - segment(progress, 0.86, 1);
  ctx.save();
  ctx.globalAlpha = clamp01(show * fade);

  drawInkBackdrop(ctx, width, height, 1);
  drawInkCloudSea(ctx, width, height, progress, 1);

  /** 上下两条墨浪横移，模拟镜头掠过云海 */
  for (let bandIndex = 0; bandIndex < 2; bandIndex++) {
    const dir = bandIndex === 0 ? 1 : -1;
    const shift = progress * Math.PI * 2 * dir;
    const baseY = bandIndex === 0 ? height * 0.16 : height * 0.88;
    const band = ctx.createLinearGradient(0, baseY - 110, 0, baseY + 110);
    band.addColorStop(0, 'rgba(10,18,18,0)');
    band.addColorStop(
      0.5,
      bandIndex === 0 ? 'rgba(141,192,175,0.11)' : 'rgba(212,184,120,0.08)',
    );
    band.addColorStop(1, 'rgba(10,18,18,0)');
    ctx.fillStyle = band;
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    for (let x = 0; x <= width; x += 48) {
      const y =
        baseY +
        Math.sin((x / width) * Math.PI * 2 + shift + bandIndex * 1.4) * 30 +
        Math.sin((x / width) * Math.PI * 4 - shift * 0.6) * 12;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(width, baseY + 150);
    ctx.lineTo(0, baseY + 150);
    ctx.closePath();
    ctx.fill();
  }

  /** 轻微镜头呼吸：远近云层位移不同，中心略放大 */
  const breathe = 1 + 0.035 * Math.sin(progress * Math.PI);
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(breathe, breathe);
  ctx.translate(-width / 2, -height / 2);

  const from = clampToViewport(options.from, width, height);
  const to = clampToViewport(options.to, width, height);
  const curve = easeInOutCubic(segment(progress, 0.06, 0.72));

  if (from && to) {
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const lift = Math.min(150, Math.max(34, distance * 0.24));
    const ctrl: Point = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 - lift };

    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.quadraticCurveTo(ctrl.x, ctrl.y, to.x, to.y);
    ctx.strokeStyle = 'rgba(212,184,120,0.24)';
    ctx.lineWidth = 5;
    ctx.setLineDash([10, 12]);
    ctx.stroke();
    ctx.setLineDash([]);

    if (curve > 0) {
      const steps = Math.max(2, Math.ceil(48 * curve));
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      for (let i = 1; i <= steps; i++) {
        const point = quadPoint(from, ctrl, to, (i / steps) * curve);
        ctx.lineTo(point.x, point.y);
      }
      ctx.strokeStyle = 'rgba(212,184,120,0.94)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    drawRing(ctx, from.x, from.y, 9, 15, 1.5, 'rgba(167,182,173,0.8)');
    drawRing(
      ctx,
      to.x,
      to.y,
      12,
      14 + 30 * segment(progress, 0.5, 0.95),
      2,
      `rgba(212,184,120,${0.35 + 0.55 * segment(progress, 0.35, 0.85)})`,
    );

    if (progress > 0.72) {
      const arrive = segment(progress, 0.72, 1);
      drawRing(ctx, to.x, to.y, 16, 20 + 54 * arrive, 2.4, `rgba(237,232,219,${0.65 * (1 - arrive)})`);
    }

    const head = quadPoint(from, ctrl, to, curve);
    const pulse = 10 + 4 * Math.sin(elapsed / 120);
    const glow = ctx.createRadialGradient(head.x, head.y, 0, head.x, head.y, pulse * 3.6);
    glow.addColorStop(0, 'rgba(255,250,236,0.95)');
    glow.addColorStop(0.32, 'rgba(212,184,120,0.62)');
    glow.addColorStop(1, 'rgba(212,184,120,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(head.x, head.y, pulse * 3.6, 0, Math.PI * 2);
    ctx.fill();

    /** 拖尾：沿已走路径回望的几段残影 */
    for (let i = 1; i <= 5; i++) {
      const trailT = Math.max(0, curve - i * 0.035);
      const trail = quadPoint(from, ctrl, to, trailT);
      ctx.fillStyle = `rgba(212,184,120,${0.3 - i * 0.045})`;
      ctx.beginPath();
      ctx.arc(trail.x, trail.y, 3.4 - i * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#ede8db';
    ctx.beginPath();
    ctx.arc(head.x, head.y, 4.4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    drawInkSwirl(ctx, width / 2, height * 0.46, Math.min(width, height) * 0.17, progress, elapsed);
  }

  ctx.restore();

  const fontSize = Math.max(18, Math.min(28, width * 0.032));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${fontSize}px ${FONT_STACK}`;
  const captionY = height * 0.8;
  ctx.fillStyle = 'rgba(8,16,15,0.82)';
  ctx.fillText(`前往 · ${options.destination}`, width / 2 + 1.5, captionY + 2);
  ctx.fillStyle = '#ede8db';
  ctx.fillText(`前往 · ${options.destination}`, width / 2, captionY);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 炼丹动画：丹炉 / 火候 / 成丹或炸炉                                     */
/* ------------------------------------------------------------------ */

function drawFurnaceFlames(
  ctx: CanvasRenderingContext2D,
  elapsed: number,
  charge: number,
  heatFactor: number,
  heat: Heat,
  life: number,
): void {
  const intensity = (0.24 + 0.76 * charge) * life;
  if (intensity <= 0.02) return;
  const count = heat === 'wu' ? 7 : heat === 'wen' ? 3 : 5;

  ctx.save();
  const baseGlow = ctx.createRadialGradient(0, 88, 4, 0, 88, 120 * heatFactor);
  baseGlow.addColorStop(0, `rgba(212,160,90,${0.3 * intensity})`);
  baseGlow.addColorStop(1, 'rgba(212,160,90,0)');
  ctx.fillStyle = baseGlow;
  ctx.beginPath();
  ctx.arc(0, 88, 120 * heatFactor, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < count; i++) {
    const offset = (i - (count - 1) / 2) * 21;
    const phase = elapsed / (heat === 'wu' ? 120 : 175) + i * 1.7;
    const swing = Math.sin(phase) * 9;
    const height = (44 + 24 * Math.sin(phase * 1.3 + i)) * heatFactor * intensity;
    const width = 14 + (i % 2) * 4;
    const baseY = 104;
    ctx.beginPath();
    ctx.moveTo(offset - width, baseY);
    ctx.bezierCurveTo(
      offset - width * 0.8,
      baseY - height * 0.45,
      offset + swing * 0.5 - 5,
      baseY - height * 0.75,
      offset + swing,
      baseY - height,
    );
    ctx.bezierCurveTo(
      offset + swing * 0.5 + 5,
      baseY - height * 0.72,
      offset + width * 0.8,
      baseY - height * 0.4,
      offset + width,
      baseY,
    );
    ctx.closePath();
    const flame = ctx.createLinearGradient(0, baseY, 0, baseY - height);
    flame.addColorStop(0, `rgba(155,75,62,${0.72 * intensity})`);
    flame.addColorStop(0.45, `rgba(201,139,74,${0.8 * intensity})`);
    flame.addColorStop(1, `rgba(232,205,138,${0.25 * intensity})`);
    ctx.fillStyle = flame;
    ctx.fill();
  }

  for (let i = 0; i < 2; i++) {
    const phase = elapsed / 210 + i * 2.1;
    const swing = Math.sin(phase) * 6;
    const height = (34 + 12 * Math.sin(phase * 1.4)) * heatFactor * intensity;
    ctx.beginPath();
    ctx.moveTo(-12 + i * 22, 102);
    ctx.quadraticCurveTo(-4 + swing, 102 - height * 0.6, swing, 102 - height);
    ctx.quadraticCurveTo(10 + swing, 102 - height * 0.5, 12 + i * 22, 102);
    ctx.closePath();
    ctx.fillStyle = `rgba(141,192,175,${0.34 * intensity})`;
    ctx.fill();
  }
  ctx.restore();
}

function drawFurnace(
  ctx: CanvasRenderingContext2D,
  options: AlchemyAnimOptions,
  progress: number,
  burst: number,
  settle: number,
): void {
  const success = options.success;

  /** 三足 */
  ctx.strokeStyle = '#8a6a3c';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (const [bx, lx] of [
    [-48, -64],
    [0, 0],
    [48, 64],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(bx, 56);
    ctx.lineTo(lx, 100);
    ctx.stroke();
  }
  ctx.fillStyle = '#a17f4b';
  for (const fx of [-64, 0, 64]) {
    ctx.beginPath();
    ctx.arc(fx, 102, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  /** 双耳 */
  ctx.strokeStyle = '#b08a4f';
  ctx.lineWidth = 5;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(side * 88, -12, 13, 0, Math.PI * 2);
    ctx.stroke();
  }

  /** 炉身 */
  const bodyGrad = ctx.createLinearGradient(-80, -20, 80, 70);
  bodyGrad.addColorStop(0, '#233835');
  bodyGrad.addColorStop(0.55, '#13211f');
  bodyGrad.addColorStop(1, '#0b1615');
  ctx.beginPath();
  ctx.moveTo(-80, -6);
  ctx.bezierCurveTo(-84, 34, -62, 66, 0, 68);
  ctx.bezierCurveTo(62, 66, 84, 34, 80, -6);
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = '#a17f4b';
  ctx.lineWidth = 3.4;
  ctx.stroke();

  /** 炉身云纹与鎏金细线 */
  ctx.strokeStyle = 'rgba(212,184,120,0.45)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-58, 18);
  ctx.quadraticCurveTo(0, 36, 58, 18);
  ctx.stroke();
  for (const cx of [-34, 0, 34]) {
    ctx.beginPath();
    ctx.arc(cx, 32, 8, 0.2, Math.PI * 1.5);
    ctx.stroke();
  }

  /** 炉口 */
  ctx.beginPath();
  ctx.ellipse(0, -8, 86, 17, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#172725';
  ctx.fill();
  ctx.strokeStyle = '#d4b878';
  ctx.lineWidth = 2.6;
  ctx.stroke();

  /** 炸炉裂纹与炉内红光 */
  if (!success && progress > 0.58) {
    const crack = segment(progress, 0.58, 0.68) * (1 - settle * 0.35);
    const inner = ctx.createRadialGradient(0, 20, 2, 0, 20, 58);
    inner.addColorStop(0, `rgba(232,140,100,${0.56 * crack})`);
    inner.addColorStop(1, 'rgba(155,75,62,0)');
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.ellipse(0, 22, 52, 40, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(237,170,120,${0.92 * crack})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-16, -4);
    ctx.lineTo(-6, 14);
    ctx.lineTo(-20, 27);
    ctx.lineTo(-6, 46);
    ctx.moveTo(14, 0);
    ctx.lineTo(27, 17);
    ctx.lineTo(18, 33);
    ctx.moveTo(30, 42);
    ctx.lineTo(44, 30);
    ctx.stroke();
  }

  /** 炉盖：成丹时轻抬，炸炉时掀飞 */
  const lidLift = success ? burst * 30 : burst * (56 + 22 * settle);
  const lidShift = success ? 0 : burst * 26;
  const lidRot = success ? 0 : burst * -0.62;
  ctx.save();
  ctx.translate(lidShift, -lidLift);
  ctx.rotate(lidRot);

  if (burst > 0.08) {
    const opening = ctx.createRadialGradient(0, -12, 2, 0, -12, 70);
    opening.addColorStop(0, success ? `rgba(237,224,180,${0.6 * burst})` : `rgba(240,150,110,${0.7 * burst})`);
    opening.addColorStop(1, 'rgba(212,184,120,0)');
    ctx.fillStyle = opening;
    ctx.beginPath();
    ctx.ellipse(0, -12, 68, 16, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.beginPath();
  ctx.moveTo(-74, -14);
  ctx.bezierCurveTo(-64, -48, -30, -64, 0, -66);
  ctx.bezierCurveTo(30, -64, 64, -48, 74, -14);
  ctx.closePath();
  ctx.fillStyle = '#1d2f2c';
  ctx.fill();
  ctx.strokeStyle = '#d4b878';
  ctx.lineWidth = 3.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-48, -30);
  ctx.bezierCurveTo(-30, -50, 30, -50, 48, -30);
  ctx.strokeStyle = 'rgba(212,184,120,0.5)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  const knob = ctx.createRadialGradient(-3, -79, 1, 0, -76, 11);
  knob.addColorStop(0, '#f0dbab');
  knob.addColorStop(1, '#a17f4b');
  ctx.fillStyle = knob;
  ctx.beginPath();
  ctx.arc(0, -76, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(237,232,219,0.5)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.restore();
}

function drawSpiritArcs(
  ctx: CanvasRenderingContext2D,
  progress: number,
  elapsed: number,
  charge: number,
): void {
  if (charge <= 0.05 || progress > 0.9) return;
  const alpha = charge * (1 - segment(progress, 0.84, 0.94));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const phase = ((elapsed / 900 + i * 0.25) % 1 + 1) % 1;
    const baseX = side * (116 + i * 14);
    const baseY = 38 + i * 8;
    ctx.beginPath();
    ctx.moveTo(baseX, baseY);
    ctx.bezierCurveTo(
      baseX,
      baseY - 64 - phase * 28,
      side * (34 + i * 6),
      14,
      side * 14,
      -4 - phase * 20,
    );
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(141,192,175,0.44)' : 'rgba(212,184,120,0.36)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}

function drawPills(
  ctx: CanvasRenderingContext2D,
  burst: number,
  settle: number,
  elapsed: number,
): void {
  const rise = easeOutCubic(burst);
  const pillAlpha = clamp01(burst * 1.2) * (1 - segment(settle, 0.65, 1) * 0.3);
  const positions = [
    { x: 0, y: -108, r: 15 },
    { x: -40, y: -84, r: 12 },
    { x: 40, y: -84, r: 12 },
  ];
  for (let i = 0; i < positions.length; i++) {
    const slot = positions[i];
    if (!slot) continue;
    const orbit = Math.sin(elapsed / 380 + i * 2.1) * 6;
    const x = slot.x + orbit;
    const y = slot.y - rise * 58 - Math.cos(elapsed / 420 + i) * 4;
    const radius = slot.r * (0.7 + 0.3 * rise);

    const glow = ctx.createRadialGradient(x, y, 0, x, y, radius * 2.8);
    glow.addColorStop(0, `rgba(237,232,219,${0.75 * pillAlpha})`);
    glow.addColorStop(0.45, `rgba(212,184,120,${0.5 * pillAlpha})`);
    glow.addColorStop(1, 'rgba(212,184,120,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, radius * 2.8, 0, Math.PI * 2);
    ctx.fill();

    const body = ctx.createRadialGradient(
      x - radius * 0.35,
      y - radius * 0.4,
      radius * 0.1,
      x,
      y,
      radius,
    );
    body.addColorStop(0, `rgba(255,247,224,${pillAlpha})`);
    body.addColorStop(0.45, `rgba(226,190,120,${pillAlpha})`);
    body.addColorStop(1, `rgba(140,98,44,${pillAlpha})`);
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(237,232,219,${0.55 * pillAlpha})`;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, y, radius * 0.55, 0.3 + i, 2.2 + i);
    ctx.strokeStyle = `rgba(141,192,175,${0.62 * pillAlpha})`;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
}

function drawBurstDebris(
  ctx: CanvasRenderingContext2D,
  burst: number,
  settle: number,
  elapsed: number,
): void {
  const alpha = clamp01(burst) * (1 - segment(settle, 0, 0.78));
  if (alpha <= 0.01) return;

  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + 0.4 + elapsed / 2400;
    const dist = burst * (42 + (i % 3) * 28);
    const x = Math.cos(angle) * dist;
    const y = -30 + Math.sin(angle) * dist * 0.7 - settle * 40;
    const radius = (18 + (i % 3) * 8) * (0.6 + settle * 0.95);
    const smoke = ctx.createRadialGradient(x, y, 0, x, y, radius);
    smoke.addColorStop(0, `rgba(126,116,106,${0.36 * alpha})`);
    smoke.addColorStop(0.6, `rgba(74,68,62,${0.2 * alpha})`);
    smoke.addColorStop(1, 'rgba(60,55,50,0)');
    ctx.fillStyle = smoke;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + 0.2;
    const dist = 26 + burst * (72 + (i % 4) * 18);
    const x = Math.cos(angle) * dist;
    const y = -14 + Math.sin(angle) * dist * 0.6 - burst * 26;
    ctx.fillStyle =
      i % 2 === 0 ? `rgba(232,160,110,${0.85 * alpha})` : `rgba(237,210,150,${0.8 * alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  const ringRadius = 30 + burst * 124;
  ctx.strokeStyle = `rgba(201,139,120,${0.58 * (1 - settle) * alpha})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, -14, ringRadius, 0, Math.PI * 2);
  ctx.stroke();
}

function drawHeatTrack(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  width: number,
  charge: number,
  heat: Heat,
  success: boolean,
  progress: number,
): void {
  const left = cx - width / 2;
  const fill = success ? easeOutCubic(charge) : easeOutCubic(charge) * segment(progress, 0.56, 0.66);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(212,184,120,0.28)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.lineTo(left + width, y);
  ctx.stroke();

  if (fill > 0) {
    ctx.strokeStyle = success ? '#d4b878' : '#c98b78';
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(left + width * fill, y);
    ctx.stroke();
  }

  const labels: Heat[] = ['wen', 'zhong', 'wu'];
  for (let i = 0; i < labels.length; i++) {
    const tx = left + (width * i) / 2;
    const active = labels[i] === heat;
    ctx.fillStyle = active ? '#ede8db' : 'rgba(167,182,173,0.55)';
    ctx.beginPath();
    ctx.arc(tx, y, active ? 4.5 : 3, 0, Math.PI * 2);
    ctx.fill();
  }

  if (fill > 0) {
    const headX = left + width * fill;
    const glow = ctx.createRadialGradient(headX, y, 0, headX, y, 14);
    glow.addColorStop(0, success ? 'rgba(237,232,219,0.9)' : 'rgba(201,139,120,0.9)');
    glow.addColorStop(1, 'rgba(212,184,120,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(headX, y, 14, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawAlchemy(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  elapsed: number,
  options: AlchemyAnimOptions,
): void {
  const show = easeOutCubic(segment(progress, 0, 0.16));
  const fade = 1 - segment(progress, 0.9, 1);
  const success = options.success;

  ctx.save();
  ctx.globalAlpha = clamp01(fade);
  drawInkBackdrop(ctx, width, height, show * 0.84);
  drawInkCloudSea(
    ctx,
    width,
    height,
    progress * 0.6,
    show * 0.8,
    success ? '141,192,175' : '201,139,120',
  );

  const scale = Math.min(width, height) / 620;
  const cx = width / 2;
  const cy = height * 0.54;
  const charge = easeOutCubic(segment(progress, 0.04, 0.52));
  const burst = segment(progress, 0.56, 0.78);
  const settle = segment(progress, 0.78, 0.96);
  const heatFactor = options.heat === 'wen' ? 0.62 : options.heat === 'wu' ? 1.28 : 0.92;
  const shakeAmp = success ? 0 : segment(progress, 0.58, 0.68) * (1 - segment(progress, 0.82, 0.94));
  const shakeX = Math.sin(elapsed / 18) * 5 * shakeAmp * scale;
  const shakeY = Math.cos(elapsed / 23) * 3 * shakeAmp * scale;

  /** 成丹金光 / 炸炉红晕 */
  if (progress > 0.52) {
    const haloRadius = (120 + 160 * burst) * scale;
    const halo = ctx.createRadialGradient(cx, cy - 30 * scale, 0, cx, cy - 30 * scale, haloRadius);
    if (success) {
      halo.addColorStop(0, `rgba(212,184,120,${0.42 * burst * fade})`);
      halo.addColorStop(0.5, `rgba(141,192,175,${0.16 * burst * fade})`);
      halo.addColorStop(1, 'rgba(212,184,120,0)');
    } else {
      halo.addColorStop(0, `rgba(201,139,120,${0.5 * burst * (1 - settle * 0.5) * fade})`);
      halo.addColorStop(0.5, `rgba(155,75,62,${0.24 * burst * fade})`);
      halo.addColorStop(1, 'rgba(155,75,62,0)');
    }
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy - 30 * scale, haloRadius, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.translate(cx + shakeX, cy + shakeY);
  ctx.scale(scale, scale);

  const shadow = ctx.createRadialGradient(0, 118, 4, 0, 118, 132);
  shadow.addColorStop(0, 'rgba(0,0,0,0.52)');
  shadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.ellipse(0, 118, 130, 26, 0, 0, Math.PI * 2);
  ctx.fill();

  drawFurnaceFlames(
    ctx,
    elapsed,
    charge,
    heatFactor,
    options.heat,
    success ? 1 - settle * 0.35 : 1 - settle * 0.72,
  );
  drawFurnace(ctx, options, progress, burst, settle);
  drawSpiritArcs(ctx, progress, elapsed, charge);

  if (success && progress > 0.6) drawPills(ctx, burst, settle, elapsed);
  if (!success && progress > 0.6) drawBurstDebris(ctx, burst, settle, elapsed);
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const titleY = height - 122;
  const titleSize = Math.max(16, Math.min(24, width * 0.028));

  /** 底部墨色签条：托住标题、火候与结算文字，避免与顶栏/任务面板叠字 */
  const ribbon = ctx.createLinearGradient(0, titleY - 38, 0, titleY + 44);
  ribbon.addColorStop(0, 'rgba(8,16,15,0)');
  ribbon.addColorStop(0.35, 'rgba(8,16,15,0.78)');
  ribbon.addColorStop(0.75, 'rgba(8,16,15,0.78)');
  ribbon.addColorStop(1, 'rgba(8,16,15,0)');
  ctx.fillStyle = ribbon;
  ctx.fillRect(Math.max(0, width / 2 - 180), titleY - 38, Math.min(width, 360), 82);

  const resultIn = easeOutCubic(segment(progress, 0.74, 0.86));
  const titleOut = 1 - segment(progress, 0.72, 0.8);
  if (titleOut > 0.01) {
    ctx.save();
    ctx.globalAlpha = clamp01(titleOut);
    ctx.font = `600 ${titleSize}px ${FONT_STACK}`;
    ctx.fillStyle = 'rgba(212,184,120,0.94)';
    ctx.fillText(`${options.recipeName} · ${HEAT_NAME[options.heat]}`, width / 2, titleY);
    ctx.restore();
  }
  drawHeatTrack(
    ctx,
    width / 2,
    titleY + titleSize * 1.35,
    Math.min(220, width * 0.42),
    charge,
    options.heat,
    success,
    progress,
  );

  if (progress > 0.74) {
    const resultSize = Math.max(20, Math.min(32, width * 0.038));
    ctx.save();
    ctx.globalAlpha = clamp01(fade * resultIn);
    ctx.font = `700 ${resultSize}px ${FONT_STACK}`;
    ctx.fillStyle = success ? '#d4b878' : '#c98b78';
    ctx.fillText(options.resultText, width / 2, titleY + 2);
    ctx.restore();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 其它工艺的最小通用反馈                                                */
/* ------------------------------------------------------------------ */

function drawCraftFlash(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  forging: boolean,
  options: CraftFlashOptions,
): void {
  const fade = 1 - segment(progress, 0.7, 1);
  ctx.save();
  ctx.globalAlpha = clamp01(fade);
  drawInkBackdrop(ctx, width, height, 0.45);

  const cx = width / 2;
  const cy = height * 0.52;
  const burst = easeOutCubic(clamp01(segment(progress, 0, 0.55)));
  const rgb = options.success ? '212,184,120' : '201,139,120';
  const ringRadius = 20 + burst * (forging ? 92 : 64);

  ctx.strokeStyle = `rgba(${rgb},${0.7 * (1 - progress * 0.7)})`;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
  ctx.stroke();

  const sparks = forging ? 10 : 5;
  for (let i = 0; i < sparks; i++) {
    const angle = (i / sparks) * Math.PI * 2 + 0.3;
    const inner = ringRadius * 0.35;
    const outer = ringRadius * (0.85 + 0.35 * rand(i, 5));
    ctx.strokeStyle = `rgba(${rgb},${0.78 * (1 - progress)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
    ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
    ctx.stroke();
  }

  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 36);
  glow.addColorStop(0, `rgba(237,232,219,${0.72 * (1 - progress)})`);
  glow.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, 36, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 冲突动效：招式 / 受击 / 敌方意图 / 胜负撤退                           */
/* ------------------------------------------------------------------ */

function drawInkFigure(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  lean = 0,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(lean);
  ctx.scale(scale, scale);

  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.ellipse(0, 60, 46, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  /** 墨青道袍 + 鎏金衣襟腰带 */
  ctx.beginPath();
  ctx.moveTo(-26, 50);
  ctx.bezierCurveTo(-30, 16, -20, -6, 0, -8);
  ctx.bezierCurveTo(20, -6, 30, 16, 26, 50);
  ctx.bezierCurveTo(14, 58, -14, 58, -26, 50);
  ctx.closePath();
  const robe = ctx.createLinearGradient(0, -10, 0, 56);
  robe.addColorStop(0, '#27423f');
  robe.addColorStop(1, '#142522');
  ctx.fillStyle = robe;
  ctx.fill();
  ctx.strokeStyle = 'rgba(212,184,120,0.72)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(212,184,120,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-22, 22);
  ctx.lineTo(22, 22);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-8, -4);
  ctx.lineTo(0, 14);
  ctx.lineTo(8, -4);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, -28, 13, 0, Math.PI * 2);
  ctx.fillStyle = '#e9e1cc';
  ctx.fill();
  ctx.strokeStyle = 'rgba(212,184,120,0.8)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -38, 7, Math.PI, Math.PI * 2);
  ctx.fillStyle = '#1b2c2a';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-10, -40);
  ctx.lineTo(10, -40);
  ctx.strokeStyle = '#d4b878';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

function drawEnemyFigure(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  alpha: number,
  hitFlash: number,
): void {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.globalAlpha = clamp01(alpha);

  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(0, 58, 48, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  /** 敌方：浓墨妖影，轮廓带尖角与赤目 */
  ctx.beginPath();
  ctx.moveTo(-34, 52);
  ctx.bezierCurveTo(-46, 24, -30, -2, -18, -18);
  ctx.lineTo(-26, -44);
  ctx.lineTo(-8, -30);
  ctx.lineTo(0, -48);
  ctx.lineTo(10, -28);
  ctx.lineTo(28, -42);
  ctx.lineTo(20, -14);
  ctx.bezierCurveTo(44, 6, 44, 32, 30, 52);
  ctx.bezierCurveTo(16, 60, -18, 60, -34, 52);
  ctx.closePath();
  const body = ctx.createLinearGradient(0, -46, 0, 58);
  body.addColorStop(0, hitFlash > 0.01 ? '#8a4b40' : '#37262c');
  body.addColorStop(1, hitFlash > 0.01 ? '#5e2b26' : '#191317');
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = hitFlash > 0.05 ? 'rgba(240,170,130,0.9)' : 'rgba(201,139,120,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const eye = 0.65 + 0.35 * Math.sin(hitFlash * Math.PI);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * 11, -4, 6, 3.2, side * -0.25, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(232,120,96,${0.85 * eye})`;
    ctx.fill();
  }
  ctx.restore();
}

interface OutcomeBanner {
  char: string;
  text: string;
  color: string;
}

function resolveBanner(outcome: ConflictAnimOptions['outcome']): OutcomeBanner | null {
  switch (outcome) {
    case 'win':
      return { char: '胜', text: '胜负已分', color: '#e7cf96' };
    case 'retreat':
      return { char: '退', text: '脱离冲突', color: '#b9c8bf' };
    case 'timeout':
      return { char: '尽', text: '回合已尽', color: '#b9c8bf' };
    case 'down':
      return { char: '竭', text: '仙力耗尽', color: '#e0a08a' };
    default:
      return null;
  }
}

function drawOutcomeSeal(
  ctx: CanvasRenderingContext2D,
  width: number,
  cy: number,
  scale: number,
  banner: OutcomeBanner,
  reveal: number,
  progress: number,
): void {
  const fade = 1 - segment(progress, 0.88, 1);
  const r = (38 + 12 * (1 - reveal)) * scale;
  ctx.save();
  ctx.globalAlpha = clamp01(reveal * fade);
  ctx.translate(width / 2, cy);
  ctx.scale(0.8 + 0.2 * reveal, 0.8 + 0.2 * reveal);

  const halo = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 2.6);
  halo.addColorStop(0, 'rgba(212,184,120,0.34)');
  halo.addColorStop(1, 'rgba(212,184,120,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, r * 2.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = banner.color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(40 * scale)}px ${FONT_STACK}`;
  ctx.fillStyle = banner.color;
  ctx.fillText(banner.char, 0, 3);

  ctx.font = `600 ${Math.round(18 * scale)}px ${FONT_STACK}`;
  ctx.fillStyle = 'rgba(237,232,219,0.92)';
  ctx.fillText(banner.text, 0, r + 28 * scale);
  ctx.restore();
}

function drawConflict(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  elapsed: number,
  options: ConflictAnimOptions,
  lite: boolean,
): void {
  const show = easeOutCubic(segment(progress, 0, 0.12));
  const fade = 1 - segment(progress, 0.88, 1);
  const scale = Math.max(0.8, Math.min(1.85, Math.min(width, height) / 430));
  const baseY = height * 0.58;
  const playerX = width * 0.27;
  const enemyX = width * 0.73;

  ctx.save();
  ctx.globalAlpha = clamp01(show * fade);
  /** 深墨底盖住下方的事件结算卡，收尾淡出后再露出结算 */
  drawInkVeil(ctx, width, height, 1);
  drawInkBackdrop(ctx, width, height, 0.94);

  ctx.strokeStyle = 'rgba(167,182,173,0.24)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(width * 0.08, baseY + 60 * scale);
  ctx.quadraticCurveTo(width * 0.5, baseY + 48 * scale, width * 0.92, baseY + 60 * scale);
  ctx.stroke();

  const retreat = options.outcome === 'retreat';
  const isWin = options.outcome === 'win';
  const winT = segment(progress, 0.5, 0.92);
  const retreatT = easeOutCubic(segment(progress, 0.12, 0.85));

  if (retreat) drawInkCloudSea(ctx, width, height, progress * 1.2, 0.9);

  /** 敌方意图预警：敌方头顶赤色灵光 */
  if (options.enemyActed && !retreat && !isWin && progress < 0.62) {
    const pulse = 0.5 + 0.5 * Math.sin(elapsed / 90);
    const glow = ctx.createRadialGradient(
      enemyX,
      baseY - 30 * scale,
      4,
      enemyX,
      baseY - 30 * scale,
      96 * scale,
    );
    glow.addColorStop(0, `rgba(201,120,100,${0.28 + 0.16 * pulse})`);
    glow.addColorStop(1, 'rgba(201,120,100,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(enemyX, baseY - 30 * scale, 96 * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  const lunge = retreat ? 0 : Math.sin(clamp01(segment(progress, 0.12, 0.74)) * Math.PI);
  const playerXNow = playerX - retreatT * width * 0.16 + lunge * 52 * scale;

  /** 招式：金色弧光从修士斩向敌方 */
  if (!retreat && progress > 0.12 && progress < 0.72) {
    const sweep = easeOutCubic(segment(progress, 0.12, 0.4));
    const arcFade = 1 - segment(progress, 0.42, 0.72);
    const sx = playerXNow + 26 * scale;
    const ex = enemyX - 30 * scale;
    const cx = sx + (ex - sx) * (0.25 + 0.75 * sweep);
    const cy = baseY - 28 * scale;
    ctx.save();
    ctx.globalAlpha = clamp01(ctx.globalAlpha * arcFade);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(212,184,120,0.5)';
    ctx.lineWidth = 14 * scale;
    ctx.beginPath();
    ctx.arc(cx, cy, 64 * scale, -1.15, 0.35);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(248,236,200,1)';
    ctx.lineWidth = 4.5 * scale;
    ctx.beginPath();
    ctx.arc(cx, cy, 64 * scale, -1.05, 0.25);
    ctx.stroke();
    ctx.restore();
  }

  /** 命中爆裂 */
  const hit = segment(progress, 0.34, 0.82);
  const hitFlash = progress > 0.34 ? Math.sin(clamp01(segment(progress, 0.34, 0.8)) * Math.PI) : 0;
  if (progress > 0.34 && !retreat) {
    const ix = enemyX - 10 * scale;
    const iy = baseY - 24 * scale;
    const ringR = (14 + 64 * easeOutCubic(hit)) * scale;
    ctx.strokeStyle = `rgba(237,210,150,${0.75 * (1 - hit)})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(ix, iy, ringR, 0, Math.PI * 2);
    ctx.stroke();
    const rays = lite ? 4 : 9;
    for (let i = 0; i < rays; i++) {
      const angle = rand(i, 7) * Math.PI * 2;
      const inner = ringR * 0.5;
      const outer = ringR * (1.0 + 0.5 * rand(i, 9));
      ctx.strokeStyle = `rgba(245,232,196,${0.6 * (1 - hit)})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(ix + Math.cos(angle) * inner, iy + Math.sin(angle) * inner);
      ctx.lineTo(ix + Math.cos(angle) * outer, iy + Math.sin(angle) * outer);
      ctx.stroke();
    }
  }

  /** 敌方败退：墨影消散 */
  const enemyAlpha = isWin ? 1 - easeOutCubic(winT) : 1;
  const recoil = retreat || isWin ? 0 : Math.sin(clamp01(segment(progress, 0.36, 0.82)) * Math.PI) * 22 * scale;
  ctx.save();
  if (isWin) {
    ctx.translate(enemyX + winT * 18 * scale, baseY);
    ctx.rotate(winT * 0.12);
    ctx.translate(-enemyX, -baseY);
  }
  drawEnemyFigure(ctx, enemyX + recoil, baseY, scale, enemyAlpha, hitFlash);
  ctx.restore();

  drawInkFigure(ctx, playerXNow, baseY, scale, lunge * 0.1);

  /** 伤害飘字 */
  if (!retreat && options.damage > 0 && progress > 0.32) {
    const float = easeOutCubic(segment(progress, 0.32, 0.92));
    const dmgAlpha = 1 - segment(progress, 0.72, 0.95);
    ctx.save();
    ctx.globalAlpha = clamp01(dmgAlpha);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(30 * scale)}px ${FONT_STACK}`;
    const dmgY = baseY - 108 * scale - float * 44 * scale;
    ctx.fillStyle = 'rgba(8,16,15,0.8)';
    ctx.fillText(`-${options.damage}`, enemyX + 1.5, dmgY + 2);
    ctx.fillStyle = '#f0d597';
    ctx.fillText(`-${options.damage}`, enemyX, dmgY);
    ctx.restore();
  }

  /** 敌方出手的赤色回击闪光 */
  if (options.enemyActed && !retreat && !isWin && progress > 0.34 && progress < 0.74) {
    const ret = segment(progress, 0.34, 0.74);
    const alpha = Math.sin(ret * Math.PI);
    ctx.save();
    ctx.globalAlpha = clamp01(alpha) * 0.5;
    const beam = ctx.createLinearGradient(enemyX, baseY - 30 * scale, playerXNow, baseY - 30 * scale);
    beam.addColorStop(0, 'rgba(232,120,96,0.7)');
    beam.addColorStop(1, 'rgba(232,120,96,0)');
    ctx.strokeStyle = beam;
    ctx.lineWidth = 5 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(enemyX - 24 * scale, baseY - 34 * scale);
    ctx.lineTo(
      enemyX - 24 * scale - (enemyX - playerXNow - 40 * scale) * easeOutCubic(ret),
      baseY - 26 * scale,
    );
    ctx.stroke();
    ctx.restore();
  }

  /** 顶部：敌方名与意图 */
  const topIn = easeOutCubic(segment(progress, 0, 0.16));
  ctx.save();
  ctx.globalAlpha = clamp01(ctx.globalAlpha * smoothFade(progress, 0.78, 0.95));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${Math.max(14, Math.min(20, width * 0.02))}px ${FONT_STACK}`;
  ctx.fillStyle = 'rgba(201,160,140,0.9)';
  const intentText = options.enemyActed && options.intentLabel ? ` · ${options.intentLabel}` : '';
  ctx.fillText(`${options.enemyName}${intentText}`, width / 2, height * 0.16);
  ctx.restore();

  /** 底部招式名 */
  if (options.label) {
    const capIn = easeOutCubic(segment(progress, 0.06, 0.24)) * smoothFade(progress, 0.8, 0.96);
    const capY = height - 96;
    const ribbon = ctx.createLinearGradient(0, capY - 32, 0, capY + 32);
    ribbon.addColorStop(0, 'rgba(8,16,15,0)');
    ribbon.addColorStop(0.5, 'rgba(8,16,15,0.72)');
    ribbon.addColorStop(1, 'rgba(8,16,15,0)');
    ctx.save();
    ctx.globalAlpha = clamp01(ctx.globalAlpha * capIn);
    ctx.fillStyle = ribbon;
    ctx.fillRect(0, capY - 32, width, 64);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.max(18, Math.min(28, width * 0.032))}px ${FONT_STACK}`;
    ctx.fillStyle = retreat ? '#b9c8bf' : '#e7cf96';
    ctx.fillText(options.label, width / 2, capY);
    ctx.restore();
  }

  /** 胜负 / 撤退 / 力竭 印章横幅 */
  const banner = resolveBanner(options.outcome);
  if (banner) {
    const bannerIn = easeOutCubic(segment(progress, 0.5, 0.72));
    if (bannerIn > 0.01) {
      drawOutcomeSeal(ctx, width, height * 0.36, scale, banner, bannerIn, progress);
    }
  }

  ctx.restore();
}

function smoothFade(progress: number, from: number, to: number): number {
  return 1 - segment(progress, from, to);
}

/* ------------------------------------------------------------------ */
/* 突破雷劫动效                                                         */
/* ------------------------------------------------------------------ */

function drawSeatedFigure(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  aura: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(0, 42, 62, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  const halo = ctx.createRadialGradient(0, -10, 4, 0, -10, 110);
  halo.addColorStop(0, `rgba(212,184,120,${0.3 * aura})`);
  halo.addColorStop(1, 'rgba(212,184,120,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, -10, 110, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-46, 40);
  ctx.bezierCurveTo(-40, 6, -22, -12, 0, -14);
  ctx.bezierCurveTo(22, -12, 40, 6, 46, 40);
  ctx.bezierCurveTo(24, 48, -24, 48, -46, 40);
  ctx.closePath();
  const robe = ctx.createLinearGradient(0, -16, 0, 44);
  robe.addColorStop(0, '#2b4744');
  robe.addColorStop(1, '#13221f');
  ctx.fillStyle = robe;
  ctx.fill();
  ctx.strokeStyle = 'rgba(212,184,120,0.78)';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(212,184,120,0.5)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-36, 22);
  ctx.quadraticCurveTo(0, 32, 36, 22);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, -30, 14, 0, Math.PI * 2);
  ctx.fillStyle = '#ece4cf';
  ctx.fill();
  ctx.strokeStyle = 'rgba(212,184,120,0.8)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -42, 7, Math.PI, Math.PI * 2);
  ctx.fillStyle = '#1a2a28';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-11, -44);
  ctx.lineTo(11, -44);
  ctx.strokeStyle = '#d4b878';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

function drawLightningBolt(
  ctx: CanvasRenderingContext2D,
  from: Point,
  to: Point,
  seed: number,
  width: number,
  color: string,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  const steps = 6;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const jitter = i === steps ? 0 : (rand(i, seed) - 0.5) * 46;
    ctx.lineTo(from.x + (to.x - from.x) * t + jitter, from.y + (to.y - from.y) * t);
  }
  ctx.stroke();
  ctx.restore();
}

function drawBreakthrough(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  elapsed: number,
  options: BreakthroughAnimOptions,
  lite: boolean,
): void {
  const show = easeOutCubic(segment(progress, 0, 0.14));
  const fade = 1 - segment(progress, 0.88, 1);
  const success = options.success;
  const scale = Math.max(0.62, Math.min(1.3, Math.min(width, height) / 620));
  const cx = width / 2;
  const cy = height * 0.56;
  const charge = easeOutCubic(segment(progress, 0, 0.22));
  const storm = segment(progress, 0.12, 0.56);
  const burst = easeOutCubic(segment(progress, 0.54, 0.8));
  const settle = segment(progress, 0.8, 1);

  ctx.save();
  ctx.globalAlpha = clamp01(fade);
  /** 深墨底盖住突破结算卡，动画收尾后露出 */
  drawInkVeil(ctx, width, height, show);
  drawInkBackdrop(ctx, width, height, show * 0.96);
  drawInkCloudSea(ctx, width, height, progress, show * 1.05, success ? '141,192,175' : '201,139,120');

  /** 上压黑云 */
  const cloudAlpha = show * (success ? 1 - burst * 0.75 : 1 - settle * 0.4);
  if (cloudAlpha > 0.02) {
    const cloud = ctx.createLinearGradient(0, 0, 0, height * 0.34);
    cloud.addColorStop(0, `rgba(8,14,14,${0.82 * cloudAlpha})`);
    cloud.addColorStop(1, 'rgba(8,14,14,0)');
    ctx.fillStyle = cloud;
    ctx.fillRect(0, 0, width, height * 0.34);
  }

  /** 雷劫：自天顶劈向修士的闪电 */
  const boltCount = lite ? 2 : 4;
  if (storm > 0 && progress < 0.78) {
    const boltFade = smoothFade(progress, 0.66, 0.78);
    for (let i = 0; i < boltCount; i++) {
      const flicker = Math.sin(elapsed / 46 + i * 2.3) > -0.25;
      if (!flicker) continue;
      const topX = cx + (rand(i, 11) - 0.5) * width * 0.36;
      const bottomX = cx + (rand(i, 13) - 0.5) * 90 * scale;
      const bottomY = cy - 42 * scale;
      const trig = Math.sin(clamp01(storm) * Math.PI);
      ctx.save();
      ctx.globalAlpha = clamp01(ctx.globalAlpha * boltFade * trig * (0.55 + 0.45 * rand(i, 17)));
      drawLightningBolt(
        ctx,
        { x: topX, y: height * 0.04 },
        { x: bottomX, y: bottomY },
        i + 3,
        (success ? 3.4 : 4.2) * scale,
        success ? '#f4e6bd' : '#f0a98e',
      );
      ctx.restore();
    }
  }

  /** 打坐修士与护体灵光 */
  const shield = success ? 1 + burst * 1.6 : 1 - settle * 0.5;
  drawSeatedFigure(ctx, cx, cy, scale, clamp01(charge * shield));

  if (success && progress > 0.52) {
    /** 金光柱自顶而下与破境金环 */
    const pillarW = (86 + 60 * burst) * scale;
    const pillar = ctx.createLinearGradient(cx, cy - height * 0.5, cx, cy + 80 * scale);
    pillar.addColorStop(0, 'rgba(237,224,180,0)');
    pillar.addColorStop(0.55, `rgba(237,224,180,${0.3 * burst})`);
    pillar.addColorStop(1, `rgba(212,184,120,${0.12 * burst})`);
    ctx.fillStyle = pillar;
    ctx.fillRect(cx - pillarW / 2, 0, pillarW, cy + 80 * scale);

    for (let ring = 0; ring < 2; ring++) {
      const rr = (30 + 140 * burst + ring * 46 * burst) * scale;
      ctx.strokeStyle = `rgba(237,210,150,${(0.7 - ring * 0.25) * (1 - settle * 0.4)})`;
      ctx.lineWidth = 3 - ring;
      ctx.beginPath();
      ctx.ellipse(cx, cy - 12 * scale, rr, rr * 0.36, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    const rays = lite ? 6 : 12;
    for (let i = 0; i < rays; i++) {
      const angle = (i / rays) * Math.PI * 2 + elapsed / 900;
      const inner = (52 + 30 * burst) * scale;
      const outer = inner + (36 + 34 * rand(i, 21)) * burst * scale;
      ctx.strokeStyle = `rgba(237,224,180,${0.5 * burst * (1 - settle * 0.6)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * inner, cy - 6 * scale + Math.sin(angle) * inner * 0.7);
      ctx.lineTo(cx + Math.cos(angle) * outer, cy - 6 * scale + Math.sin(angle) * outer * 0.7);
      ctx.stroke();
    }
  }

  if (!success && progress > 0.56) {
    /** 失败：红雾与震波 */
    const shock = segment(progress, 0.56, 0.9);
    ctx.strokeStyle = `rgba(201,139,120,${0.6 * (1 - shock)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy - 10 * scale, (24 + 120 * easeOutCubic(shock)) * scale, 0, Math.PI * 2);
    ctx.stroke();
    const mist = ctx.createRadialGradient(cx, cy - 20 * scale, 6, cx, cy - 20 * scale, 150 * scale);
    mist.addColorStop(0, `rgba(155,75,62,${0.36 * (1 - settle * 0.5)})`);
    mist.addColorStop(1, 'rgba(155,75,62,0)');
    ctx.fillStyle = mist;
    ctx.beginPath();
    ctx.arc(cx, cy - 20 * scale, 150 * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  /** 底部墨色签条与标题 */
  const titleY = height - 112;
  const ribbon = ctx.createLinearGradient(0, titleY - 40, 0, titleY + 42);
  ribbon.addColorStop(0, 'rgba(8,16,15,0)');
  ribbon.addColorStop(0.35, 'rgba(8,16,15,0.78)');
  ribbon.addColorStop(0.75, 'rgba(8,16,15,0.78)');
  ribbon.addColorStop(1, 'rgba(8,16,15,0)');
  ctx.fillStyle = ribbon;
  ctx.fillRect(Math.max(0, width / 2 - 200), titleY - 40, Math.min(width, 400), 74);

  const titleIn = easeOutCubic(segment(progress, 0.56, 0.76));
  ctx.save();
  ctx.globalAlpha = clamp01(titleIn * fade);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.max(22, Math.min(34, width * 0.04))}px ${FONT_STACK}`;
  ctx.fillStyle = success ? '#e7cf96' : '#e0a08a';
  ctx.fillText(options.title, width / 2, titleY - 8);
  ctx.font = `600 ${Math.max(13, Math.min(17, width * 0.02))}px ${FONT_STACK}`;
  ctx.fillStyle = success ? 'rgba(185,200,191,0.9)' : 'rgba(201,160,140,0.85)';
  ctx.fillText(success ? '雷劫已过，道基更固' : '道心受创，修为有损', width / 2, titleY + 22);
  ctx.restore();

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 获得 / 重铸动效（卷轴展开）                                           */
/* ------------------------------------------------------------------ */

function drawAcquire(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  elapsed: number,
  options: AcquireAnimOptions,
  lite: boolean,
): void {
  const show = easeOutCubic(segment(progress, 0, 0.16));
  const fade = 1 - segment(progress, 0.84, 1);
  const scale = Math.max(0.64, Math.min(1.24, Math.min(width, height) / 620));
  const cx = width / 2;
  const cy = height * 0.46;
  const unroll = easeOutCubic(segment(progress, 0.04, 0.42));
  const maxW = Math.min(width * 0.66, 470) * scale;
  const halfW = Math.max(14, (maxW / 2) * unroll);
  const heightBox = Math.min(height * 0.3, 150) * scale;
  const top = cy - heightBox / 2;
  const accent = options.success ? '212,184,120' : '201,139,120';

  ctx.save();
  ctx.globalAlpha = clamp01(fade);
  drawInkBackdrop(ctx, width, height, show * 0.4);

  const glowR = Math.max(halfW * 1.4, 120 * scale);
  const glow = ctx.createRadialGradient(cx, cy, 10, cx, cy, glowR);
  glow.addColorStop(0, `rgba(${accent},${0.3 * unroll})`);
  glow.addColorStop(1, `rgba(${accent},0)`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
  ctx.fill();

  /** 卷面 */
  const paper = ctx.createLinearGradient(0, top, 0, top + heightBox);
  paper.addColorStop(0, `rgba(239,229,204,${0.95 * show})`);
  paper.addColorStop(0.5, `rgba(224,210,178,${0.95 * show})`);
  paper.addColorStop(1, `rgba(196,177,140,${0.95 * show})`);
  ctx.fillStyle = paper;
  ctx.beginPath();
  ctx.roundRect(cx - halfW, top, halfW * 2, heightBox, 6 * scale);
  ctx.fill();
  ctx.strokeStyle = `rgba(${accent},0.75)`;
  ctx.lineWidth = 2;
  ctx.stroke();

  const innerW = Math.max(0, halfW * 2 - 20 * scale);
  if (innerW > 4) {
    ctx.strokeStyle = `rgba(${accent},0.4)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(cx - halfW + 10 * scale, top + 10 * scale, innerW, heightBox - 20 * scale, 4 * scale);
    ctx.stroke();
  }

  /** 轴杆 */
  for (const side of [-1, 1]) {
    const rx = cx + side * halfW;
    const rod = ctx.createLinearGradient(rx - 8 * scale, 0, rx + 8 * scale, 0);
    rod.addColorStop(0, '#6e4f2a');
    rod.addColorStop(0.5, '#d4b878');
    rod.addColorStop(1, '#6e4f2a');
    ctx.fillStyle = rod;
    ctx.beginPath();
    ctx.roundRect(rx - 6 * scale, top - 14 * scale, 12 * scale, heightBox + 28 * scale, 6 * scale);
    ctx.fill();
    for (const endY of [top - 14 * scale, top + heightBox + 14 * scale]) {
      ctx.beginPath();
      ctx.arc(rx, endY, 9 * scale, 0, Math.PI * 2);
      ctx.fillStyle = '#a17f4b';
      ctx.fill();
      ctx.strokeStyle = 'rgba(240,219,171,0.7)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  /** 中心灵物：重铸为星环锤形，获得为灵珠 */
  const orbY = cy - 16 * scale;
  const orbIn = easeOutCubic(segment(progress, 0.28, 0.52));
  if (orbIn > 0.01) {
    const radius = (20 + 6 * Math.sin(elapsed / 180)) * scale * orbIn;
    const halo = ctx.createRadialGradient(cx, orbY, 2, cx, orbY, radius * 3.4);
    halo.addColorStop(0, `rgba(255,248,224,${0.85 * orbIn})`);
    halo.addColorStop(0.4, `rgba(${accent},${0.6 * orbIn})`);
    halo.addColorStop(1, `rgba(${accent},0)`);
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, orbY, radius * 3.4, 0, Math.PI * 2);
    ctx.fill();

    const body = ctx.createRadialGradient(cx - radius * 0.35, orbY - radius * 0.4, 1, cx, orbY, radius);
    body.addColorStop(0, `rgba(255,248,224,${orbIn})`);
    body.addColorStop(0.5, `rgba(${accent},${orbIn})`);
    body.addColorStop(1, `rgba(120,84,38,${orbIn})`);
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(cx, orbY, radius, 0, Math.PI * 2);
    ctx.fill();

    if (options.mode === 'reforge') {
      ctx.strokeStyle = `rgba(${accent},${0.8 * orbIn})`;
      ctx.lineWidth = 2 * scale;
      ctx.beginPath();
      ctx.arc(cx, orbY, radius * 1.7, elapsed / 260, elapsed / 260 + Math.PI * 1.15);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, orbY, radius * 1.7, elapsed / 260 + Math.PI, elapsed / 260 + Math.PI * 2.15);
      ctx.stroke();
      ctx.strokeStyle = `rgba(${accent},${0.85 * orbIn})`;
      ctx.lineWidth = 2.4 * scale;
      ctx.beginPath();
      ctx.moveTo(cx - 16 * scale, orbY - 16 * scale);
      ctx.lineTo(cx + 16 * scale, orbY + 16 * scale);
      ctx.stroke();
      ctx.fillStyle = `rgba(${accent},${orbIn})`;
      ctx.beginPath();
      ctx.roundRect(cx - 26 * scale, orbY - 26 * scale, 22 * scale, 12 * scale, 3 * scale);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(cx, orbY, radius * 0.55, 0.4 + elapsed / 900, 2.4 + elapsed / 900);
      ctx.strokeStyle = `rgba(141,192,175,${0.8 * orbIn})`;
      ctx.lineWidth = 1.6 * scale;
      ctx.stroke();
    }

    const sparkles = lite ? 5 : 11;
    for (let i = 0; i < sparkles; i++) {
      const angle = rand(i, 23) * Math.PI * 2 + elapsed / 1500;
      const dist = (36 + 70 * rand(i, 29)) * scale * orbIn;
      const px = cx + Math.cos(angle) * dist;
      const py = orbY + Math.sin(angle) * dist * 0.72 - segment(progress, 0.3, 0.9) * 22 * scale;
      const twinkle = 0.4 + 0.6 * Math.abs(Math.sin(elapsed / 130 + i));
      ctx.fillStyle = `rgba(255,244,214,${0.75 * twinkle * orbIn})`;
      ctx.beginPath();
      ctx.arc(px, py, (1.6 + rand(i, 31) * 1.6) * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** 卷面文字 */
  const textIn = easeOutCubic(segment(progress, 0.34, 0.58));
  ctx.save();
  ctx.globalAlpha = clamp01(ctx.globalAlpha * textIn);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#2f2b22';
  ctx.font = `700 ${Math.max(16, Math.min(22, width * 0.026))}px ${FONT_STACK}`;
  ctx.fillText(options.label, cx, cy + heightBox * 0.24 + 4);
  ctx.fillStyle = 'rgba(60,54,42,0.82)';
  ctx.font = `600 ${Math.max(11, Math.min(14, width * 0.018))}px ${FONT_STACK}`;
  ctx.fillText(options.sublabel, cx, cy + heightBox * 0.24 + 26 * scale);
  ctx.restore();

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 章节完成 / 钩子过场动效                                               */
/* ------------------------------------------------------------------ */

function drawChapter(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  elapsed: number,
  options: ChapterAnimOptions,
  lite: boolean,
): void {
  const show = easeOutCubic(segment(progress, 0, 0.14));
  const fade = 1 - segment(progress, 0.86, 1);
  const scale = Math.max(0.66, Math.min(1.25, Math.min(width, height) / 620));
  const cx = width / 2;
  const cy = height * 0.42;
  const bandH = 118 * scale;
  const sweep = easeOutCubic(segment(progress, 0.04, 0.44));
  const left = cx - width * 0.56;
  const right = left + width * 1.12 * sweep;

  ctx.save();
  ctx.globalAlpha = clamp01(fade);
  /** 墨幕盖住下方的钩子/任务卡，过场结束后再露出卡片 */
  drawInkVeil(ctx, width, height, show);
  drawInkBackdrop(ctx, width, height, show * 0.9);
  drawInkCloudSea(ctx, width, height, progress * 0.8, show * 0.55);

  /** 横向墨笔扫过 */
  if (sweep > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(left, cy - bandH * 0.36);
    ctx.quadraticCurveTo(cx, cy - bandH * 0.56, right, cy - bandH * 0.42);
    ctx.quadraticCurveTo(right + bandH * 0.22, cy, right, cy + bandH * 0.42);
    ctx.quadraticCurveTo(cx, cy + bandH * 0.56, left, cy + bandH * 0.36);
    ctx.quadraticCurveTo(left - bandH * 0.14, cy, left, cy - bandH * 0.36);
    ctx.closePath();
    const band = ctx.createLinearGradient(0, cy - bandH * 0.55, 0, cy + bandH * 0.55);
    band.addColorStop(0, 'rgba(22,40,37,0.9)');
    band.addColorStop(0.5, 'rgba(12,24,23,0.94)');
    band.addColorStop(1, 'rgba(22,40,37,0.9)');
    ctx.fillStyle = band;
    ctx.fill();
    ctx.strokeStyle = 'rgba(212,184,120,0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  /** 标题与副题 */
  const titleIn = easeOutCubic(segment(progress, 0.24, 0.52));
  if (titleIn > 0.01) {
    ctx.save();
    ctx.globalAlpha = clamp01(ctx.globalAlpha * titleIn);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.max(22, Math.min(36, width * 0.042))}px ${FONT_STACK}`;
    const offset = (1 - titleIn) * 18 * scale;
    ctx.fillStyle = 'rgba(6,12,12,0.75)';
    ctx.fillText(options.title, cx + 2, cy - 8 * scale + offset + 2);
    ctx.fillStyle = '#e7cf96';
    ctx.fillText(options.title, cx, cy - 8 * scale + offset);
    ctx.font = `600 ${Math.max(12, Math.min(16, width * 0.02))}px ${FONT_STACK}`;
    ctx.fillStyle = 'rgba(185,200,191,0.88)';
    ctx.fillText(options.subtitle, cx, cy + 24 * scale + offset);
    ctx.restore();
  }

  /** 朱砂印章 */
  const stamp = easeOutCubic(segment(progress, 0.46, 0.64));
  if (stamp > 0.01) {
    const size = 46 * scale;
    const sx = Math.min(width - size / 2 - 10, cx + Math.max(110, options.title.length * 9 * scale));
    const sy = cy - 34 * scale;
    ctx.save();
    ctx.globalAlpha = clamp01(ctx.globalAlpha * stamp);
    ctx.translate(sx, sy);
    ctx.rotate(-0.12);
    ctx.scale(0.7 + 0.3 * stamp, 0.7 + 0.3 * stamp);
    ctx.fillStyle = 'rgba(155,75,62,0.92)';
    ctx.beginPath();
    ctx.roundRect(-size / 2, -size / 2, size, size, 6 * scale);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,219,171,0.75)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#f3ecdc';
    ctx.font = `700 ${Math.round(24 * scale)}px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('章', 0, 2);
    ctx.restore();
  }

  /** 细金流光扫过章条 */
  const shimmer = segment(progress, 0.5, 0.86);
  if (shimmer > 0 && shimmer < 1) {
    const x = left + (right - left) * shimmer;
    const beam = ctx.createLinearGradient(x - 60 * scale, 0, x + 60 * scale, 0);
    beam.addColorStop(0, 'rgba(237,224,180,0)');
    beam.addColorStop(0.5, 'rgba(237,224,180,0.32)');
    beam.addColorStop(1, 'rgba(237,224,180,0)');
    ctx.fillStyle = beam;
    ctx.fillRect(x - 60 * scale, cy - bandH * 0.44, 120 * scale, bandH * 0.88);
  }

  /** 墨点飞溅 */
  const flecks = lite ? 4 : 9;
  const fleckFade = 1 - segment(progress, 0.5, 0.9);
  for (let i = 0; i < flecks; i++) {
    const fx = left + (right - left) * ((i + 0.5) / flecks);
    const fy = cy + (rand(i, 37) - 0.5) * bandH * 1.25;
    ctx.fillStyle = `rgba(212,184,120,${0.4 * fleckFade})`;
    ctx.beginPath();
    ctx.arc(fx, fy, 1.6 + rand(i, 41) * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  void elapsed;
}

/* ------------------------------------------------------------------ */
/* 对外控制器                                                           */
/* ------------------------------------------------------------------ */

export interface SceneAnimatorElements {
  layer: HTMLElement;
  canvas: HTMLCanvasElement;
  hint: HTMLElement;
}

/**
 * 场景动画播放器：独占一张覆盖画布，队列串行播放；
 * 设置开关、系统减弱动效、?anim=0 与无 DOM 环境均走立即完成路径。
 */
export class SceneAnimator {
  private readonly layer: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly hint: HTMLElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly queue: AnimationQueue;
  private enabled: boolean;
  private intensity: AnimIntensity;
  private reduced: boolean;
  private readonly search: string;
  private readonly reducedQuery: MediaQueryList | null;
  private kind: AnimKind | null = null;
  private frameDraw: DrawFn | null = null;
  private width = 1;
  private height = 1;

  constructor(elements: SceneAnimatorElements) {
    this.layer = elements.layer;
    this.canvas = elements.canvas;
    this.hint = elements.hint;
    this.ctx = this.canvas.getContext('2d');

    let storage: Storage | null = null;
    try {
      storage = window.localStorage;
    } catch {
      storage = null;
    }
    this.enabled = readAnimPref(storage);
    this.intensity = readIntensityPref(storage);
    this.search = typeof location === 'undefined' ? '' : location.search;
    this.reducedQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    this.reduced = this.reducedQuery?.matches ?? false;

    this.queue = new AnimationQueue(browserClock(), () => this.effectiveEnabled());

    this.layer.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('resize', this.handleResize);
    this.reducedQuery?.addEventListener?.('change', this.handleReducedChange);
    document.addEventListener('visibilitychange', this.handleVisibility);
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  isReducedMotion(): boolean {
    return this.reduced;
  }

  isActive(): boolean {
    return this.kind !== null;
  }

  currentKind(): AnimKind | null {
    return this.kind;
  }

  /** 当前实际是否会播放（设置开启且未被系统减弱动效或 ?anim=0 降级） */
  effectiveEnabled(): boolean {
    return shouldPlayAnim({
      hasDom: this.ctx !== null,
      enabled: this.enabled,
      reducedMotion: this.reduced,
      search: this.search,
    });
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    let storage: Storage | null = null;
    try {
      storage = window.localStorage;
    } catch {
      storage = null;
    }
    writeAnimPref(storage, enabled);
    if (!enabled) this.skip();
  }

  getIntensity(): AnimIntensity {
    return this.intensity;
  }

  setIntensity(intensity: AnimIntensity): void {
    this.intensity = intensity;
    let storage: Storage | null = null;
    try {
      storage = window.localStorage;
    } catch {
      storage = null;
    }
    writeIntensityPref(storage, intensity);
  }

  playTravel(options: TravelAnimOptions): Promise<boolean> {
    return this.enqueue('travel', TRAVEL_ANIM_MS, (ctx, w, h, progress, elapsed) => {
      drawTravel(ctx, w, h, progress, elapsed, options);
    });
  }

  playAlchemy(options: AlchemyAnimOptions): Promise<boolean> {
    return this.enqueue('alchemy', ALCHEMY_ANIM_MS, (ctx, w, h, progress, elapsed) => {
      drawAlchemy(ctx, w, h, progress, elapsed, options);
    });
  }

  playForge(options: CraftFlashOptions): Promise<boolean> {
    return this.enqueue('forge', FORGE_ANIM_MS, (ctx, w, h, progress) => {
      drawCraftFlash(ctx, w, h, progress, true, options);
    });
  }

  playGeneric(options: CraftFlashOptions): Promise<boolean> {
    return this.enqueue('generic', GENERIC_ANIM_MS, (ctx, w, h, progress) => {
      drawCraftFlash(ctx, w, h, progress, false, options);
    });
  }

  playConflict(options: ConflictAnimOptions): Promise<boolean> {
    return this.enqueue('conflict', CONFLICT_ANIM_MS, (ctx, w, h, progress, elapsed, lite) => {
      drawConflict(ctx, w, h, progress, elapsed, options, lite);
    });
  }

  playBreakthrough(options: BreakthroughAnimOptions): Promise<boolean> {
    return this.enqueue('breakthrough', BREAKTHROUGH_ANIM_MS, (ctx, w, h, progress, elapsed, lite) => {
      drawBreakthrough(ctx, w, h, progress, elapsed, options, lite);
    });
  }

  playAcquire(options: AcquireAnimOptions): Promise<boolean> {
    return this.enqueue('acquire', ACQUIRE_ANIM_MS, (ctx, w, h, progress, elapsed, lite) => {
      drawAcquire(ctx, w, h, progress, elapsed, options, lite);
    });
  }

  playChapter(options: ChapterAnimOptions): Promise<boolean> {
    return this.enqueue('chapter', CHAPTER_ANIM_MS, (ctx, w, h, progress, elapsed, lite) => {
      drawChapter(ctx, w, h, progress, elapsed, options, lite);
    });
  }

  /** 跳过当前动画 */
  skip(): boolean {
    return this.queue.skip();
  }

  /** 中止当前与排队中的全部动画 */
  skipAll(): void {
    this.queue.skipAll();
  }

  private enqueue(kind: AnimKind, duration: number, draw: DrawFn): Promise<boolean> {
    return this.queue.play({
      duration: scaleAnimDuration(duration, this.intensity),
      onStart: () => {
        this.kind = kind;
        this.frameDraw = draw;
        this.layer.hidden = false;
        this.layer.dataset.kind = kind;
        this.layer.dataset.intensity = this.intensity;
        this.hint.hidden = false;
        this.resize();
      },
      draw: (progress, elapsed) => this.paint(progress, elapsed),
      onEnd: () => {
        this.kind = null;
        this.frameDraw = null;
        this.layer.hidden = true;
        delete this.layer.dataset.kind;
        delete this.layer.dataset.intensity;
        const ctx = this.ctx;
        if (ctx) ctx.clearRect(0, 0, this.width, this.height);
      },
    });
  }

  private paint(progress: number, elapsed: number): void {
    const ctx = this.ctx;
    const draw = this.frameDraw;
    if (!ctx || !draw) return;
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.save();
    draw(ctx, this.width, this.height, progress, elapsed, this.intensity === 'lite');
    ctx.restore();
  }

  private resize(): void {
    const fit = fitCanvas(this.canvas);
    this.width = fit.cssWidth;
    this.height = fit.cssHeight;
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    this.skip();
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.isActive()) return;
    if (event.key === 'Escape' || event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      this.skip();
    }
  };

  private readonly handleResize = (): void => {
    if (this.isActive()) this.resize();
  };

  private readonly handleReducedChange = (event: MediaQueryListEvent): void => {
    this.reduced = event.matches;
    if (this.reduced) this.skipAll();
  };

  private readonly handleVisibility = (): void => {
    if (document.visibilityState === 'hidden') this.skipAll();
  };
}
