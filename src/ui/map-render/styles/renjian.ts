import { PALETTE, fade, mix } from '../../palette';
import {
  drawMist,
  drawPeak,
  drawRange,
  drawRoundTree,
  fillRock,
  islandShape,
  scatter,
  type BuildColors,
  type RockColors,
  type TreeColors,
} from '../landforms';
import { hash01, noise1d } from '../noise';
import type { MapStyle } from '../style';
import { composeLandform, type Theme } from './shared';

/**
 * 人间：整张地图是俯瞰的国土——田块、河湾与远山作底，城镇与村落长在丘陵上。
 * 底色是大地而不是天空，因此不画星辰与月轮。
 */

const LAND = ['#8fae8a', '#7fa07c', '#6c906e'] as const;
const NIGHT = ['#0f1a1c', '#14242a', '#1a2f33'] as const;
const FOG = '#a9b3a0';
const MIST = '#e8e2d0';
const GLOW = '#f0c060';
const HAZE = '#b9cbb4';

const ROCK: RockColors = { body: '#6f9273', dark: '#2e4a45', rim: '#f1d9a0', top: '#86ad74' };
const BUILD: BuildColors = { wall: '#e9dfc8', roof: '#4a4a5c', trim: PALETTE.gold, shadow: '#2b2f3a' };
const TREE: TreeColors = { leaf: '#3f6b4a', leafLight: '#5d8a58', trunk: '#3a2f2a' };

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
    if (kind === 'gate' || kind === 'market' || kind === 'peak' || kind === 'pagoda') {
      drawPeak(ctx, at.x - size * 0.26, baseY + 6, size * 0.7, size * 0.34, seed + 1, rock);
      drawPeak(ctx, at.x + size * 0.3, baseY + 6, size * 0.6, size * 0.26, seed + 2, rock);
    }
  },
  drawGround(ctx, cx, baseY, width, depth, seed, _kind, rock) {
    fillRock(ctx, islandShape(cx, baseY, width, depth, seed, 'mound'), rock, seed, 'bands');
  },
  surfaceProfile: 'mound',
  drawFlora(ctx, cx, baseY, spread, count, seed, colors, minHeight, maxHeight, surfaceYAt) {
    scatter(
      ctx,
      cx,
      baseY,
      spread,
      count,
      seed,
      (x, y, height) => drawRoundTree(ctx, x, y, height, colors),
      minHeight,
      maxHeight,
      surfaceYAt,
    );
  },
  drawFoot(ctx, cx, baseY, size, depth) {
    drawMist(ctx, cx, baseY + depth, size * 0.8, depth * 0.3, '#1c2a26', 0.35);
    drawMist(ctx, cx - size * 0.2, baseY + depth * 0.92, size * 0.5, depth * 0.18, MIST, 0.3);
  },
};

function drawFar(ctx: CanvasRenderingContext2D, width: number, height: number, seed: number): void {
  // 田块：深浅相间的方格
  for (let i = 0; i < 70; i++) {
    const x = hash01(i * 3 + 1, seed) * width;
    const y = hash01(i * 3 + 2, seed) * height;
    const w = 90 + hash01(i * 3 + 3, seed) * 150;
    const h = 36 + hash01(i * 5 + 4, seed) * 60;
    ctx.fillStyle = fade(i % 2 === 0 ? '#a8c08a' : '#5c8566', 0.16);
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = fade('#3f5f4c', 0.18);
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
  }

  // 河湾
  ctx.strokeStyle = fade('#9cc3d6', 0.5);
  ctx.lineWidth = 14;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let x = -20; x <= width + 20; x += 24) {
    const y =
      height * 0.62 + Math.sin(x * 0.0021) * height * 0.12 + noise1d(x * 0.004, seed) * 60;
    if (x === -20) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // 远山
  const colors: RockColors = {
    body: mix(ROCK.body, HAZE, 0.6),
    dark: mix(ROCK.dark, HAZE, 0.6),
    rim: '#e9e2c8',
    top: mix(ROCK.top, HAZE, 0.6),
  };
  drawRange(ctx, width, height * 0.1, height * 0.08, 0.0022, seed + 11, colors, 0.55);
  drawRange(ctx, width, height * 0.2, height * 0.06, 0.003, seed + 23, colors, 0.45);
}

export const renjian: MapStyle = {
  id: 'renjian',
  name: '人间',
  sky: LAND,
  nightSky: NIGHT,
  mist: MIST,
  stars: false,
  moon: false,
  cloudCount: 10,
  driftCount: 6,
  drawFar,
  drawLandform: (ctx, spec) => composeLandform(ctx, spec, theme),
};
