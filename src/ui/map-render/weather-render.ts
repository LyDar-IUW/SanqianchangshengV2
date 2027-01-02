/**
 * 地图天气与环境特效画布绘制（纯函数，画在独立透明覆盖画布 #map-weather 上）。
 *
 * 坐标归属原则：
 * 1. 雨、雪、云雾、沙尘、海盐飞沫、灵气/星尘微光一律以「世界坐标」描述（固定世界晶格/网格锚点 + 仅依赖 time 的局地漂移），
 *    投影公式 screen = (world - camera) * zoom + viewport/2 —— 拖动地图时与地貌逐像素同向移动，不贴屏幕玻璃。
 * 2. 降水触地反馈固定在地图世界坐标 (wx, wy) 上原地扩散淡出：仙岛（沧溟）海面画水波同心环，
 *    人间陆地画细雨溅点；灵山/世家为浮空云海地貌，不画悬空水环。拖动均零错位。
 * 3. 星辰流星、极光与天空闪电属于天穹现象，保留在屏幕天空层（与 drawSky/drawStars 一致）。
 *
 * 性能约束：
 * - 零离屏 drawImage 精灵、零 shadowBlur/filter；云雾与沙团按 alpha 桶合并进同一路径一次 fill（nonzero 绕序重叠不叠 alpha）；
 * - 粒子与波纹均按屏幕视口裁剪并受渲染档位预算约束。
 */

import { hash01 } from './noise';
import { weatherProfileFor, type WeatherSnapshot } from '../weather-core';

const TAU = Math.PI * 2;

/** 固定世界晶格周期（世界单位）；半周期 16000 远大于最小缩放 0.18 下的半屏世界宽度，跨界包裹恒发生在屏幕外 */
export const WEATHER_LATTICE_PERIOD = 32000;

export interface WeatherCamera {
  x: number;
  y: number;
  zoom: number;
}

export interface WorldPoint {
  wx: number;
  wy: number;
}

export function projectWorld(wx: number, wy: number, camera: WeatherCamera, width: number, height: number): { x: number; y: number } {
  return {
    x: (wx - camera.x) * camera.zoom + width / 2,
    y: (wy - camera.y) * camera.zoom + height / 2,
  };
}

/** 将世界坐标 v 沿周期晶格平移到 center ± period/2 窗口内（平移整数倍周期，不改变晶格在世界中的位置） */
export function wrapWorldCoord(v: number, center: number, period: number = WEATHER_LATTICE_PERIOD): number {
  const r = (((v - center) % period) + period * 1.5) % period - period / 2;
  return center + r;
}

/** 包裹周期 = 当前可见世界跨度 + 两侧 300 世界单位屏外余量：粒子铺满屏幕，且包裹边界恒在屏外 */
export function viewWrapPeriods(camera: WeatherCamera, width: number, height: number): { px: number; py: number } {
  const z = camera.zoom || 1;
  return { px: width / z + 600, py: height / z + 600 };
}

function traceDiamond(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  ctx.moveTo(x, y - ry);
  ctx.lineTo(x + rx, y);
  ctx.lineTo(x, y + ry);
  ctx.lineTo(x - rx, y);
  ctx.closePath();
}

/* ------------------------------------------------------------------ */
/* 雨（世界晶格位置，相机无关）与雨势档位预算                              */
/* ------------------------------------------------------------------ */

export interface RainDropWorld extends WorldPoint {
  far: boolean;
}

export function rainDropBudget(tierId: 'normal' | 'low', rainIntensity: number): number {
  const maxBudget = tierId === 'low' ? 84 : 148;
  return Math.round(maxBudget * Math.max(0, Math.min(1, rainIntensity)));
}

/** 生成与相机无关的基准雨点坐标（在固定基准域内均匀分布，由 wrapWorldCoord 平移到相机窗口） */
export function rainBasePoints(snap: WeatherSnapshot, tierId: 'normal' | 'low'): { bx: number; by: number; far: boolean }[] {
  const total = rainDropBudget(tierId, snap.rain);
  const farCount = Math.round(total * 0.62);
  const points: { bx: number; by: number; far: boolean }[] = [];
  const time = snap.time;
  const fallSpeedBase = 360 + snap.rain * 170 + snap.storm * 150;

  for (let k = 0; k < total; k++) {
    const far = k < farCount;
    const i = far ? k : k + 500;
    const h1 = hash01(i * 5 + 1, 1301);
    const h2 = hash01(i * 5 + 2, 1301);
    const h3 = hash01(i * 5 + 3, 1301);
    const h4 = hash01(i * 5 + 4, 1301);
    const speed = fallSpeedBase * (0.8 + h3 * 0.4);
    const bx = h1 * 100000 + Math.sin(time * (0.6 + h4 * 0.5) + h4 * TAU) * 16;
    const by = h2 * 100000 + time * speed;
    points.push({ bx, by, far });
  }
  return points;
}

function drawRainWorld(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snap: WeatherSnapshot,
  camera: WeatherCamera,
  tierId: 'normal' | 'low',
): void {
  if (snap.rain < 0.01) return;
  const [tr, tg, tb] = weatherProfileFor(snap.mapId).rainTint;
  const slant = 0.18 + snap.storm * 0.2 + snap.wind * 0.05;
  const drops = rainBasePoints(snap, tierId);
  const { px, py } = viewWrapPeriods(camera, width, height);
  const wrapWX = (v: number): number => wrapWorldCoord(v, camera.x, px);
  const wrapWY = (v: number): number => wrapWorldCoord(v, camera.y, py);
  const z = camera.zoom;
  // 雨丝长度随缩放小幅变化但保持屏幕可读
  const lenScale = Math.max(0.7, Math.min(1.4, Math.pow(z / 0.5, 0.25)));

  ctx.lineCap = 'round';
  for (const pass of [0, 1]) {
    ctx.beginPath();
    for (let k = 0; k < drops.length; k++) {
      const d = drops[k]!;
      if ((pass === 0) !== d.far) continue;
      const wx = wrapWX(d.bx);
      const wy = wrapWY(d.by);
      const { x: sx, y: sy } = projectWorld(wx, wy, camera, width, height);
      if (sx < -40 || sx > width + 40 || sy < -40 || sy > height + 40) continue;
      const len = (pass === 0 ? 14 + (k % 5) * 2 : 22 + (k % 6) * 2.5) * lenScale;
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - len * slant, sy + len);
    }
    ctx.strokeStyle = pass === 0
      ? `rgba(${tr}, ${tg}, ${tb}, ${(0.28 * snap.rain).toFixed(3)})`
      : `rgba(${tr}, ${tg}, ${tb}, ${(0.44 * snap.rain).toFixed(3)})`;
    ctx.lineWidth = pass === 0 ? 1 : (tierId === 'low' ? 1.2 : 1.4);
    ctx.stroke();
  }
}

