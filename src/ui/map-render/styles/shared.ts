import type { LandformKind } from '../../../core/map';
import { mix } from '../../palette';
import type { Point } from '../layout';
import {
  groundSurfaceY,
  type Profile,
  drawCaveMouth,
  drawGate,
  drawHall,
  drawHouses,
  drawPagoda,
  drawPavilion,
  drawRuin,
  drawTerraces,
  drawWaterfall,
  type BuildColors,
  type RockColors,
  type TreeColors,
} from '../landforms';
import { landformOf, type LandformSpec, type Light } from '../style';

/**
 * 地貌组合的共享层：十一种地貌该摆什么建筑、种什么树，各样式一致；
 * 样式只提供山体画法、配色、植被与收尾。这样换样式不改内容，新增样式也不必重写组合。
 */

export interface BuildContext {
  at: Point;
  baseY: number;
  groundY: number;
  surfaceYAt: (x: number) => number;
  size: number;
  k: number;
  seed: number;
  build: BuildColors;
  glow: string;
  tree: TreeColors;
  rock: RockColors;
}

export interface Theme {
  rock: RockColors;
  build: BuildColors;
  tree: TreeColors;
  glow: string;
  mist: string;
  /** 传闻地点褪色所趋向的雾色 */
  fog: string;
  /** 遗迹与洞府的幽光 */
  eerie: string;
  /** 后景山体 */
  drawBack(
    ctx: CanvasRenderingContext2D,
    at: Point,
    baseY: number,
    size: number,
    seed: number,
    kind: LandformKind,
    rock: RockColors,
  ): void;
  /** 地貌主体 */
  drawGround(
    ctx: CanvasRenderingContext2D,
    cx: number,
    baseY: number,
    width: number,
    depth: number,
    seed: number,
    kind: LandformKind,
    rock: RockColors,
  ): void;
  /** 植被 */
  drawFlora(
    ctx: CanvasRenderingContext2D,
    cx: number,
    baseY: number,
    spread: number,
    count: number,
    seed: number,
    colors: TreeColors,
    minHeight: number,
    maxHeight: number,
    surfaceYAt?: (x: number) => number,
  ): void;
  /** 地貌底部的收尾：云雾、地面阴影或水波 */
  drawFoot(ctx: CanvasRenderingContext2D, cx: number, baseY: number, size: number, depth: number): void;
  /** 地表剖面类型（用于精确计算顶面可站立高度，默认 cone） */
  surfaceProfile?: Profile;
  /** 飞瀑的颜色；不设则不画瀑布 */
  waterfall?: string;
  /** 建筑变体；返回 null 时用通用组合 */
  buildings?(ctx: CanvasRenderingContext2D, kind: LandformKind, context: BuildContext): Light[] | null;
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

/**
 * 传闻中的地点：整体褪成雾中剪影。
 * 仅混合颜色字符串（#hex / rgb），非颜色字段（如 styleTag 材质标签）原样保留，
 * 避免 adobe/crystal/coastal 被混成 rgb 字符串后丢失夯土/晶顶/青瓦特征。
 */
export function fogged<T extends object>(colors: T, fog: string): T {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(colors)) {
    result[key] = typeof value === 'string' && (value.startsWith('#') || value.startsWith('rgb'))
      ? mix(value, fog, 0.5)
      : value;
  }
  return result as T;
}

