import { PALETTE, fade, mix } from '../../palette';
import {
  drawMist,
  drawPeak,
  drawRipples,
  drawRoundTree,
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
 * 沧溟：整张地图是海。底色是深浅的海水，地点是露出海面的岛，
 * 岛脚一圈水波，远处有礁石与零星的屿。
 */

const SEA = ['#3f7f9a', '#2f6d8a', '#235b77'] as const;
const NIGHT = ['#06111c', '#0a1a2a', '#0f2638'] as const;
const FOG = '#7fa3b0';
const MIST = '#dff1f5';
const GLOW = PALETTE.goldLight;
const FOAM = '#cfeaf2';

const ROCK: RockColors = { body: '#5f8a94', dark: '#1f3f52', rim: '#f0e2b8', top: '#d9cfa8' };
const BUILD: BuildColors = { wall: '#e6eef0', roof: '#1f5a6b', trim: GLOW, shadow: '#16323f', styleTag: 'coastal' };
const TREE: TreeColors = { leaf: '#2f6f66', leafLight: '#4a8f80', trunk: '#3a3028' };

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
      drawPeak(ctx, at.x, baseY + 6, size * 0.9, size * 0.52, seed + 1, rock);
      return;
    }
    if (kind === 'gate' || kind === 'peak' || kind === 'pagoda' || kind === 'ruin') {
      drawPeak(ctx, at.x - size * 0.3, baseY + 6, size * 0.34, size * 0.5, seed + 1, rock);
      drawPeak(ctx, at.x + size * 0.32, baseY + 6, size * 0.28, size * 0.36, seed + 2, rock);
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
    drawRipples(ctx, cx, baseY + depth, size * 0.62, depth * 0.26, FOAM, 3);
    drawMist(ctx, cx, baseY + depth * 0.98, size * 0.6, depth * 0.16, FOAM, 0.4);
  },
};

function drawFar(ctx: CanvasRenderingContext2D, width: number, height: number, seed: number): void {
  // 波纹：成片的短弧
  ctx.strokeStyle = fade(FOAM, 0.22);
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 220; i++) {
    const x = hash01(i * 3 + 1, seed) * width;
    const y = hash01(i * 3 + 2, seed) * height;
    const w = 26 + hash01(i * 3 + 3, seed) * 46;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + w / 2, y - 5, x + w, y);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';

  // 远处的屿
  const colors: RockColors = {
    body: mix(ROCK.body, '#5f93a8', 0.55),
    dark: mix(ROCK.dark, '#5f93a8', 0.55),
    rim: '#e9f2ee',
    top: mix(ROCK.top, '#5f93a8', 0.55),
  };
  for (let i = 0; i < 9; i++) {
    const x = width * (0.06 + 0.11 * i) + (hash01(i * 7 + 1, seed) - 0.5) * 160;
    const y = height * (i % 2 === 0 ? 0.12 : 0.88) + (hash01(i * 7 + 2, seed) - 0.5) * 120;
    const size = 150 + hash01(i * 7 + 3, seed) * 160;
    drawPeak(ctx, x, y, size, size * 0.34, seed + i * 13, colors);
  }
}

export const cangming: MapStyle = {
  id: 'cangming',
  name: '沧溟',
  sky: SEA,
  nightSky: NIGHT,
  mist: MIST,
  stars: false,
  moon: false,
  cloudCount: 14,
  driftCount: 10,
  drawFar,
  drawLandform: (ctx, spec) => composeLandform(ctx, spec, theme),
};