/* ------------------------------------------------------------------ */
/* 降水触地反馈：中心严格绑定地图世界坐标，原地扩散淡出                          */
/* - 仙岛沧溟：整张地图是海，保留原有同心水波纹；                              */
/* - 人间：俯瞰田块国土，改画地面细雨溅点，不画满地湖面圆圈；                   */
/* - 灵山 / 世家：浮空云海仙山，不画悬空水环（由雨丝与山岚云雾表现）。          */
/* ------------------------------------------------------------------ */

export interface RippleSite {
  wx: number;
  wy: number;
  phase: number;
  rate: number;
}

const RIPPLE_SPACING = 390; // 世界单位

/** 固定世界网格降水锚点（与相机无关，供海面波纹与地面溅点共用同一套确定性网格） */
function precipitationGridSites(
  camera: WeatherCamera,
  width: number,
  height: number,
  tierId: 'normal' | 'low',
  salt: number,
): RippleSite[] {
  const z = camera.zoom || 0.5;
  const halfW = width / (2 * z);
  const halfH = height / (2 * z);
  const gx0 = Math.floor((camera.x - halfW) / RIPPLE_SPACING) - 1;
  const gx1 = Math.floor((camera.x + halfW) / RIPPLE_SPACING) + 1;
  const gy0 = Math.floor((camera.y - halfH) / RIPPLE_SPACING) - 1;
  const gy1 = Math.floor((camera.y + halfH) / RIPPLE_SPACING) + 1;
  const density = tierId === 'low' ? 0.2 : 0.38;
  const marginPx = Math.max(48, 34 * z);

  const sites: RippleSite[] = [];
  for (let gy = gy0; gy <= gy1; gy++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      const key = (gx + 10000) * 100003 + (gy + 10000) + salt;
      if (hash01(key, 4401) > density) continue;
      const wx = gx * RIPPLE_SPACING + (hash01(key, 4402) - 0.5) * RIPPLE_SPACING * 0.7;
      const wy = gy * RIPPLE_SPACING + (hash01(key, 4403) - 0.5) * RIPPLE_SPACING * 0.7;
      const { x: sx, y: sy } = projectWorld(wx, wy, camera, width, height);
      if (sx < -marginPx || sx > width + marginPx || sy < -marginPx || sy > height + marginPx) continue;
      sites.push({
        wx,
        wy,
        phase: hash01(key, 4404),
        rate: 0.8 + hash01(key, 4405) * 0.55,
      });
    }
  }
  return sites;
}

export function rippleWorldSites(
  snap: WeatherSnapshot,
  camera: WeatherCamera,
  width: number,
  height: number,
  tierId: 'normal' | 'low',
): RippleSite[] {
  if (snap.rain < 0.05 || snap.mapId !== 'cangming') return [];
  // 仙岛沿用原 salt=0 晶格，锚点位置与节奏完全不变
  return precipitationGridSites(camera, width, height, tierId, 0);
}

/** 人间陆地细雨溅点锚点（固定世界坐标；纯函数供拖动跟随校验） */
export function landSplashSites(
  snap: WeatherSnapshot,
  camera: WeatherCamera,
  width: number,
  height: number,
  tierId: 'normal' | 'low',
): RippleSite[] {
  if (snap.rain < 0.05 || snap.mapId !== 'renjian') return [];
  return precipitationGridSites(camera, width, height, tierId, 70001);
}

