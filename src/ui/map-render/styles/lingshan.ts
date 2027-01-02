import { PALETTE, mix } from '../../palette';
import {
  drawForest,
  drawMist,
  drawPeak,
  drawRange,
  fillRock,
  islandShape,
  type BuildColors,
  type RockColors,
  type TreeColors,
} from '../landforms';
import type { LandformSpec, MapStyle } from '../style';
import { composeLandform, type Theme } from './shared';

/**
 * 灵山：浮空仙山悬于云海之上，殿宇点着鎏金灯火。
 * 画法取自参考图——深蓝夜空、暖金光线、云雾缭绕、细节丰富；
 * 地貌长在地点坐标上，因此山门、坊市、灵田、洞府各居其位。
 */

const DAY_SKY = ['#143258', '#2f5d8e', '#86b2d0'] as const;
const FOG = '#6b8cb0';
const MIST = '#dfe9f5';
const GLOW = PALETTE.goldLight;
const WATER = '#cfe6f5';

const ROCK: RockColors = { body: '#55709a', dark: '#1a2a48', rim: GLOW, top: '#3d6f73' };
const BUILD: BuildColors = { wall: '#d9d1bf', roof: '#22314f', trim: PALETTE.gold, shadow: '#131e36', styleTag: 'classic' };
const TREE: TreeColors = { leaf: '#1f4a4f', leafLight: '#2f6b68', trunk: '#1b2434' };

/** 后景山体：先画，随后被浮岛压住山脚 */
function drawBack(
  ctx: CanvasRenderingContext2D,
  at: { x: number; y: number },
  baseY: number,
  size: number,
  seed: number,
  kind: string,
  rock: RockColors,
): void {
  switch (kind) {
    case 'gate':
      drawPeak(ctx, at.x - size * 0.3, baseY + 4, size * 0.46, size * 0.6, seed + 1, rock);
      drawPeak(ctx, at.x + size * 0.32, baseY + 4, size * 0.4, size * 0.42, seed + 2, rock);
      break;
    case 'peak':
      drawPeak(ctx, at.x, baseY + 4, size * 0.95, size * 0.78, seed + 1, rock);
      drawPeak(ctx, at.x - size * 0.38, baseY + 4, size * 0.4, size * 0.4, seed + 2, rock);
      break;
    case 'cave':
      drawPeak(ctx, at.x, baseY + 4, size * 0.86, size * 0.66, seed + 1, rock);
      break;
    case 'wild':
      drawPeak(ctx, at.x + size * 0.2, baseY + 4, size * 0.5, size * 0.44, seed + 1, rock);
      break;
    case 'ruin':
      drawPeak(ctx, at.x - size * 0.22, baseY + 4, size * 0.4, size * 0.36, seed + 1, rock);
      break;
    case 'pagoda':
      drawPeak(ctx, at.x + size * 0.26, baseY + 4, size * 0.34, size * 0.3, seed + 1, rock);
      break;
    default:
      break;
  }
}

export const lingshanTheme: Theme = {
  rock: ROCK,
  build: BUILD,
  tree: TREE,
  glow: GLOW,
  mist: MIST,
  fog: FOG,
  eerie: PALETTE.jade,
  surfaceProfile: 'cone',
  drawBack,
  drawGround(ctx, cx, baseY, width, depth, seed, kind, rock) {
    const jagged = kind === 'ruin' || kind === 'wild' ? 1.4 : 1;
    fillRock(ctx, islandShape(cx, baseY, width, depth, seed, 'cone', jagged), rock, seed);
  },
  drawFlora(ctx, cx, baseY, spread, count, seed, colors, minHeight, maxHeight, surfaceYAt) {
    drawForest(ctx, cx, baseY, spread, count, seed, colors, minHeight, maxHeight, surfaceYAt);
  },
  /** 岛底云雾：把山根化进云海 */
  drawFoot(ctx, cx, baseY, size, depth) {
    drawMist(ctx, cx, baseY + depth * 0.78, size * 0.72, depth * 0.34, MIST, 0.55);
    drawMist(ctx, cx - size * 0.25, baseY + depth * 0.6, size * 0.4, depth * 0.2, MIST, 0.35);
    drawMist(ctx, cx + size * 0.28, baseY + depth * 0.66, size * 0.42, depth * 0.22, MIST, 0.35);
  },
  waterfall: WATER,
};

/** 云海之上的远山：四道淡色山影横贯世界上下 */
export function drawCloudSeaFar(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  seed: number,
  rock: RockColors,
  fog: string,
  glow: string,
): void {
  const bands = [
    { base: 0.15, amplitude: 0.1, frequency: 0.0026, haze: 0.78, opacity: 0.5 },
    { base: 0.26, amplitude: 0.08, frequency: 0.0034, haze: 0.66, opacity: 0.6 },
    { base: 0.8, amplitude: 0.09, frequency: 0.003, haze: 0.68, opacity: 0.55 },
    { base: 0.93, amplitude: 0.1, frequency: 0.0024, haze: 0.58, opacity: 0.65 },
  ];

  bands.forEach((band, index) => {
    const colors: RockColors = {
      body: mix(rock.body, fog, band.haze),
      dark: mix(rock.dark, fog, band.haze),
      rim: mix(glow, fog, band.haze),
      top: mix(rock.top, fog, band.haze),
    };
    drawRange(
      ctx,
      width,
      height * band.base,
      height * band.amplitude,
      band.frequency,
      seed + index * 101,
      colors,
      band.opacity,
    );
  });
}

export const lingshan: MapStyle = {
  id: 'lingshan',
  name: '灵山',
  sky: DAY_SKY,
  mist: MIST,
  stars: true,
  moon: true,
  cloudCount: 32,
  driftCount: 14,
  drawFar: (ctx, width, height, seed) => drawCloudSeaFar(ctx, width, height, seed, ROCK, FOG, GLOW),
  drawLandform: (ctx: CanvasRenderingContext2D, spec: LandformSpec) =>
    composeLandform(ctx, spec, lingshanTheme),
};
