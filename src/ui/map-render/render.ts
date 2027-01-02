import type { MapGraph, NodeDef, NodeProgress } from '../../core/map';
import { PALETTE, fade } from '../palette';
import type { Ambience } from './ambience';
import type { LayoutResult, Point } from './layout';
import type { MapStyle } from './style';
import { drawTerrain } from './terrain';
import { drawNameplate, nameplateAnchor, NAMEPLATE_STEM_LENGTH } from './nameplate';

const TAU = Math.PI * 2;

export const NODE_RADIUS = 9;

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export interface MapScene {
  map: MapGraph;
  layout: LayoutResult;
  progress: Record<string, NodeProgress>;
  location: string;
  selected: string | null;
  /** 当前任务指引的目标地点；地图上用脉动金环标出 */
  guide?: string | null;
  terrainSeed: number;
  ambience: Ambience;
  style: MapStyle;
  /** 主地图场景底层图路径（仅主图传入；秘境或非映射仙途为 null/缺省） */
  sceneBackdrop?: string | null | undefined;
}

export function project(point: Point, camera: Camera, viewWidth: number, viewHeight: number): Point {
  return {
    x: (point.x - camera.x) * camera.zoom + viewWidth / 2,
    y: (point.y - camera.y) * camera.zoom + viewHeight / 2,
  };
}

function edgesOf(map: MapGraph): [string, string][] {
  const edges: [string, string][] = [];
  const seen = new Set<string>();
  for (const [a, list] of Object.entries(map.adjacency)) {
    for (const b of list) {
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push([a, b]);
    }
  }
  return edges;
}

function isVisible(progress: NodeProgress | undefined): boolean {
  return progress !== undefined && progress.explore !== 'unknown';
}

function drawSpark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - size, y);
  ctx.lineTo(x + size, y);
  ctx.moveTo(x, y - size);
  ctx.lineTo(x, y + size);
  ctx.stroke();
}

function drawSelection(ctx: CanvasRenderingContext2D, at: Point, color: string): void {
  const ring = NODE_RADIUS + 9;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(at.x, at.y, ring, 0, TAU);
  ctx.stroke();

  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    ctx.beginPath();
    ctx.moveTo(at.x + Math.cos(angle) * ring, at.y + Math.sin(angle) * ring);
    ctx.lineTo(at.x + Math.cos(angle) * (ring + 5), at.y + Math.sin(angle) * (ring + 5));
    ctx.stroke();
  }
}

/**
 * 地点标记只占很小一块：地貌本身已经说明了这是什么地方，
 * 标记压在上面仍要让建筑看得见。
 */