function drawLandSplashesWorld(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snap: WeatherSnapshot,
  camera: WeatherCamera,
  tierId: 'normal' | 'low',
): void {
  const sites = landSplashSites(snap, camera, width, height, tierId);
  if (sites.length === 0) return;
  const [tr, tg, tb] = weatherProfileFor(snap.mapId).rainTint;
  const scale = Math.max(0.7, Math.min(1.3, camera.zoom || 1));

  // 两笔小 V 形溅冠，按 3 个透明度阶段合并路径（每桶仅 1 次 stroke）
  for (let bucket = 0; bucket < 3; bucket++) {
    ctx.beginPath();
    for (const s of sites) {
      const p = (snap.time * (s.rate * 1.5) + s.phase) % 1;
      const b = p < 0.34 ? 0 : p < 0.68 ? 1 : 2;
      if (b !== bucket) continue;
      const { x: sx, y: sy } = projectWorld(s.wx, s.wy, camera, width, height);
      const spread = (1.4 + p * 3.8) * scale;
      const lift = (1.2 + p * 3.2) * scale;
      ctx.moveTo(sx - spread, sy - lift);
      ctx.lineTo(sx, sy);
      ctx.lineTo(sx + spread, sy - lift * 0.85);
    }
    const alpha = (bucket === 0 ? 0.4 : bucket === 1 ? 0.24 : 0.09) * snap.rain;
    ctx.strokeStyle = `rgba(${tr}, ${tg}, ${tb}, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function drawRipplesWorld(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snap: WeatherSnapshot,
  camera: WeatherCamera,
  tierId: 'normal' | 'low',
): void {
  const sites = rippleWorldSites(snap, camera, width, height, tierId);
  if (sites.length === 0) return;
  const [tr, tg, tb] = weatherProfileFor(snap.mapId).rainTint;
  const z = camera.zoom;

  // 3 个透明度阶段桶，每次共 3 次 stroke
  for (let bucket = 0; bucket < 3; bucket++) {
    ctx.beginPath();
    for (const s of sites) {
      const p = (snap.time * s.rate + s.phase) % 1;
      const b = p < 0.34 ? 0 : p < 0.68 ? 1 : 2;
      if (b !== bucket) continue;
      const { x: sx, y: sy } = projectWorld(s.wx, s.wy, camera, width, height);
      const rx = (3 + p * 19) * z;
      const ry = rx * 0.34;
      ctx.moveTo(sx + rx, sy);
      ctx.ellipse(sx, sy, rx, ry, 0, 0, TAU);
    }
    const alpha = (bucket === 0 ? 0.34 : bucket === 1 ? 0.21 : 0.08) * snap.rain;
    ctx.strokeStyle = `rgba(${tr}, ${tg}, ${tb}, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 0.95;
    ctx.stroke();
  }
}

/* ------------------------------------------------------------------ */
/* 云雾多形态：雾海大幔 / 团絮积云 / 碎雾小团 / 薄雾丝缕（世界网格锚点）      */
/* ------------------------------------------------------------------ */

export type MistMorph = 'bank' | 'cluster' | 'puff' | 'wisp';

export interface MistCluster {
  key: number;
  wx: number;
  wy: number;
  morph: MistMorph;
  bucket: 0 | 1;
  sx: number;
  sy: number;
  seed: number;
}

const MIST_CELL_W = 760;
const MIST_CELL_H = 540;

/** 各图雾色差异化：星墟紫星云、荒原暖沙尘雾、人间暖田野雾；仙岛/灵山等保留原冷白云雾 */
export function mistTintFor(mapId: string): readonly [number, number, number] {
  if (mapId === 'xingxu') return [182, 164, 232];
  if (mapId === 'huangyuan') return [238, 214, 172];
  if (mapId === 'renjian') return [236, 230, 210];
  return [228, 240, 242];
}

function buildMistCluster(gx: number, gy: number, salt: number, time: number, tierId: 'normal' | 'low'): MistCluster[] {
  const out: MistCluster[] = [];
  const count = 2;
  for (let slot = 0; slot < count; slot++) {
    const key = (gx + 10000) * 100003 + (gy + 10000) * 97 + slot * 13 + salt;
    const present = slot === 0 ? hash01(key, 3001) < 0.86 : hash01(key, 3002) < (tierId === 'low' ? 0.16 : 0.34);
    if (!present) continue;
    const rType = hash01(key, 3003);
    const morph: MistMorph = slot === 1
      ? (rType < 0.6 ? 'wisp' : 'puff')
      : rType < 0.3 ? 'bank' : rType < 0.62 ? 'cluster' : rType < 0.84 ? 'puff' : 'wisp';

    const scaleBase = hash01(key, 3004);
    let sxWorld = 100;
    let syWorld = 50;
    if (morph === 'bank') { sxWorld = 430 + scaleBase * 230; syWorld = 85 + scaleBase * 65; }
    else if (morph === 'cluster') { sxWorld = 190 + scaleBase * 100; syWorld = 62 + scaleBase * 38; }
    else if (morph === 'puff') { sxWorld = 68 + scaleBase * 44; syWorld = 32 + scaleBase * 22; }
    else { sxWorld = 130 + scaleBase * 110; syWorld = 7 + scaleBase * 6; }

    const phase = hash01(key, 3005) * TAU;
    // 仅依赖时间的局地风漂（世界单位），绝不随相机瞬移
    const driftAmp = morph === 'bank' ? 28 : morph === 'cluster' ? 20 : 12;
    const wx = gx * MIST_CELL_W + (hash01(key, 3006) - 0.5) * MIST_CELL_W * 0.6 + Math.sin(time * 0.11 + phase) * driftAmp;
    const wy = gy * MIST_CELL_H + (hash01(key, 3007) - 0.5) * MIST_CELL_H * 0.6 + Math.cos(time * 0.08 + phase) * (driftAmp * 0.3);
    const bucket: 0 | 1 = morph === 'wisp' ? 0 : (hash01(key, 3008) < 0.45 ? 0 : 1);
    out.push({ key, wx, wy, morph, bucket, sx: sxWorld, sy: syWorld, seed: Math.floor(hash01(key, 3009) * 100000) });
  }
  return out;
}

export function mistClustersForView(
  snap: WeatherSnapshot,
  camera: WeatherCamera,
  width: number,
  height: number,
  tierId: 'normal' | 'low',
): MistCluster[] {
  if (snap.mist < 0.01) return [];
  const z = camera.zoom || 0.5;
  const halfW = width / (2 * z);
  const halfH = height / (2 * z);
  const gx0 = Math.floor((camera.x - halfW) / MIST_CELL_W) - 1;
  const gx1 = Math.floor((camera.x + halfW) / MIST_CELL_W) + 1;
  const gy0 = Math.floor((camera.y - halfH) / MIST_CELL_H) - 1;
  const gy1 = Math.floor((camera.y + halfH) / MIST_CELL_H) + 1;

  const out: MistCluster[] = [];
  for (let gy = gy0; gy <= gy1; gy++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      const cellClusters = buildMistCluster(gx, gy, 31, snap.time, tierId);
      for (const c of cellClusters) {
        const { x: sx, y: sy } = projectWorld(c.wx, c.wy, camera, width, height);
        const margin = c.sx * z * 0.9 + 40;
        if (sx < -margin || sx > width + margin || sy < -margin || sy > height + margin) continue;
        out.push(c);
      }
    }
  }
  return out;
}

