/**
 * 地图天气与环境特效画布绘制（纯函数，画在独立透明覆盖画布 #map-weather 上）。
 *
 * 性能约束（针对低端手机实测优化）：
 * - 不使用逐粒子离屏 drawImage（实测纹理上传开销远大于路径填充），不使用 shadowBlur/filter；
 * - 同种粒子合并进同一 beginPath，一次 stroke / fill；旋转用预计算常量乘加；
 * - 全屏氛围色薄染合并为至多一次 fillRect（只有闪电瞬间额外叠加一次闪光）；
 * - 粒子数量受渲染档位预算硬上限约束，低端档预算显著下调。
 */

import { hash01 } from './noise';
import { weatherProfileFor, type WeatherSnapshot } from '../weather-core';

const TAU = Math.PI * 2;

export function weatherBudget(kind: 'rain' | 'snow' | 'sand' | 'mote' | 'ripple', tierId: 'normal' | 'low'): number {
  if (tierId === 'low') {
    switch (kind) {
      case 'rain': return 44;
      case 'snow': return 24;
      case 'sand': return 28;
      case 'mote': return 12;
      case 'ripple': return 6;
    }
  }
  switch (kind) {
    case 'rain': return 88;
    case 'snow': return 44;
    case 'sand': return 52;
    case 'mote': return 22;
    case 'ripple': return 12;
  }
}

function mixRgb(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

/** 组合单帧唯一全屏薄染色：天气基调色 + 雷暴/风沙压暗 */
function atmosphericWash(snap: WeatherSnapshot, tint: readonly [number, number, number]): { fill: string; stormDark: string } {
  const time = snap.time;
  void time;
  const rain = snap.rain;
  const snow = snap.snow;
  const sand = snap.sand;
  const spray = snap.seaSpray;
  const aurora = snap.aurora;

  // 目标色与权重
  let r = tint[0];
  let g = tint[1];
  let b = tint[2];
  let alpha = rain * 0.11 + snow * 0.12 + sand * 0.28 + spray * 0.08 + aurora * 0.1;
  let totalWeight = rain + snow + sand + spray + aurora;

  if (sand > 0.01) {
    const w = sand * 2;
    r += (232 - r) * Math.min(1, w / (totalWeight + w || 1));
    g += (194 - g) * Math.min(1, w / (totalWeight + w || 1));
    b += (126 - b) * Math.min(1, w / (totalWeight + w || 1));
  }
  if (aurora > 0.01 && totalWeight > 0.01) {
    const share = aurora / totalWeight;
    r = mixRgb(r, 46, share * 0.7);
    g = mixRgb(g, 30, share * 0.7);
    b = mixRgb(b, 82, share * 0.7);
  }
  if (totalWeight < 0.01) alpha = 0;
  // 雾轻压、风暴压暗与沙尘底色合并在同一层低透明色中
  alpha = Math.min(0.28, alpha + snap.mist * 0.06);
  return {
    fill: `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`,
    stormDark: snap.storm > 0.01 && sand < 0.2 ? `rgba(12, 20, 32, ${(snap.storm * 0.16).toFixed(3)})` : '',
  };
}

function traceDiamond(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  ctx.moveTo(x, y - ry);
  ctx.lineTo(x + rx, y);
  ctx.lineTo(x, y + ry);
  ctx.lineTo(x - rx, y);
  ctx.closePath();
}

function drawRain(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snap: WeatherSnapshot,
  tierId: 'normal' | 'low',
  mapId: string,
): void {
  if (snap.rain < 0.01) return;
  const profile = weatherProfileFor(mapId);
  const [tr, tg, tb] = profile.rainTint;
  const slant = 0.2 + snap.storm * 0.2; // 雷暴雨更斜
  const budget = weatherBudget('rain', tierId);
  const farCount = Math.round(budget * 0.6 * snap.rain);
  const nearCount = Math.round(budget * 0.4 * snap.rain);
  const time = snap.time;
  const fallSpeed = 640 + snap.storm * 260;

  ctx.lineCap = 'round';
  // 远雨：细短淡
  ctx.beginPath();
  for (let i = 0; i < farCount; i++) {
    const x = (((hash01(i * 4 + 1, 701) * width + time * fallSpeed * slant) % width) + width) % width;
    const y = (hash01(i * 4 + 2, 701) * height + time * fallSpeed) % (height + 40) - 20;
    const len = 13 + hash01(i * 4 + 3, 701) * 9;
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * slant, y + len);
  }
  ctx.strokeStyle = `rgba(${tr}, ${tg}, ${tb}, ${(0.26 * snap.rain).toFixed(3)})`;
  ctx.lineWidth = 1;
  ctx.stroke();

  // 近雨：略粗长
  ctx.beginPath();
  for (let i = 0; i < nearCount; i++) {
    const seedI = i + 500;
    const x = (((hash01(seedI * 4 + 1, 709) * width + time * fallSpeed * 1.12 * slant) % width) + width) % width;
    const y = (hash01(seedI * 4 + 2, 709) * height + time * fallSpeed * 1.12) % (height + 60) - 30;
    const len = 22 + hash01(seedI * 4 + 3, 709) * 14;
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * slant, y + len);
  }
  ctx.strokeStyle = `rgba(${tr}, ${tg}, ${tb}, ${(0.38 * snap.rain).toFixed(3)})`;
  ctx.lineWidth = tierId === 'low' ? 1.1 : 1.35;
  ctx.stroke();

  // 海面/地面雨滴涟漪（海岛画在海面上；浮空仙山不画水圈）
  if (mapId === 'cangming' || mapId === 'renjian' || mapId === 'lingshan_shijia') {
    const rippleBudget = weatherBudget('ripple', tierId);
    const count = Math.round(rippleBudget * Math.min(1, snap.rain));
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const phase = (time * (0.9 + hash01(i, 73) * 0.6) + hash01(i, 91)) % 1;
      const x = hash01(i * 3 + 1, 733) * width;
      const y = height * (0.42 + hash01(i * 3 + 2, 733) * 0.52);
      const rx = 2 + phase * (mapId === 'cangming' ? 12 : 8);
      const ry = rx * 0.32;
      ctx.moveTo(x + rx, y);
      ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    }
    ctx.strokeStyle = `rgba(${tr}, ${tg}, ${tb}, ${(0.24 * snap.rain).toFixed(3)})`;
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }
}

