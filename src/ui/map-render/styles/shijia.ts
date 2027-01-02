import { PALETTE } from '../../palette';
import type { MapStyle } from '../style';
import { drawCloudSeaFar, lingshanTheme } from './lingshan';
import { composeLandform, type Theme } from './shared';

/**
 * 灵山·世家：同一片云海仙山，换成世家的配色——墙更暖、瓦更深、灯火更密。
 * 山体与建筑组合沿用灵山，只换皮相。
 */

const GLOW = PALETTE.goldLight;
const MIST = '#e3ebf5';

const theme: Theme = {
  ...lingshanTheme,
  surfaceProfile: 'cone',
  rock: { body: '#5f7098', dark: '#1c2745', rim: GLOW, top: '#45706b' },
  build: { wall: '#e6dcc4', roof: '#3a2b3c', trim: '#d9b44a', shadow: '#1a1a2e', styleTag: 'classic' },
  tree: { leaf: '#22504f', leafLight: '#35736c', trunk: '#1b2434' },
  glow: GLOW,
  mist: MIST,
  fog: '#6f8fb2',
};

export const shijia: MapStyle = {
  id: 'shijia',
  name: '灵山·世家',
  sky: ['#17335c', '#35639a', '#9bbcd6'],
  mist: MIST,
  stars: true,
  moon: true,
  cloudCount: 30,
  driftCount: 12,
  drawFar: (ctx, width, height, seed) =>
    drawCloudSeaFar(ctx, width, height, seed, theme.rock, theme.fog, GLOW),
  drawLandform: (ctx, spec) => composeLandform(ctx, spec, theme),
};