function traceMistCluster(ctx: CanvasRenderingContext2D, c: MistCluster, camera: WeatherCamera, width: number, height: number): void {
  const z = camera.zoom;
  const { x: cx, y: cy } = projectWorld(c.wx, c.wy, camera, width, height);
  const addEllipse = (oxW: number, oyW: number, rxW: number, ryW: number): void => {
    const rx = Math.max(0.6, rxW * z);
    const ry = Math.max(0.4, ryW * z);
    const px = cx + oxW * z;
    const py = cy + oyW * z;
    ctx.moveTo(px + rx, py);
    ctx.ellipse(px, py, rx, ry, 0, 0, TAU);
  };

  if (c.morph === 'bank') {
    // 大尺度雾海幔：7 片宽扁椭圆沿横向起伏拼成连续云海堤岸
    const n = 7;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1) - 0.5;
      const profile = 0.65 + 0.35 * Math.cos(t * Math.PI * 2);
      const ox = t * c.sx * 0.88;
      const oy = Math.sin(i * 1.7 + c.seed) * c.sy * 0.18;
      addEllipse(ox, oy, c.sx * 0.19 * profile, c.sy * 0.52 * profile);
    }
  } else if (c.morph === 'cluster') {
    // 中尺度团絮积云：下排大球、上排小球错落堆叠，底部平、顶部蓬松
    for (let i = 0; i < 4; i++) {
      const ox = (i - 1.5) * c.sx * 0.22;
      addEllipse(ox, c.sy * 0.14, c.sx * (0.19 + (i % 2) * 0.03), c.sy * 0.48);
    }
    for (let i = 0; i < 4; i++) {
      const ox = (i - 1.5) * c.sx * 0.17 + (i % 2 === 0 ? -6 : 6);
      const lift = i === 1 || i === 2 ? -c.sy * 0.24 : -c.sy * 0.14;
      addEllipse(ox, lift, c.sx * 0.14, c.sy * 0.4);
    }
  } else if (c.morph === 'puff') {
    // 小尺度碎雾团：3–4 个紧凑小椭圆
    addEllipse(-c.sx * 0.2, c.sy * 0.1, c.sx * 0.32, c.sy * 0.44);
    addEllipse(c.sx * 0.18, c.sy * 0.12, c.sx * 0.3, c.sy * 0.4);
    addEllipse(0, -c.sy * 0.18, c.sx * 0.26, c.sy * 0.36);
  } else {
    // 纤细薄雾丝缕：4 条细长椭圆错落漂浮
    for (let i = 0; i < 4; i++) {
      const ox = (i - 1.5) * c.sx * 0.24;
      const oy = (i % 2 === 0 ? -1 : 1) * c.sy * 0.8;
      addEllipse(ox, oy, c.sx * 0.42, c.sy * 0.9);
    }
  }
}

function drawMistWorld(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snap: WeatherSnapshot,
  camera: WeatherCamera,
  tierId: 'normal' | 'low',
): void {
  if (snap.mist < 0.01) return;
  const clusters = mistClustersForView(snap, camera, width, height, tierId);
  if (clusters.length === 0) return;
  const [r, g, b] = mistTintFor(snap.mapId);

  for (let bucket = 0 as 0 | 1; bucket <= 1; bucket = (bucket + 1) as 0 | 1) {
    ctx.beginPath();
    for (const c of clusters) {
      if (c.bucket === bucket) traceMistCluster(ctx, c, camera, width, height);
    }
    const alpha = (bucket === 0 ? 0.072 : 0.112) * snap.mist;
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
    ctx.fill();
  }
}

/* ------------------------------------------------------------------ */
/* 沙尘多形态：贴地沙浪 / 翻滚沙团 / 尘卷风旋 / 薄沙幕 + 风沙流线（世界坐标） */
/* ------------------------------------------------------------------ */

export type SandMorph = 'sheet' | 'puff' | 'swirl' | 'veil';

export interface SandCluster {
  key: number;
  wx: number;
  wy: number;
  morph: SandMorph;
  bucket: 0 | 1;
  sx: number;
  sy: number;
  seed: number;
}

const SAND_CELL_W = 700;
const SAND_CELL_H = 520;

function buildSandCluster(gx: number, gy: number, salt: number, time: number, snap: WeatherSnapshot, tierId: 'normal' | 'low'): SandCluster[] {
  const out: SandCluster[] = [];
  const density = snap.mapId === 'huangyuan' ? 0.92 : 0.5;
  for (let slot = 0; slot < 2; slot++) {
    const key = (gx + 10000) * 100003 + (gy + 10000) * 89 + slot * 19 + salt;
    const present = slot === 0
      ? hash01(key, 5101) < density * Math.min(1, snap.sand * 1.4)
      : hash01(key, 5102) < (tierId === 'low' ? 0.2 : 0.4) * snap.sand;
    if (!present) continue;
    const rType = hash01(key, 5103);
    const morph: SandMorph = rType < 0.26 ? 'sheet' : rType < 0.54 ? 'puff' : rType < 0.8 ? 'swirl' : 'veil';
    const sb = hash01(key, 5104);
    let sxWorld = 120;
    let syWorld = 50;
    if (morph === 'sheet') { sxWorld = 380 + sb * 200; syWorld = 52 + sb * 30; }
    else if (morph === 'puff') { sxWorld = 150 + sb * 90; syWorld = 55 + sb * 32; }
    else if (morph === 'swirl') { sxWorld = 80 + sb * 45; syWorld = 70 + sb * 45; }
    else { sxWorld = 480 + sb * 280; syWorld = 60 + sb * 40; }

    const phase = hash01(key, 5105) * TAU;
    const gust = Math.sin(time * (0.35 + sb * 0.25) + phase) * (36 + sb * 34);
    const wx = gx * SAND_CELL_W + (hash01(key, 5106) - 0.5) * SAND_CELL_W * 0.7 + gust;
    const wy = gy * SAND_CELL_H + (hash01(key, 5107) - 0.5) * SAND_CELL_H * 0.6 + Math.sin(time * 0.5 + phase) * 12;
    const bucket: 0 | 1 = morph === 'veil' ? 0 : (morph === 'sheet' ? 1 : (hash01(key, 5108) < 0.5 ? 0 : 1));
    out.push({ key, wx, wy, morph, bucket, sx: sxWorld, sy: syWorld, seed: Math.floor(hash01(key, 5109) * 100000) });
  }
  return out;
}