function defaultBuildings(
  ctx: CanvasRenderingContext2D,
  kind: LandformKind,
  theme: Theme,
  context: BuildContext,
): Light[] {
  const { at, baseY, size, k, seed, build, glow, tree, rock } = context;
  const lights: Light[] = [];
  const groundY = context.groundY;
  const surfaceYAt = context.surfaceYAt;
  const flora = (
    cx: number,
    spread: number,
    count: number,
    salt: number,
    min = 20,
    max = 40,
  ): void => {
    theme.drawFlora(ctx, cx, groundY, spread, count, seed + salt, tree, min, max, surfaceYAt);
  };

  switch (kind) {
    case 'gate':
      flora(at.x - size * 0.36, size * 0.16, 3, 11, 22, 40);
      flora(at.x + size * 0.36, size * 0.16, 3, 12, 22, 40);
      lights.push(...drawGate(ctx, at.x, groundY, 96 * k, 62 * k, build, glow));
      break;
    case 'hall':
      flora(at.x - size * 0.34, size * 0.14, 2, 11, 22, 36);
      flora(at.x + size * 0.34, size * 0.14, 2, 12, 22, 36);
      lights.push(...drawHall(ctx, at.x, groundY, 86 * k, 32 * k, build, glow));
      break;
    case 'pagoda':
      lights.push(...drawPagoda(ctx, at.x, groundY, 56 * k, 4, build, glow));
      break;
    case 'market':
      lights.push(...drawPagoda(ctx, at.x, groundY - 10 * k, 40 * k, 2, build, glow));
      lights.push(...drawHouses(ctx, at.x, groundY, size * 0.62, 5, seed + 21, build, glow, surfaceYAt));
      break;
    case 'village':
      flora(at.x - size * 0.34, size * 0.14, 2, 11, 18, 30);
      flora(at.x + size * 0.34, size * 0.14, 2, 12, 18, 30);
      lights.push(...drawHouses(ctx, at.x, groundY, size * 0.42, 3, seed + 31, build, glow, surfaceYAt));
      drawTerraces(ctx, at.x, groundY - 3, size * 0.46, 2, mix(rock.top, glow, 0.25), rock.dark);
      break;
    case 'field':
      lights.push(...drawHouses(ctx, at.x - size * 0.3, groundY, 0, 1, seed + 41, build, glow, surfaceYAt));
      drawTerraces(ctx, at.x + size * 0.1, groundY - 3, size * 0.5, 3, mix(rock.top, glow, 0.35), rock.dark);
      if (theme.waterfall) drawWaterfall(ctx, at.x + size * 0.44, baseY + 4, size * 0.42, 7 * k, theme.waterfall);
      break;
    case 'road':
      flora(at.x - size * 0.24, size * 0.12, 2, 11, 18, 28);
      lights.push(...drawPavilion(ctx, at.x, groundY, 36 * k, 28 * k, build, glow));
      break;
    case 'wild':
      flora(at.x, size * 0.74, 9, 51, 26, 52);
      break;
    case 'cave':
      flora(at.x - size * 0.32, size * 0.12, 2, 11, 20, 32);
      if (theme.waterfall) drawWaterfall(ctx, at.x + size * 0.28, baseY - size * 0.16, size * 0.78, 8 * k, theme.waterfall);
      lights.push(...drawCaveMouth(ctx, at.x, groundY, 60 * k, 48 * k, rock.dark, rock.rim, theme.eerie));
      break;
    case 'peak':
      flora(at.x - size * 0.3, size * 0.14, 2, 11, 18, 30);
      flora(at.x + size * 0.3, size * 0.14, 2, 12, 18, 30);
      lights.push(...drawPavilion(ctx, at.x, groundY, 42 * k, 30 * k, build, glow));
      break;
    case 'ruin':
      lights.push(...drawRuin(ctx, at.x, groundY, size * 0.5, seed + 61, build, theme.eerie));
      break;
  }

  return lights;
}

export function composeLandform(
  ctx: CanvasRenderingContext2D,
  spec: LandformSpec,
  theme: Theme,
): Light[] {
  const { at, size, seed, explored } = spec;
  const kind = landformOf(spec.node);
  const k = size / 300;
  const rock = explored ? theme.rock : fogged(theme.rock, theme.fog);
  const build = explored ? theme.build : fogged(theme.build, theme.fog);
  const tree = explored ? theme.tree : fogged(theme.tree, theme.fog);
  const baseY = at.y + 6;
  const groundW = size * WIDTH[kind];
  const depth = size * DEPTH[kind];
  const surfaceProfile: Profile = theme.surfaceProfile ?? 'cone';
  const surfaceYAt = (x: number): number => groundSurfaceY(x - at.x, groundW, baseY, surfaceProfile);
  const groundY = surfaceYAt(at.x);

  theme.drawBack(ctx, at, baseY, size, seed, kind, rock);
  theme.drawGround(ctx, at.x, baseY, groundW, depth, seed, kind, rock);

  const context: BuildContext = { at, baseY: groundY, groundY, surfaceYAt, size, k, seed, build, glow: theme.glow, tree, rock };
  const lights = theme.buildings?.(ctx, kind, context) ?? defaultBuildings(ctx, kind, theme, context);

  // 有人烟的地点在夜里透出一圈暖光（位于建筑立面中部）
  if (explored && kind !== 'wild' && kind !== 'ruin') {
    lights.push({ x: at.x, y: groundY - 24 * k, radius: size * 0.28, color: theme.glow, strength: 0.24 });
  }

  theme.drawFoot(ctx, at.x, baseY, size, depth);
  return explored ? lights : [];
}
