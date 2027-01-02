import { PALETTE, mix } from '../../palette';
import {
  drawDeadTree,
  drawMist,
  drawPeak,
  drawRange,
  fillRock,
  islandShape,
  scatter,
  type BuildColors,
  type RockColors,
  type TreeColors,
} from '../landforms';
import type { MapStyle } from '../style';
import { composeLandform, type Theme } from './shared';

/**
 * 荒原：大世边缘的戈壁。底色是沙地，沙丘层层铺开，
 * 地点是平顶的台地与土筑的屋舍，枯树零星。
 */

const SAND = ['#c9a676', '#b98f5e', '#a67c4c'] as const;
const NIGHT = ['#141018', '#1d1620', '#2a2028'] as const;
const FOG = '#b89a78';
const MIST = '#e8cfa6';
const GLOW = '#f2b45a';
const HAZE = '#d9bf96';

const ROCK: RockColors = { body: '#b98657', dark: '#5a3a28', rim: '#f3d7a2', top: '#c99a66' };
const BUILD: BuildColors = { wall: '#d9b78c', roof: '#6b4a34', trim: PALETTE.gold, shadow: '#3d2a20', styleTag: 'adobe' };
const TREE: TreeColors = { leaf: '#6b5a3a', leafLight: '#8a7448', trunk: '#3b2b20' };

const theme: Theme = {
  rock: ROCK,
  build: BUILD,
  tree: TREE,
  glow: GLOW,
  mist: MIST,
  fog: FOG,
  eerie: PALETTE.jade,
  drawBack(ctx, at, baseY, size, seed, kind, rock) {
    if (kind === 'cave') {
      drawPeak(ctx, at.x, baseY + 6, size * 0.9, size * 0.5, seed + 1, rock);
      return;
    }
    if (kind === 'gate' || kind === 'peak' || kind === 'ruin' || kind === 'wild') {
      drawPeak(ctx, at.x - size * 0.28, baseY + 6, size * 0.5, size * 0.36, seed + 1, rock);
      drawPeak(ctx, at.x + size * 0.3, baseY + 6, size * 0.42, size * 0.26, seed + 2, rock);
    }
  },
  drawGround(ctx, cx, baseY, width, depth, seed, _kind, rock) {
    fillRock(ctx, islandShape(cx, baseY, width, depth, seed, 'mesa'), rock, seed, 'bands');
  },
  surfaceProfile: 'mesa',
  drawFlora(ctx, cx, baseY, spread, count, seed, colors, minHeight, maxHeight, surfaceYAt) {
    scatter(
      ctx,
      cx,
      baseY,
      spread,
      count,
      seed,
      (x, y, height) => drawDeadTree(ctx, x, y, height, colors),
      minHeight,
      maxHeight,
      surfaceYAt,
    );
  },
  drawFoot(ctx, cx, baseY, size, depth) {
    drawMist(ctx, cx, baseY + depth, size * 0.8, depth * 0.28, '#3a2418', 0.35);
    drawMist(ctx, cx + size * 0.2, baseY + depth * 0.94, size * 0.5, depth * 0.16, MIST, 0.35);
  },
};

function drawFar(ctx: CanvasRenderingContext2D, width: number, height: number, seed: number): void {
  const colors: RockColors = {
    body: mix(ROCK.body, HAZE, 0.55),
    dark: mix(ROCK.dark, HAZE, 0.55),
    rim: '#f3e2bd',
    top: mix(ROCK.top, HAZE, 0.55),
  };

  // 沙丘：自上而下层层铺开，越靠下越清晰
  const bands = [
    { base: 0.1, amplitude: 0.05, frequency: 0.0016, opacity: 0.4 },
    { base: 0.3, amplitude: 0.045, frequency: 0.0019, opacity: 0.42 },
    { base: 0.5, amplitude: 0.04, frequency: 0.0022, opacity: 0.45 },
    { base: 0.7, amplitude: 0.045, frequency: 0.0018, opacity: 0.48 },
    { base: 0.9, amplitude: 0.05, frequency: 0.002, opacity: 0.5 },
  ];
  bands.forEach((band, index) => {
    drawRange(
      ctx,
      width,
      height * band.base,
      height * band.amplitude,
      band.frequency,
      seed + index * 57,
      colors,
      band.opacity,
    );
  });
}

export const huangyuan: MapStyle = {
  id: 'huangyuan',
  name: '荒原',
  sky: SAND,
  nightSky: NIGHT,
  mist: MIST,
  stars: false,
  moon: false,
  cloudCount: 6,
  driftCount: 8,
  drawFar,
  drawLandform: (ctx, spec) => composeLandform(ctx, spec, theme),
};