function drawSnow(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snap: WeatherSnapshot,
  tierId: 'normal' | 'low',
): void {
  if (snap.snow < 0.01) return;
  const count = Math.round(weatherBudget('snow', tierId) * snap.snow);
  const time = snap.time;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const speed = 38 + hash01(i * 3 + 2, 811) * 26;
    const x = (((hash01(i * 3 + 1, 811) * width + time * 14 + Math.sin(time * 0.9 + i) * 16) % width) + width) % width;
    const y = (hash01(i * 3 + 3, 811) * height + time * speed) % (height + 16) - 8;
    const r = 1.8 + hash01(i * 5 + 4, 811) * 2.1;
    traceDiamond(ctx, x, y, r * 0.85, r * 1.15);
  }
  ctx.fillStyle = `rgba(242, 249, 255, ${(0.86 * snap.snow).toFixed(3)})`;
  ctx.fill();
}

function drawSand(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snap: WeatherSnapshot,
  tierId: 'normal' | 'low',
): void {
  if (snap.sand < 0.01) return;
  const count = Math.round(weatherBudget('sand', tierId) * snap.sand);
  const time = snap.time;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const speed = 420 + hash01(i * 3 + 2, 877) * 280;
    const x = (hash01(i * 3 + 1, 877) * width + time * speed) % width;
    const y = (hash01(i * 3 + 3, 877) * height + time * 28) % height;
    const len = 24 + hash01(i * 5 + 4, 877) * 38;
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + 2.5);
  }
  ctx.strokeStyle = `rgba(248, 220, 162, ${(0.52 * snap.sand).toFixed(3)})`;
  ctx.lineWidth = 1.35;
  ctx.stroke();

  // 3 团低空翻涌沙雾（多椭圆合并进同一 path，nonzero 规则重叠不叠 alpha）
  const bandW = width * 0.6;
  ctx.fillStyle = `rgba(244, 206, 140, ${(0.075 * snap.sand).toFixed(3)})`;
  for (let b = 0; b < 3; b++) {
    const bx = ((hash01(b + 3, 881) * width + time * (130 + b * 38)) % (width + bandW)) - bandW * 0.35;
    const by = height * (0.28 + b * 0.23) + Math.sin(time * 0.7 + b) * 18;
    ctx.beginPath();
    for (let p = 0; p < 4; p++) {
      const ox = (p - 1.5) * bandW * 0.24;
      ctx.moveTo(bx + ox + bandW * 0.32, by);
      ctx.ellipse(bx + ox, by, bandW * 0.32, 32 + hash01(p + b * 5, 887) * 20, 0, 0, TAU);
    }
    ctx.fill();
  }
}