export function sandClustersForView(
  snap: WeatherSnapshot,
  camera: WeatherCamera,
  width: number,
  height: number,
  tierId: 'normal' | 'low',
): SandCluster[] {
  if (snap.sand < 0.01) return [];
  const z = camera.zoom || 0.5;
  const halfW = width / (2 * z);
  const halfH = height / (2 * z);
  const gx0 = Math.floor((camera.x - halfW) / SAND_CELL_W) - 1;
  const gx1 = Math.floor((camera.x + halfW) / SAND_CELL_W) + 1;
  const gy0 = Math.floor((camera.y - halfH) / SAND_CELL_H) - 1;
  const gy1 = Math.floor((camera.y + halfH) / SAND_CELL_H) + 1;

  const out: SandCluster[] = [];
  for (let gy = gy0; gy <= gy1; gy++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      for (const c of buildSandCluster(gx, gy, 71, snap.time, snap, tierId)) {
        const { x: sx, y: sy } = projectWorld(c.wx, c.wy, camera, width, height);
        const margin = c.sx * z * 0.9 + 40;
        if (sx < -margin || sx > width + margin || sy < -margin || sy > height + margin) continue;
        out.push(c);
      }
    }
  }
  return out;
}

function traceSandCluster(ctx: CanvasRenderingContext2D, c: SandCluster, camera: WeatherCamera, width: number, height: number, time: number): void {
  const z = camera.zoom;
  const { x: cx, y: cy } = projectWorld(c.wx, c.wy, camera, width, height);
  const addEllipse = (oxW: number, oyW: number, rxW: number, ryW: number): void => {
    const rx = Math.max(0.5, rxW * z);
    const ry = Math.max(0.4, ryW * z);
    const px = cx + oxW * z;
    const py = cy + oyW * z;
    ctx.moveTo(px + rx, py);
    ctx.ellipse(px, py, rx, ry, 0, 0, TAU);
  };

  if (c.morph === 'sheet') {
    // 贴地长沙浪：3 道平行横向大沙浪，每道 5 个扁椭圆相连
    for (let row = 0; row < 3; row++) {
      const baseY = (row - 1) * c.sy * 0.7;
      for (let i = 0; i < 5; i++) {
        const ox = (i - 2) * c.sx * 0.18;
        const oy = baseY + Math.sin(i * 1.3 + row * 2) * c.sy * 0.22;
        addEllipse(ox, oy, c.sx * 0.13, c.sy * 0.22);
      }
    }
  } else if (c.morph === 'puff') {
    // 中尺度翻滚沙团：6 个大小不一的圆润沙球
    addEllipse(-c.sx * 0.24, c.sy * 0.16, c.sx * 0.28, c.sy * 0.42);
    addEllipse(c.sx * 0.22, c.sy * 0.18, c.sx * 0.27, c.sy * 0.4);
    addEllipse(0, -c.sy * 0.12, c.sx * 0.32, c.sy * 0.48);
    addEllipse(-c.sx * 0.1, -c.sy * 0.3, c.sx * 0.2, c.sy * 0.32);
    addEllipse(c.sx * 0.26, -c.sy * 0.2, c.sx * 0.18, c.sy * 0.3);
  } else if (c.morph === 'swirl') {
    // 小尺度尘卷风旋：沿螺旋上升排列的椭圆缓慢旋转
    const baseAngle = time * 1.15 + c.seed;
    for (let i = 0; i < 7; i++) {
      const p = i / 6;
      const angle = baseAngle + p * 4.2;
      const radiusW = c.sx * (0.12 + p * 0.36);
      const ox = Math.cos(angle) * radiusW;
      const oy = c.sy * 0.42 - p * c.sy * 0.86 + Math.sin(angle) * c.sy * 0.1;
      const sizeW = c.sx * (0.22 - p * 0.12);
      addEllipse(ox, oy, sizeW, sizeW * 0.72);
    }
  } else {
    // 大尺度薄纱尘幕：5 片超宽薄椭圆拼成低对比尘纱
    for (let i = 0; i < 5; i++) {
      const ox = (i - 2) * c.sx * 0.2;
      const oy = Math.sin(i * 2.1 + c.seed) * c.sy * 0.3;
      addEllipse(ox, oy, c.sx * 0.28, c.sy * 0.55);
    }
  }
}

function drawSandWorld(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snap: WeatherSnapshot,
  camera: WeatherCamera,
  tierId: 'normal' | 'low',
): void {
  if (snap.sand < 0.01) return;
  // 1. 多形态沙云团（按色桶合并路径，每桶一次 fill）
  const clusters = sandClustersForView(snap, camera, width, height, tierId);
  for (let bucket = 0 as 0 | 1; bucket <= 1; bucket = (bucket + 1) as 0 | 1) {
    ctx.beginPath();
    for (const c of clusters) {
      if (c.bucket === bucket) traceSandCluster(ctx, c, camera, width, height, snap.time);
    }
    const alpha = bucket === 0 ? 0.09 * snap.sand : 0.13 * snap.sand;
    ctx.fillStyle = bucket === 0
      ? `rgba(246, 218, 160, ${alpha.toFixed(3)})`
      : `rgba(226, 188, 120, ${alpha.toFixed(3)})`;
    ctx.fill();
  }

  // 2. 风卷沙线与细沙粒：三档明显长度差（长流线 / 中沙线 / 细沙点），包裹周期贴合可见世界跨度
  const { px, py } = viewWrapPeriods(camera, width, height);
  const wrapSX = (v: number): number => wrapWorldCoord(v, camera.x, px);
  const wrapSY = (v: number): number => wrapWorldCoord(v, camera.y, py);
  const count = Math.round((tierId === 'low' ? 26 : 48) * snap.sand);
  const time = snap.time;
  ctx.lineCap = 'round';
  for (const pass of [0, 1]) {
    ctx.beginPath();
    for (let k = 0; k < count; k++) {
      const isLong = pass === 0 ? k % 4 === 0 : k % 4 !== 0;
      if (!isLong) continue;
      const h1 = hash01(k * 5 + 1, 877);
      const h2 = hash01(k * 5 + 2, 877);
      const h3 = hash01(k * 5 + 3, 877);
      // 阵风吹拂的往复摆动（世界坐标，无瞬移）
      const surge = Math.sin(time * (0.8 + h3 * 0.7) + h1 * TAU) * (60 + h3 * 60);
      const bx = h1 * 100000 + surge;
      const by = h2 * 100000 + Math.sin(time * 0.5 + h2 * TAU) * 24;
      const { x: sx, y: sy } = projectWorld(wrapSX(bx), wrapSY(by), camera, width, height);
      if (sx < -110 || sx > width + 110 || sy < -30 || sy > height + 30) continue;
      const len = pass === 0 ? 52 + h3 * 48 : 18 + h3 * 22;
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + len, sy + 2.5);
    }
    ctx.strokeStyle = pass === 0
      ? `rgba(250, 226, 172, ${(0.22 * snap.sand).toFixed(3)})`
      : `rgba(248, 220, 162, ${(0.5 * snap.sand).toFixed(3)})`;
    ctx.lineWidth = pass === 0 ? 1 : 1.35;
    ctx.stroke();
  }

  // 细沙粒菱形点
  ctx.beginPath();
  for (let k = 0; k < count; k++) {
    const h1 = hash01(k * 7 + 3, 889);
    const h2 = hash01(k * 7 + 4, 889);
    const surge = Math.sin(time * (1.1 + h1 * 0.6) + k) * 75;
    const { x: sx, y: sy } = projectWorld(wrapSX(h1 * 100000 + surge), wrapSY(h2 * 100000), camera, width, height);
    if (sx < 0 || sx > width || sy < 0 || sy > height) continue;
    traceDiamond(ctx, sx, sy, 1.6, 1.2);
  }
  ctx.fillStyle = `rgba(252, 230, 182, ${(0.55 * snap.sand).toFixed(3)})`;
  ctx.fill();
}