function drawMarker(ctx: CanvasRenderingContext2D, at: Point, progress: NodeProgress): void {
  const explored = progress.explore !== 'known';
  const color = explored ? PALETTE.goldLight : PALETTE.silver;

  if (explored) {
    ctx.fillStyle = fade('#10221f', 0.78);
    ctx.beginPath();
    ctx.arc(at.x, at.y, 4.6, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = fade(PALETTE.gold, 0.7);
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(at.x, at.y - 2.5);
    ctx.lineTo(at.x + 2.3, at.y);
    ctx.lineTo(at.x, at.y + 2.5);
    ctx.lineTo(at.x - 2.3, at.y);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(at.x, at.y, NODE_RADIUS - 2, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (progress.explore !== 'deep') return;

  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(at.x, at.y, NODE_RADIUS + 2, 0, TAU);
  ctx.stroke();
  drawSpark(ctx, at.x, at.y, NODE_RADIUS + 7, color);
}

/** 玩家所在地的标记：鎏金圆心加一圈法阵 */
function drawHereMarker(ctx: CanvasRenderingContext2D, at: Point): void {
  const glow = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, NODE_RADIUS * 2.6);
  glow.addColorStop(0, fade(PALETTE.goldLight, 0.7));
  glow.addColorStop(1, fade(PALETTE.goldLight, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(at.x, at.y, NODE_RADIUS * 2.6, 0, TAU);
  ctx.fill();

  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath();
  ctx.arc(at.x, at.y, 4.6, 0, TAU);
  ctx.fill();

  const ring = NODE_RADIUS + 10;
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(at.x, at.y, ring, 0, TAU);
  ctx.stroke();

  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(at.x + Math.cos(angle) * ring, at.y + Math.sin(angle) * ring);
    ctx.lineTo(at.x + Math.cos(angle) * (ring + 5), at.y + Math.sin(angle) * (ring + 5));
    ctx.stroke();
  }
}

/** 任务指引标记：脉动金环加顶上菱形，和所在地标记区分开 */
function drawGuideMarker(ctx: CanvasRenderingContext2D, at: Point, time: number): void {
  const pulse = 1 + 0.1 * Math.sin(time * 3);
  const ring = (NODE_RADIUS + 14) * pulse;

  ctx.strokeStyle = PALETTE.goldLight;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(at.x, at.y, ring, 0, TAU);
  ctx.stroke();

  const tipY = at.y - ring - 9;
  ctx.fillStyle = PALETTE.goldLight;
  ctx.beginPath();
  ctx.moveTo(at.x, tipY - 5);
  ctx.lineTo(at.x + 4.5, tipY);
  ctx.lineTo(at.x, tipY + 5);
  ctx.lineTo(at.x - 4.5, tipY);
  ctx.closePath();
  ctx.fill();
}

function drawNode(
  ctx: CanvasRenderingContext2D,
  node: NodeDef,
  progress: NodeProgress,
  at: Point,
  isHere: boolean,
  isSelected: boolean,
  isGuide: boolean,
  time: number,
): void {
  if (isSelected) drawSelection(ctx, at, PALETTE.goldLight);
  drawMarker(ctx, at, progress);
  if (isHere) drawHereMarker(ctx, at);
  if (isGuide) drawGuideMarker(ctx, at, time);

}

/**
 * 地貌在世界坐标下绘制，路线、标记与文字在屏幕坐标下绘制：
 * 这样缩放时地点标记与文字保持恒定大小，不会随缩放变得难以辨认。
 */
export function drawMap(
  ctx: CanvasRenderingContext2D,
  scene: MapScene,
  camera: Camera,
  viewWidth: number,
  viewHeight: number,
): void {
  drawTerrain(ctx, {
    style: scene.style,
    map: scene.map,
    layout: scene.layout,
    progress: scene.progress,
    seed: scene.terrainSeed,
    ambience: scene.ambience,
    camera,
    viewWidth,
    viewHeight,
    sceneBackdrop: scene.sceneBackdrop ?? null,
  });

  ctx.lineCap = 'round';
  for (const [a, b] of edgesOf(scene.map)) {
    if (!isVisible(scene.progress[a]) || !isVisible(scene.progress[b])) continue;
    const worldA = scene.layout.positions[a];
    const worldB = scene.layout.positions[b];
    if (!worldA || !worldB) continue;

    const from = project(worldA, camera, viewWidth, viewHeight);
    const to = project(worldB, camera, viewWidth, viewHeight);
    const travelled = scene.progress[a]?.explore !== 'known' && scene.progress[b]?.explore !== 'known';

    ctx.strokeStyle = travelled ? fade(PALETTE.goldLight, 0.5) : fade(PALETTE.silver, 0.45);
    ctx.lineWidth = travelled ? 2 : 1.4;
    ctx.setLineDash(travelled ? [1, 7] : [5, 7]);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';

  const visibleNodes = Object.values(scene.map.nodes).filter((node) => isVisible(scene.progress[node.id]) && Boolean(scene.layout.positions[node.id]));
  for (const node of visibleNodes) {
    const progress = scene.progress[node.id]!;
    const world = scene.layout.positions[node.id]!;
    drawNode(
      ctx,
      node,
      progress,
      project(world, camera, viewWidth, viewHeight),
      node.id === scene.location,
      node.id === scene.selected,
      node.id === scene.guide,
      scene.ambience.time,
    );
  }

  // 建筑名称牌统一在标记层之上绘制，位于建筑台地前唇（world.y + 22）正下方，不遮挡屋顶与立面
  // 锚点公式与 hitTestNode 共享 nameplateAnchor：主图与秘境子图均随地图拖动逐像素同步
  for (const node of visibleNodes) {
    const progress = scene.progress[node.id]!;
    const world = scene.layout.positions[node.id]!;
    const anchor = nameplateAnchor(world, camera, viewWidth, viewHeight);
    drawNameplate(
      ctx,
      node.name,
      anchor.centerX,
      anchor.topY,
      {
        isHere: node.id === scene.location,
        isSelected: node.id === scene.selected,
        explored: progress.explore !== 'known',
      },
      NAMEPLATE_STEM_LENGTH,
    );
  }
}