function drawSeaBreeze(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snap: WeatherSnapshot,
  tierId: 'normal' | 'low',
): void {
  if (snap.seaSpray < 0.01) return;
  const count = Math.round(weatherBudget('mote', tierId) * 0.8 * snap.seaSpray);
  const time = snap.time;
  // 细碎海盐飞沫/浪花晶点（菱形小点，不是花瓣）
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const x = (hash01(i * 3 + 1, 911) * width + time * (38 + hash01(i, 912) * 26)) % width;
    const y = (hash01(i * 3 + 2, 911) * height + time * 9 + Math.sin(time * 1.2 + i) * 10) % height;
    const r = 1.9 + hash01(i * 5 + 3, 913) * 1.9;
    traceDiamond(ctx, x, y, r * 1.2, r * 0.8);
  }
  ctx.fillStyle = `rgba(230, 248, 252, ${(0.66 * snap.seaSpray).toFixed(3)})`;
  ctx.fill();

  // 若有若无的海风长痕（4 条极淡曲线合并为一次 stroke）
  ctx.beginPath();
  for (let k = 0; k < 4; k++) {
    const baseY = height * (0.22 + k * 0.18) + Math.sin(time * 0.5 + k) * 14;
    const offset = ((time * 46 + k * width * 0.31) % (width * 1.4)) - width * 0.3;
    ctx.moveTo(offset - 90, baseY);
    ctx.quadraticCurveTo(offset, baseY - 12, offset + 90, baseY);
  }
  ctx.strokeStyle = `rgba(224, 246, 250, ${(0.2 * snap.seaSpray).toFixed(3)})`;
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function drawMist(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snap: WeatherSnapshot,
  tierId: 'normal' | 'low',
): void {
  if (snap.mist < 0.01) return;
  const bands = snap.mist > 0.6 ? (tierId === 'low' ? 4 : 6) : tierId === 'low' ? 3 : 4;
  const time = snap.time;
  const colorAlpha = 0.075 * snap.mist;
  ctx.fillStyle = `rgba(226, 238, 240, ${colorAlpha.toFixed(3)})`;
  // 每条雾带由 4 个同向椭圆合并进同一 path（nonzero 规则下重叠处不叠加透明度），再整体一次 fill
  for (let b = 0; b < bands; b++) {
    const bandW = width * 0.56;
    const cx = ((hash01(b * 7 + 1, 953) * width + time * (12 + b * 2.5)) % (width + bandW)) - bandW * 0.35;
    const cy = height * (0.16 + hash01(b * 7 + 2, 953) * 0.72) + Math.sin(time * 0.35 + b) * 12;
    ctx.beginPath();
    for (let p = 0; p < 4; p++) {
      const ox = (p - 1.5) * bandW * 0.22;
      ctx.moveTo(cx + ox + bandW * 0.32, cy);
      ctx.ellipse(cx + ox, cy, bandW * 0.32, 26 + hash01(p + b, 957) * 18, 0, 0, TAU);
    }
    ctx.fill();
  }
}

