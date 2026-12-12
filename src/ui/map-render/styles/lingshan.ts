import type { LandformKind } from '../../../core/map';
import { PALETTE, mix } from '../../palette';
import {
  drawCaveMouth,
  drawForest,
  drawGate,
  drawHall,
  drawHouses,
  drawMist,
  drawPagoda,
  drawPavilion,
  drawPeak,
  drawRange,
  drawRuin,
  drawTerraces,
  drawWaterfall,
  fillRock,
  islandShape,
  type BuildColors,
  type RockColors,
  type TreeColors,
} from '../landforms';
import { landformOf, type LandformSpec, type Light, type MapStyle } from '../style';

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
const BUILD: BuildColors = { wall: '#d9d1bf', roof: '#22314f', trim: PALETTE.gold, shadow: '#131e36' };
const TREE: TreeColors = { leaf: '#1f4a4f', leafLight: '#2f6b68', trunk: '#1b2434' };

/** 传闻中的地点：整体褪成雾中剪影 */
function fogged<T extends object>(colors: T): T {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(colors)) result[key] = mix(value, FOG, 0.5);
  return result as unknown as T;
}

const DEPTH: Record<LandformKind, number> = {
  gate: 0.9,
  hall: 0.85,
  pagoda: 1.1,
  market: 0.7,
  village: 0.6,
  field: 0.55,
  road: 0.8,
  wild: 0.85,
  cave: 1,
  peak: 1.15,
  ruin: 0.8,
};

const WIDTH: Record<LandformKind, number> = {
  gate: 1,
  hall: 0.9,
  pagoda: 0.72,
  market: 1,
  village: 0.92,
  field: 1,
  road: 0.78,
  wild: 1,
  cave: 0.9,
  peak: 0.95,
  ruin: 0.9,
};