/* ------------------------------------------------------------------ */
/* 海风飞沫（世界晶格，拖动随图移动）                                      */
/* ------------------------------------------------------------------ */

function drawSeaBreezeWorld(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snap: WeatherSnapshot,
  camera: WeatherCamera,
  tierId: 'normal' | 'low',
): void {
  if (snap.seaSpray < 0.01) return;
  const { px, py } = viewWrapPeriods(camera, width, height);
  const wrapSX = (v: number): number => wrapWorldCoord(v, camera.x, px);
  const wrapSY = (v: number): number => wrapWorldCoord(v, camera.y, py);
  const count = Math.round((tierId === 'low' ? 10 : 18) * snap.seaSpray);
  const time = snap.time;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const h1 = hash01(i * 3 + 1, 911);
    const h2 = hash01(i * 3 + 2, 911);
    const bx = h1 * 100000 + time * 24 + Math.sin(time * 0.8 + i) * 18;
    const by = h2 * 100000 + Math.sin(time * 0.6 + i) * 20;
    const { x: sx, y: sy } = projectWorld(wrapSX(bx), wrapSY(by), camera, width, height);
    if (sx < 0 || sx > width || sy < 0 || sy > height) continue;
    const r = 1.8 + hash01(i * 5 + 3, 913) * 1.8;
    traceDiamond(ctx, sx, sy, r * 1.2, r * 0.8);
  }
  ctx.fillStyle = `rgba(230, 248, 252, ${(0.62 * snap.seaSpray).toFixed(3)})`;
  ctx.fill();

  // 海风长痕保持在世界坐标位置缓慢漂移
  ctx.beginPath();
  for (let k = 0; k < 4; k++) {
    const bx = wrapSX(hash01(k, 921) * 100000 + time * 18 + Math.sin(time * 0.3 + k) * 30);
    const by = wrapSY(hash01(k, 922) * 100000);
    const { x: sx, y: sy } = projectWorld(bx, by, camera, width, height);
    if (sx < -200 || sx > width + 200 || sy < -40 || sy > height + 40) continue;
    ctx.moveTo(sx - 80, sy);
    ctx.quadraticCurveTo(sx, sy - 11, sx + 80, sy);
  }
  ctx.strokeStyle = `rgba(224, 246, 250, ${(0.2 * snap.seaSpray).toFixed(3)})`;
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

/* ------------------------------------------------------------------ */
/* 世界坐标降雪与灵/星微光（拖动随地面地貌逐像素移动）                        */
/* 天穹层（流星、极光、闪电）见下方，保持在屏幕天空不随地面拖动               */
/* ------------------------------------------------------------------ */

/** 雪花基准世界坐标（与相机无关；仙岛沧溟 profile 无雪，不会触发） */
export function snowBasePoints(snap: WeatherSnapshot, tierId: 'normal' | 'low'): { bx: number; by: number; r: number }[] {
  const count = Math.round((tierId === 'low' ? 24 : 44) * snap.snow);
  const time = snap.time;
  const points: { bx: number; by: number; r: number }[] = [];
  for (let i = 0; i < count; i++) {
    const speed = (30 + hash01(i * 3 + 2, 811) * 22) * (1 + snap.wind * 0.2);
    const windX = 12 + snap.wind * 36;
    const bx = hash01(i * 3 + 1, 811) * 100000 + time * windX + Math.sin(time * 0.85 + i * 1.7) * 16;
    const by = hash01(i * 3 + 3, 811) * 100000 + time * speed;
    const r = 1.8 + hash01(i * 5 + 4, 811) * 2.1;
    points.push({ bx, by, r });
  }
  return points;
}

function drawSnowWorld(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snap: WeatherSnapshot,
  camera: WeatherCamera,
  tierId: 'normal' | 'low',
): void {
  if (snap.snow < 0.01) return;
  const { px, py } = viewWrapPeriods(camera, width, height);
  const sizeScale = Math.max(0.85, Math.min(1.2, Math.pow((camera.zoom || 1) / 0.6, 0.15)));
  ctx.beginPath();
  for (const p of snowBasePoints(snap, tierId)) {
    const { x: sx, y: sy } = projectWorld(wrapWorldCoord(p.bx, camera.x, px), wrapWorldCoord(p.by, camera.y, py), camera, width, height);
    // 包裹边界距屏幕边缘恒有 300*zoom 世界余量（最小缩放 0.18 时约 54px），-12 裁剪恒不触达包裹线
    if (sx < -12 || sx > width + 12 || sy < -12 || sy > height + 12) continue;
    traceDiamond(ctx, sx, sy, p.r * 0.85 * sizeScale, p.r * 1.15 * sizeScale);
  }
  ctx.fillStyle = `rgba(242, 249, 255, ${(0.86 * snap.snow).toFixed(3)})`;
  ctx.fill();
}