function drawMotes(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snap: WeatherSnapshot,
  tierId: 'normal' | 'low',
  mapId: string,
): void {
  // clear 时的灵气/暖尘微光；星墟 starDust 时的星尘微光
  const clearMote = (1 - snap.storm) * (1 - snap.rain) * (1 - snap.sand) * (1 - snap.snow) * snap.starDust;
  const dustAmount = mapId === 'xingxu' ? Math.max(clearMote, snap.starDust * 0.8) : clearMote;
  if (dustAmount < 0.02) return;
  const count = Math.round(weatherBudget('mote', tierId) * dustAmount);
  const time = snap.time;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const speedY = mapId === 'xingxu' ? -12 - hash01(i, 991) * 12 : -8 - hash01(i, 991) * 10;
    const x = (((hash01(i * 3 + 1, 997) * width + time * 6 + Math.sin(time * 0.8 + i) * 9) % width) + width) % width;
    const y = ((hash01(i * 3 + 2, 997) * height + time * speedY) % height + height) % height;
    const r = 1.3 + hash01(i * 5 + 3, 997) * 1.8;
    traceDiamond(ctx, x, y, r, r * 1.2);
  }
  ctx.fillStyle = mapId === 'xingxu'
    ? `rgba(154, 228, 236, ${(0.62 * dustAmount).toFixed(3)})`
    : `rgba(248, 222, 146, ${(0.52 * dustAmount).toFixed(3)})`;
  ctx.fill();
}

function drawStarfall(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snap: WeatherSnapshot,
): void {
  if (snap.starfall < 0.02) return;
  const time = snap.time;
  const period = 5.8;
  const slot = Math.floor(time / period);
  // 本窗与上一窗内的流星（保证间隔足够均匀且不会在边界突跳）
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
    const vx = -width * 0.36;
    const vy = height * 0.32;
    const fade = Math.sin(p * Math.PI);
    meteors.push({ x: startX + vx * p, y: startY + vy * p, vx, vy, alpha: fade * snap.starfall });
  }
  if (meteors.length === 0) return;

  ctx.lineCap = 'round';
  // 外层柔尾与内层亮芯各一次 stroke（渐变光尾分段缩短）
  for (let pass = 0; pass < 3; pass++) {
    ctx.beginPath();
    for (const m of meteors) {
      const speed = Math.hypot(m.vx, m.vy);
      const ux = m.vx / speed;
      const uy = m.vy / speed;
      const tailLen = (pass === 0 ? 118 : pass === 1 ? 80 : 40);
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

function drawAurora(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snap: WeatherSnapshot,
): void {
  if (snap.aurora < 0.02) return;
  const time = snap.time;
  // 三条缓慢流动的灵潮光带，宽描边一次画三条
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

function drawWindStreaks(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snap: WeatherSnapshot,
  color: string,
): void {
  if (snap.wind < 0.25 || snap.rain > 0.1 || snap.sand > 0.1) return;
  const time = snap.time;
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const y = height * (0.15 + hash01(i, 1031) * 0.7);
    const x = ((hash01(i, 1033) * width + time * (140 + i * 20)) % (width + 160)) - 80;
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 45, y - 6, x + 90, y);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawLightning(ctx: CanvasRenderingContext2D, width: number, height: number, snap: WeatherSnapshot): void {
  if (snap.flash <= 0.01 || snap.thunder < 0.2) return;
  const isVoid = snap.kind === 'voidstorm' || snap.mapId === 'xingxu';
  const seed = snap.boltSeed || 17;
  // 闪电位置偏上中部天空，避免每次正中遮挡主界面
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

  // 两条分岔支电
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

  // 全屏闪光（仅此一层，瞬时衰减）
  ctx.fillStyle = isVoid
    ? `rgba(156, 118, 255, ${(snap.flash * 0.13).toFixed(3)})`
    : `rgba(226, 240, 255, ${(snap.flash * 0.17).toFixed(3)})`;
  ctx.fillRect(0, 0, width, height);
}

export function drawMapWeather(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  snap: WeatherSnapshot,
  tierId: 'normal' | 'low',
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

  // 雾在最底层，其次灵潮/风痕/沙带，再次雨雪飞沫，流星与闪电在最上方
  drawMist(ctx, width, height, snap, tierId);
  drawAurora(ctx, width, height, snap);
  drawSand(ctx, width, height, snap, tierId);
  drawSeaBreeze(ctx, width, height, snap, tierId);
  drawWindStreaks(ctx, width, height, snap, snap.mapId === 'xingxu' ? 'rgba(176, 146, 248, 0.16)' : 'rgba(232, 238, 232, 0.12)');
  drawRain(ctx, width, height, snap, tierId, snap.mapId);
  drawSnow(ctx, width, height, snap, tierId);
  drawMotes(ctx, width, height, snap, tierId, snap.mapId);
  drawStarfall(ctx, width, height, snap);
  drawLightning(ctx, width, height, snap);
}