function drawFar(ctx: CanvasRenderingContext2D, width: number, height: number, seed: number): void {
  const bands = [
    { base: 0.15, amplitude: 0.1, frequency: 0.0026, haze: 0.78, opacity: 0.5 },
    { base: 0.26, amplitude: 0.08, frequency: 0.0034, haze: 0.66, opacity: 0.6 },
    { base: 0.8, amplitude: 0.09, frequency: 0.003, haze: 0.68, opacity: 0.55 },
    { base: 0.93, amplitude: 0.1, frequency: 0.0024, haze: 0.58, opacity: 0.65 },
  ];

  bands.forEach((band, index) => {
    const colors: RockColors = {
      body: mix(ROCK.body, FOG, band.haze),
      dark: mix(ROCK.dark, FOG, band.haze),
      rim: mix(GLOW, FOG, band.haze),
      top: mix(ROCK.top, FOG, band.haze),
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

function drawLandform(ctx: CanvasRenderingContext2D, spec: LandformSpec): Light[] {
  const { at, size, seed, explored } = spec;
  const kind = landformOf(spec.node);
  const k = size / 300;
  const rock = explored ? ROCK : fogged(ROCK);
  const build = explored ? BUILD : fogged(BUILD);
  const tree = explored ? TREE : fogged(TREE);
  const lights: Light[] = [];
  const baseY = at.y + 6;
  const depth = size * DEPTH[kind];

  // 后景山体：先画，随后被浮岛压住山脚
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

  const jagged = kind === 'ruin' || kind === 'wild' ? 1.4 : 1;
  const shape = islandShape(at.x, baseY, size * WIDTH[kind], depth, seed, 'cone', jagged);
  fillRock(ctx, shape, rock, seed);

  switch (kind) {
    case 'gate':
      drawForest(ctx, at.x - size * 0.36, baseY + 2, size * 0.16, 3, seed + 11, tree, 22, 40);
      drawForest(ctx, at.x + size * 0.36, baseY + 2, size * 0.16, 3, seed + 12, tree, 22, 40);
      lights.push(...drawGate(ctx, at.x, at.y, 96 * k, 62 * k, build, GLOW));
      break;
    case 'hall':
      drawForest(ctx, at.x - size * 0.34, baseY + 2, size * 0.14, 2, seed + 11, tree, 22, 36);
      drawForest(ctx, at.x + size * 0.34, baseY + 2, size * 0.14, 2, seed + 12, tree, 22, 36);
      lights.push(...drawHall(ctx, at.x, at.y, 84 * k, 30 * k, build, GLOW));
      break;
    case 'pagoda':
      lights.push(...drawPagoda(ctx, at.x, at.y, 54 * k, 4, build, GLOW));
      break;
    case 'market':
      lights.push(...drawPagoda(ctx, at.x, at.y - 14 * k, 40 * k, 2, build, GLOW));
      lights.push(...drawHouses(ctx, at.x, at.y, size * 0.62, 5, seed + 21, build, GLOW));
      break;
    case 'village':
      drawForest(ctx, at.x - size * 0.34, baseY + 2, size * 0.14, 2, seed + 11, tree, 18, 30);
      drawForest(ctx, at.x + size * 0.34, baseY + 2, size * 0.14, 2, seed + 12, tree, 18, 30);
      lights.push(...drawHouses(ctx, at.x, at.y, size * 0.42, 3, seed + 31, build, GLOW));
      drawTerraces(ctx, at.x, at.y + 10, size * 0.5, 2, mix(rock.top, PALETTE.gold, 0.25), rock.dark);
      break;
    case 'field':
      lights.push(...drawHouses(ctx, at.x - size * 0.3, at.y, 0, 1, seed + 41, build, GLOW));
      drawTerraces(ctx, at.x + size * 0.08, at.y + 2, size * 0.56, 3, '#4f8a6b', rock.dark);
      drawWaterfall(ctx, at.x + size * 0.44, baseY + 8, depth * 0.8, 7 * k, WATER);
      break;
    case 'road':
      drawForest(ctx, at.x - size * 0.24, baseY + 2, size * 0.12, 2, seed + 11, tree, 18, 28);
      lights.push(...drawPavilion(ctx, at.x, at.y, 34 * k, 26 * k, build, GLOW));
      break;
    case 'wild':
      drawForest(ctx, at.x, baseY + 2, size * 0.74, 9, seed + 51, tree, 26, 52);
      break;
    case 'cave':
      drawForest(ctx, at.x - size * 0.32, baseY + 2, size * 0.12, 2, seed + 11, tree, 20, 32);
      drawWaterfall(ctx, at.x + size * 0.24, baseY - size * 0.16, size * 0.8, 8 * k, WATER);
      lights.push(...drawCaveMouth(ctx, at.x, at.y - 2, 58 * k, 46 * k, rock.dark, rock.rim, PALETTE.jade));
      break;
    case 'peak':
      drawForest(ctx, at.x - size * 0.3, baseY + 2, size * 0.14, 2, seed + 11, tree, 18, 30);
      drawForest(ctx, at.x + size * 0.3, baseY + 2, size * 0.14, 2, seed + 12, tree, 18, 30);
      lights.push(...drawPavilion(ctx, at.x, at.y, 40 * k, 28 * k, build, GLOW));
      drawMist(ctx, at.x, baseY - size * 0.2, size * 0.6, size * 0.12, MIST, 0.4);
      break;
    case 'ruin':
      lights.push(...drawRuin(ctx, at.x, at.y, size * 0.5, seed + 61, build, PALETTE.jade));
      break;
  }

  // 有人烟的地点在夜里透出一圈暖光
  if (explored && kind !== 'wild' && kind !== 'ruin') {
    lights.push({ x: at.x, y: at.y - 18 * k, radius: size * 0.3, color: GLOW, strength: 0.28 });
  }

  // 岛底云雾：把山根化进云海
  drawMist(ctx, at.x, baseY + depth * 0.78, size * 0.72, depth * 0.34, MIST, 0.55);
  drawMist(ctx, at.x - size * 0.25, baseY + depth * 0.6, size * 0.4, depth * 0.2, MIST, 0.35);
  drawMist(ctx, at.x + size * 0.28, baseY + depth * 0.66, size * 0.42, depth * 0.22, MIST, 0.35);

  return explored ? lights : [];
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
  drawFar,
  drawLandform,
};
