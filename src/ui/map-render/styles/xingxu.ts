import { PALETTE, mix } from '../../palette';
import {
  drawMist,
  drawPeak,
  drawSpike,
  fillRock,
  islandShape,
  scatter,
  type BuildColors,
  type RockColors,
  type TreeColors,
} from '../landforms';
import { hash01 } from '../noise';
import type { MapStyle } from '../style';
import { composeLandform, type Theme } from './shared';

/**
 * 星墟：大世界之外的虚空。底色是深紫的星云，地点是棱角分明的晶簇与残骸，
 * 灯火是冷青色的光，昼夜在这里没有分别。
 */

const VOID = ['#0f0b24', '#1b1440', '#2c1d55'] as const;
const FOG = '#4a4470';
const MIST = '#8f7fd8';
const GLOW = '#9fe0cc';

const ROCK: RockColors = { body: '#4a3f7a', dark: '#171233', rim: GLOW, top: '#5d4f96' };
const BUILD: BuildColors = { wall: '#8f8aa8', roof: '#2a2450', trim: GLOW, shadow: '#120f26', styleTag: 'crystal' };
const TREE: TreeColors = { leaf: '#3c6f8f', leafLight: '#7fd6e8', trunk: '#1c1836' };

const theme: Theme = {
  rock: ROCK,
  build: BUILD,
  tree: TREE,
  glow: GLOW,
  mist: MIST,
  fog: FOG,
  eerie: PALETTE.goldLight,
  drawBack(ctx, at, baseY, size, seed, kind, rock) {
    if (kind === 'cave') {
      drawPeak(ctx, at.x, baseY + 6, size * 0.8, size * 0.6, seed + 1, rock);
      return;
    }
    if (kind === 'gate' || kind === 'peak' || kind === 'pagoda' || kind === 'ruin') {
      drawPeak(ctx, at.x - size * 0.3, baseY + 6, size * 0.3, size * 0.62, seed + 1, rock);
      drawPeak(ctx, at.x + size * 0.32, baseY + 6, size * 0.26, size * 0.44, seed + 2, rock);
    }
  },
  drawGround(ctx, cx, baseY, width, depth, seed, _kind, rock) {
    fillRock(ctx, islandShape(cx, baseY, width, depth, seed, 'shard'), rock, seed);
  },
  surfaceProfile: 'shard',
  drawFlora(ctx, cx, baseY, spread, count, seed, colors, minHeight, maxHeight, surfaceYAt) {
    scatter(
      ctx,
      cx,
      baseY,
      spread,
      count,
      seed,
      (x, y, height) => drawSpike(ctx, x, y, height, colors),
      minHeight,
      maxHeight,
      surfaceYAt,
    );
  },
  drawFoot(ctx, cx, baseY, size, depth) {
    drawMist(ctx, cx, baseY + depth * 0.8, size * 0.66, depth * 0.3, MIST, 0.4);
  },
};

function drawFar(ctx: CanvasRenderingContext2D, width: number, height: number, seed: number): void {
  const colors: RockColors = {
    body: mix(ROCK.body, '#2a2150', 0.5),
    dark: mix(ROCK.dark, '#2a2150', 0.5),
    rim: mix(GLOW, '#2a2150', 0.6),
    top: mix(ROCK.top, '#2a2150', 0.5),
  };

  // 远处的晶簇剪影：细长、倒悬
  for (let i = 0; i < 12; i++) {
    const x = width * (0.05 + 0.082 * i) + (hash01(i * 7 + 1, seed) - 0.5) * 180;
    const y = height * (i % 2 === 0 ? 0.1 : 0.9) + (hash01(i * 7 + 2, seed) - 0.5) * 140;
    const size = 120 + hash01(i * 7 + 3, seed) * 180;
    drawPeak(ctx, x, y, size * 0.5, size, seed + i * 17, colors);
  }
}

export const xingxu: MapStyle = {
  id: 'xingxu',
  name: '星墟',
  sky: VOID,
  nightSky: VOID,
  mist: MIST,
  stars: true,
  moon: false,
  cloudCount: 24,
  driftCount: 16,
  drawFar,
  drawLandform: (ctx, spec) => composeLandform(ctx, spec, theme),
};