/** 灵气 / 星尘微光基准世界坐标（灵山晴光暖金微光、星墟冷青星尘；仙岛各天气 starDust 均为 0） */
export function moteBasePoints(snap: WeatherSnapshot, mapId: string, tierId: 'normal' | 'low'): { bx: number; by: number; r: number; amount: number }[] {
  const clearMote = (1 - snap.storm) * (1 - snap.rain) * (1 - snap.sand) * (1 - snap.snow) * snap.starDust;
  const amount = mapId === 'xingxu' ? Math.max(clearMote, snap.starDust * 0.8) : clearMote;
  const count = Math.round((tierId === 'low' ? 12 : 22) * amount);
  const time = snap.time;
  const points: { bx: number; by: number; r: number; amount: number }[] = [];
  for (let i = 0; i < count; i++) {
    const speedY = mapId === 'xingxu' ? -(14 + hash01(i, 991) * 12) : -(10 + hash01(i, 991) * 10);
    const bx = hash01(i * 3 + 1, 997) * 100000 + time * 6 + Math.sin(time * 0.8 + i) * 9;
    const by = hash01(i * 3 + 2, 997) * 100000 + time * speedY;
    const r = 1.3 + hash01(i * 5 + 3, 997) * 1.8;
    points.push({ bx, by, r, amount });
  }
  return points;
}

function drawMotesWorld(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snap: WeatherSnapshot,
  camera: WeatherCamera,
  tierId: 'normal' | 'low',
  mapId: string,
): void {
  const points = moteBasePoints(snap, mapId, tierId);
  if (points.length === 0) return;
  const amount = points[0]!.amount;
  if (amount < 0.02) return;
  const { px, py } = viewWrapPeriods(camera, width, height);
  ctx.beginPath();
  for (const p of points) {
    const { x: sx, y: sy } = projectWorld(wrapWorldCoord(p.bx, camera.x, px), wrapWorldCoord(p.by, camera.y, py), camera, width, height);
    if (sx < -8 || sx > width + 8 || sy < -8 || sy > height + 8) continue;
    traceDiamond(ctx, sx, sy, p.r, p.r * 1.2);
  }
  ctx.fillStyle = mapId === 'xingxu'
    ? `rgba(154, 228, 236, ${(0.62 * amount).toFixed(3)})`
    : `rgba(248, 222, 146, ${(0.52 * amount).toFixed(3)})`;
  ctx.fill();
}

function drawStarfall(ctx: CanvasRenderingContext2D, width: number, height: number, snap: WeatherSnapshot): void {
  if (snap.starfall < 0.02) return;
  const time = snap.time;
  const period = 5.8;
  const slot = Math.floor(time / period);
  const meteors: { x: number; y: number; vx: number; vy: number; alpha: number }[] = [];
  for (let w = slot - 1; w <= slot; w++) {
    if (w < 0) continue;
    const startT = w * period + hash01(w * 3 + 1, 1009) * (period - 1.5);
    const age = time - startT;
    const dur = 1.05 + hash01(w * 3 + 2, 1009) * 0.35;
    if (age < 0 || age > dur) continue;
    const p = age / dur;
    const startX = width * (0.25 + hash01(w * 3 + 3, 1009) * 0.72);
    const startY = height * (0.04 + hash01(w * 3 + 4, 1009) * 0.24);
    meteors.push({ x: startX - width * 0.36 * p, y: startY + height * 0.32 * p, vx: -width * 0.36, vy: height * 0.32, alpha: Math.sin(p * Math.PI) * snap.starfall });
  }
  if (meteors.length === 0) return;

  ctx.lineCap = 'round';
  for (let pass = 0; pass < 3; pass++) {
    ctx.beginPath();
    for (const m of meteors) {
      const speed = Math.hypot(m.vx, m.vy);
      const ux = m.vx / speed;
      const uy = m.vy / speed;
      const tailLen = pass === 0 ? 118 : pass === 1 ? 80 : 40;
      ctx.moveTo(m.x - ux * tailLen, m.y - uy * tailLen);
      ctx.lineTo(m.x, m.y);
    }
    ctx.lineWidth = pass === 0 ? 3.2 : pass === 1 ? 2 : 1.3;
    ctx.strokeStyle = pass === 0
      ? `rgba(126, 210, 240, ${(0.24 * snap.starfall).toFixed(3)})`
      : pass === 1
        ? `rgba(176, 232, 252, ${(0.55 * snap.starfall).toFixed(3)})`
        : `rgba(248, 252, 255, ${(0.9 * snap.starfall).toFixed(3)})`;
    ctx.stroke();
  }
  ctx.beginPath();
  for (const m of meteors) traceDiamond(ctx, m.x, m.y, 2.6 * m.alpha + 1, 2.6 * m.alpha + 1);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
}

function drawAurora(ctx: CanvasRenderingContext2D, width: number, height: number, snap: WeatherSnapshot): void {
  if (snap.aurora < 0.02) return;
  const time = snap.time;
  const passes: readonly [number, string, string][] = [
    [34, 'rgba(124, 98, 224, ALPHA)', 'rgba(78, 204, 194, ALPHA)'],
    [15, 'rgba(176, 142, 255, ALPHA)', 'rgba(126, 236, 220, ALPHA)'],
  ];
  for (let p = 0; p < passes.length; p++) {
    const [lw, violet, teal] = passes[p]!;
    for (let b = 0; b < 3; b++) {
      const baseY = height * (0.13 + b * 0.15);
      ctx.beginPath();
      ctx.moveTo(-30, baseY);
      ctx.quadraticCurveTo(
        width * 0.5,
        baseY + Math.sin(time * 0.5 + b * 2.1 + p) * 78 - 20,
        width + 30,
        baseY + Math.cos(time * 0.42 + b) * 48,
      );
      ctx.lineWidth = lw;
      ctx.strokeStyle = (b % 2 === 0 ? violet : teal).replace('ALPHA', (0.11 * snap.aurora).toFixed(3));
      ctx.stroke();
    }
  }
}

