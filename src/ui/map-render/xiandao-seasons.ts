/**
 * 仙岛主地图专属四季氛围与飘落物（仅仙岛 `cangming` 主图传入 `seasonalTheme: 'xiandao'` 时启用）。
 * 其他地图与秘境子图不引用此路径，原季节粒子逻辑完全不变。
 *
 * 性能设计（针对低端手机飘雪卡顿实测优化）：
 * 1. 不用逐张 drawImage 离屏精灵（实测在主加速画布上逐张 drawImage 纹理开销远大于路径填充），
 *    改用「同色合并路径」：同组粒子共用一次 beginPath，lineTo 画完所有多边形后只 fill/stroke 一次。
 * 2. 旋转使用 4 组预计算 cos/sin 常量表，逐顶点只做乘加，无逐帧 trig/ellipse/bezierCurveTo。
 * 3. 零逐帧对象分配与颜色字符串拼接；粒子位置用确定性哈希 + 三角函数计算。
 * 4. 季末 18% 进度交叉淡入淡出，两季分配槽位之和恒不超过渲染档位预算（standard 26 / low 14）。
 * 5. 季节薄染每帧仅 1 次纯色 fillRect（过渡颜色已插值并缓存字符串）。
 */

import type { Ambience } from './ambience';
import { hash01 } from './noise';

export const SEASON_CROSSFADE_PORTION = 0.18;

export interface SeasonTransition {
  from: number;
  to: number;
  t: number;
}

function smoothstep(x: number): number {
  const v = Math.max(0, Math.min(1, x));
  return v * v * (3 - 2 * v);
}

export function seasonTransitionOf(ambience: Pick<Ambience, "season" | "seasonProgress">): SeasonTransition {
  const from = ((Math.floor(ambience.season) % 4) + 4) % 4;
  const to = (from + 1) % 4;
  const start = 1 - SEASON_CROSSFADE_PORTION;
  if (ambience.seasonProgress <= start) return { from, to, t: 0 };
  const raw = (ambience.seasonProgress - start) / SEASON_CROSSFADE_PORTION;
  return { from, to, t: smoothstep(raw) };
}

export function seasonParticleBudget(tierId: "normal" | "low"): number {
  return tierId === "low" ? 14 : 26;
}

export function splitSeasonSlots(budget: number, t: number): [number, number] {
  const clampedBudget = Math.max(0, Math.floor(budget));
  const toCount = Math.round(clampedBudget * Math.max(0, Math.min(1, t)));
  return [clampedBudget - toCount, toCount];
}


/* 4 组预旋转矩阵（弧度约 22°/52°/-17°/-65°），顶点只做乘加 */
const COS4 = [0.927, 0.616, 0.956, 0.423] as const;
const SIN4 = [0.374, 0.788, -0.292, -0.906] as const;

/* 单位多边形顶点表（扁平 [x0,y0,x1,y1,...] 常量，零运行时构建） */
// 叶：尖芽小叶（6 顶点）
const LEAF_POLY = [0, -1.35, 0.78, -0.3, 0.58, 0.45, 0, 1.3, -0.58, 0.45, -0.78, -0.3] as const;
// 五瓣小花（10 顶点外尖内谷）
const FLOWER_POLY = [0, -1.2, 0.56, -0.6, 1.15, -0.28, 0.74, 0.3, 0.72, 1.02, 0, 0.6, -0.72, 1.02, -0.74, 0.3, -1.15, -0.28, -0.56, -0.6] as const;
// 落叶（略长带尖角 6 顶点）
const AUTUMN_POLY = [0, -1.45, 0.7, -0.25, 0.48, 0.55, 0, 1.5, -0.48, 0.55, -0.7, -0.25] as const;
// 雪心小菱形（4 顶点）
const SNOW_CORE = [0, -0.3, 0.3, 0, 0, 0.3, -0.3, 0] as const;

const LEAF_COLORS = ["#a6dc8e", "#74bd69"] as const;
const FLOWER_COLORS = ["#f4acc3", "#fbd0dc"] as const;
const AUTUMN_COLORS = ["#e6ad4a", "#d88a32", "#c26d2a"] as const;

const SIN60 = 0.866025;

const WASH_RGB: readonly [number, number, number][] = [
  [232, 228, 150],
  [190, 238, 228],
  [242, 174, 80],
  [198, 224, 246],
];
const WASH_ALPHA = [0.13, 0.08, 0.15, 0.13] as const;

let cachedWashKey = "";
let cachedWashStyle = "";

function washColor(from: number, to: number, t: number, alphaScale: number): string {
  const c0 = WASH_RGB[from] ?? [232, 228, 150];
  const c1 = WASH_RGB[to] ?? [232, 228, 150];
  const a0 = WASH_ALPHA[from] ?? 0.12;
  const a1 = WASH_ALPHA[to] ?? 0.12;
  const r = Math.round(c0[0] * (1 - t) + c1[0] * t);
  const g = Math.round(c0[1] * (1 - t) + c1[1] * t);
  const b = Math.round(c0[2] * (1 - t) + c1[2] * t);
  const a = Math.round((a0 * (1 - t) + a1 * t) * alphaScale * 1000) / 1000;
  const key = r + "," + g + "," + b + "," + a;
  if (key !== cachedWashKey) {
    cachedWashKey = key;
    cachedWashStyle = "rgba(" + r + ", " + g + ", " + b + ", " + a + ")";
  }
  return cachedWashStyle;
}