function drawLightning(ctx: CanvasRenderingContext2D, width: number, height: number, snap: WeatherSnapshot): void {
  if (snap.flash <= 0.01 || snap.thunder < 0.2) return;
  const isVoid = snap.kind === 'voidstorm' || snap.mapId === 'xingxu';
  const seed = snap.boltSeed || 17;
  const startX = width * (0.16 + hash01(1, seed) * 0.68);
  const startY = -8;
  const endY = height * (0.34 + hash01(2, seed) * 0.24);
  const segments = 10;
  const points: [number, number][] = [];
  let x = startX;
  for (let i = 0; i <= segments; i++) {
    const y = startY + ((endY - startY) * i) / segments;
    points.push([x, y]);
    x += (hash01(i * 7 + 5, seed) - 0.5) * (width * 0.075);
  }

  ctx.beginPath();
  ctx.moveTo(points[0]![0], points[0]![1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i]![0], points[i]![1]);

  for (let branch = 0; branch < 2; branch++) {
    const idx = 3 + branch * 3;
    const origin = points[idx];
    if (!origin) continue;
    let bx = origin[0];
    let by = origin[1];
    ctx.moveTo(bx, by);
    const dir = branch === 0 ? -1 : 1;
    for (let s = 0; s < 4; s++) {
      bx += dir * (10 + hash01(s + branch * 17, seed) * 18) + (hash01(s * 3 + branch, seed) - 0.5) * 14;
      by += 14 + hash01(s * 5 + branch, seed) * 18;
      ctx.lineTo(bx, by);
    }
  }

  ctx.lineJoin = 'miter';
  ctx.lineCap = 'round';
  ctx.lineWidth = 5.5;
  ctx.strokeStyle = isVoid
    ? `rgba(172, 132, 255, ${(snap.flash * 0.28).toFixed(3)})`
    : `rgba(190, 224, 255, ${(snap.flash * 0.28).toFixed(3)})`;
  ctx.stroke();

  ctx.lineWidth = 1.8;
  ctx.strokeStyle = isVoid
    ? `rgba(244, 232, 255, ${(snap.flash * 0.96).toFixed(3)})`
    : `rgba(250, 253, 255, ${(snap.flash * 0.96).toFixed(3)})`;
  ctx.stroke();

  ctx.fillStyle = isVoid
    ? `rgba(156, 118, 255, ${(snap.flash * 0.13).toFixed(3)})`
    : `rgba(226, 240, 255, ${(snap.flash * 0.17).toFixed(3)})`;
  ctx.fillRect(0, 0, width, height);
}

/* ------------------------------------------------------------------ */
/* 主入口                                                                */
/* ------------------------------------------------------------------ */

function atmosphericWash(snap: WeatherSnapshot, tint: readonly [number, number, number]): { fill: string; stormDark: string } {
  const rain = snap.rain;
  const snow = snap.snow;
  const sand = snap.sand;
  const spray = snap.seaSpray;
  const aurora = snap.aurora;

  let r = tint[0];
  let g = tint[1];
  let b = tint[2];
  let alpha = rain * 0.11 + snow * 0.12 + sand * 0.26 + spray * 0.08 + aurora * 0.1;
  const totalWeight = rain + snow + sand + spray + aurora;

  if (sand > 0.01) {
    const w = sand * 2;
    const f = Math.min(1, w / (totalWeight + w || 1));
    r += (232 - r) * f;
    g += (194 - g) * f;
    b += (126 - b) * f;
  }
  if (aurora > 0.01 && totalWeight > 0.01) {
    const share = aurora / totalWeight;
    r = Math.round(r + (46 - r) * share * 0.7);
    g = Math.round(g + (30 - g) * share * 0.7);
    b = Math.round(b + (82 - b) * share * 0.7);
  }
  if (totalWeight < 0.01) alpha = 0;
  alpha = Math.min(0.28, alpha + snap.mist * 0.05);
  return {
    fill: alpha > 0.001 ? `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})` : '',
    stormDark: snap.storm > 0.01 && sand < 0.2 ? `rgba(12, 20, 32, ${(snap.storm * 0.16).toFixed(3)})` : '',
  };
}

export function drawMapWeather(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snap: WeatherSnapshot,
  tierId: 'normal' | 'low',
  camera: WeatherCamera = { x: 0, y: 0, zoom: 1 },
): void {
  ctx.clearRect(0, 0, width, height);
  if (!snap.enabled || width <= 1 || height <= 1) return;

  const wash = atmosphericWash(snap, weatherProfileFor(snap.mapId).rainTint);
  if (wash.fill) {
    ctx.fillStyle = wash.fill;
    ctx.fillRect(0, 0, width, height);
  }
  if (wash.stormDark) {
    ctx.fillStyle = wash.stormDark;
    ctx.fillRect(0, 0, width, height);
  }

  // 顺序：天穹光带 → 世界云雾 → 沙尘云与沙线 → 海风 → 雨与绑定水波/溅点 → 世界雪与微光 → 天穹流星与闪电
  drawAurora(ctx, width, height, snap);
  drawMistWorld(ctx, width, height, snap, camera, tierId);
  drawSandWorld(ctx, width, height, snap, camera, tierId);
  drawSeaBreezeWorld(ctx, width, height, snap, camera, tierId);
  drawRainWorld(ctx, width, height, snap, camera, tierId);
  drawRipplesWorld(ctx, width, height, snap, camera, tierId);
  drawLandSplashesWorld(ctx, width, height, snap, camera, tierId);
  drawSnowWorld(ctx, width, height, snap, camera, tierId);
  drawMotesWorld(ctx, width, height, snap, camera, tierId, snap.mapId);
  drawStarfall(ctx, width, height, snap);
  drawLightning(ctx, width, height, snap);
}