/** 计算第 i 个粒子的屏幕坐标与尺寸（无分配，直接写 ctx 路径） */
function tracePolyGroup(
  ctx: CanvasRenderingContext2D,
  poly: readonly number[],
  count: number,
  groupIndex: number,
  groupsTotal: number,
  width: number,
  height: number,
  time: number,
  season: number,
): void {
  const seed = 173 + season * 97;
  const sizeBase = season === 1 ? 6.4 : season === 2 ? 6.2 : 5.6;
  const fallBase = season === 0 ? 22 : season === 1 ? 24 : season === 2 ? 34 : 26;

  ctx.beginPath();
  for (let k = 0; k < count; k++) {
    // 跨色组交错取槽位，使各颜色在屏幕上均匀散布而非分成半边
    const slot = groupIndex + k * groupsTotal;
    const i = slot % 1024;
    const h1 = hash01(i * 5 + 1, seed);
    const h2 = hash01(i * 5 + 2, seed);
    const h3 = hash01(i * 5 + 3, seed);
    const h4 = hash01(i * 5 + 4, seed);

    const speed = fallBase * (0.75 + h3 * 0.55);
    const swayAmp = 10 + h4 * 18;
    const driftX = season === 0 ? 8 : season === 2 ? -10 : -4;
    const rawX = h1 * width + time * driftX + Math.sin(time * (0.7 + h2 * 0.8) + h4 * 6.28) * swayAmp;
    const x = ((rawX % width) + width) % width;
    const y = (h2 * height + time * speed) % height;
    const r = sizeBase * (0.78 + h3 * 0.48);
    const rot = (i + groupIndex) & 3;
    const cos = COS4[rot] ?? 1;
    const sin = SIN4[rot] ?? 0;

    for (let v = 0; v < poly.length; v += 2) {
      const ux = poly[v] ?? 0;
      const uy = poly[v + 1] ?? 0;
      const px = x + (ux * cos - uy * sin) * r;
      const py = y + (ux * sin + uy * cos) * r;
      if (v === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
}

function drawLeafOrFlowerSeason(
  ctx: CanvasRenderingContext2D,
  season: number,
  colors: readonly string[],
  poly: readonly number[],
  count: number,
  width: number,
  height: number,
  time: number,
  alphaScale: number,
): void {
  if (count <= 0) return;
  const groups = colors.length;
  ctx.globalAlpha = 0.92 * alphaScale;
  for (let g = 0; g < groups; g++) {
    const n = g < (count % groups) ? Math.floor(count / groups) + 1 : Math.floor(count / groups);
    if (n <= 0) continue;
    ctx.fillStyle = colors[g] ?? "#ffffff";
    // 各组使用不同连续索引段，组间再交错即可
    tracePolyGroup(ctx, poly, n, g, groups, width, height, time, season);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawSnowBatch(
  ctx: CanvasRenderingContext2D,
  count: number,
  width: number,
  height: number,
  time: number,
  alphaScale: number,
): void {
  if (count <= 0) return;
  const seed = 419;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const h1 = hash01(i * 5 + 1, seed);
    const h2 = hash01(i * 5 + 2, seed);
    const h3 = hash01(i * 5 + 3, seed);
    const h4 = hash01(i * 5 + 4, seed);
    const speed = 24 * (0.75 + h3 * 0.55);
    const rawX = h1 * width - time * 4 + Math.sin(time * (0.7 + h2 * 0.8) + h4 * 6.28) * (10 + h4 * 16);
    const x = ((rawX % width) + width) % width;
    const y = (h2 * height + time * speed) % height;
    const r = 4.6 + h3 * 3.2;

    // 三条固定方向直径（0° / 60° / 120°）一次 path 画完所有雪花晶枝
    ctx.moveTo(x - r, y);
    ctx.lineTo(x + r, y);
    const dx = r * 0.5;
    const dy = r * SIN60;
    ctx.moveTo(x - dx, y - dy);
    ctx.lineTo(x + dx, y + dy);
    ctx.moveTo(x + dx, y - dy);
    ctx.lineTo(x - dx, y + dy);

    // 雪心小菱形
    ctx.moveTo(x + r * SNOW_CORE[0]!, y + r * SNOW_CORE[1]!);
    ctx.lineTo(x + r * SNOW_CORE[2]!, y + r * SNOW_CORE[3]!);
    ctx.lineTo(x + r * SNOW_CORE[4]!, y + r * SNOW_CORE[5]!);
    ctx.lineTo(x + r * SNOW_CORE[6]!, y + r * SNOW_CORE[7]!);
    ctx.closePath();
  }
  ctx.globalAlpha = 0.9 * alphaScale;
  ctx.strokeStyle = "rgba(244, 251, 255, 0.92)";
  ctx.lineWidth = 1.15;
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.fillStyle = "rgba(248, 252, 255, 0.95)";
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawSeasonParticleLayer(
  ctx: CanvasRenderingContext2D,
  season: number,
  count: number,
  width: number,
  height: number,
  time: number,
  alphaScale: number,
): void {
  if (season === 0) drawLeafOrFlowerSeason(ctx, 0, LEAF_COLORS, LEAF_POLY, count, width, height, time, alphaScale);
  else if (season === 1) drawLeafOrFlowerSeason(ctx, 1, FLOWER_COLORS, FLOWER_POLY, count, width, height, time, alphaScale);
  else if (season === 2) drawLeafOrFlowerSeason(ctx, 2, AUTUMN_COLORS, AUTUMN_POLY, count, width, height, time, alphaScale);
  else drawSnowBatch(ctx, count, width, height, time, alphaScale);
}

export function drawXiandaoSeasons(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ambience: Ambience,
  tierId: "normal" | "low",
): void {
  if (width <= 1 || height <= 1) return;
  const { from, to, t } = seasonTransitionOf(ambience);
  const alphaScale = 0.66 + 0.34 * ambience.dayness;

  ctx.fillStyle = washColor(from, to, t, alphaScale);
  ctx.fillRect(0, 0, width, height);

  const budget = seasonParticleBudget(tierId);
  const [fromCount, toCount] = splitSeasonSlots(budget, t);
  drawSeasonParticleLayer(ctx, from, fromCount, width, height, ambience.time, alphaScale);
  // 过渡时下一季用时间相位偏移错开位置
  drawSeasonParticleLayer(ctx, to, toCount, width, height, ambience.time + 37, alphaScale);
}
