import type { MapGraph, NodeDef, NodeProgress } from '../../core/map';
import type { LayoutResult, Point } from './layout';
import { drawTerrain } from './terrain';

const PAPER = '#f4efe6';
const INK = '#1c1a17';
const INK_SOFT = '#5a544c';
const SEAL = '#a63a2b';
const LABEL_FONT = '14px "Noto Serif SC", "Songti SC", SimSun, serif';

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
  terrainSeed: number;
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

function drawNode(
  ctx: CanvasRenderingContext2D,
  node: NodeDef,
  progress: NodeProgress,
  at: Point,
  isHere: boolean,
  isSelected: boolean,
): void {
  if (isSelected) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(at.x, at.y, NODE_RADIUS + 6, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (progress.explore === 'known') {
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = INK_SOFT;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(at.x, at.y, NODE_RADIUS, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(at.x, at.y, NODE_RADIUS, 0, Math.PI * 2);
    ctx.fill();

    if (progress.explore === 'deep') {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(at.x, at.y, NODE_RADIUS + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  if (isHere) {
    ctx.fillStyle = SEAL;
    ctx.fillRect(at.x - 4, at.y - 4, 8, 8);
  }

  ctx.fillStyle = progress.explore === 'known' ? INK_SOFT : INK;
  ctx.font = LABEL_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(node.name, at.x, at.y + NODE_RADIUS + 6);
}

/**
 * 地形在世界坐标下绘制，节点与路线在屏幕坐标下绘制：
 * 这样缩放时地点图标与文字保持恒定大小，不会随缩放变得难以辨认。
 */
export function drawMap(
  ctx: CanvasRenderingContext2D,
  scene: MapScene,
  camera: Camera,
  viewWidth: number,
  viewHeight: number,
): void {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, viewWidth, viewHeight);

  ctx.save();
  ctx.translate(viewWidth / 2, viewHeight / 2);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);
  drawTerrain(ctx, { seed: scene.terrainSeed, width: scene.layout.width, height: scene.layout.height });
  ctx.restore();

  for (const [a, b] of edgesOf(scene.map)) {
    if (!isVisible(scene.progress[a]) || !isVisible(scene.progress[b])) continue;
    const worldA = scene.layout.positions[a];
    const worldB = scene.layout.positions[b];
    if (!worldA || !worldB) continue;

    const from = project(worldA, camera, viewWidth, viewHeight);
    const to = project(worldB, camera, viewWidth, viewHeight);
    const solid = scene.progress[a]?.explore !== 'known' && scene.progress[b]?.explore !== 'known';

    ctx.strokeStyle = solid ? 'rgba(28, 26, 23, 0.55)' : 'rgba(90, 84, 76, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash(solid ? [] : [6, 5]);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  for (const node of Object.values(scene.map.nodes)) {
    const progress = scene.progress[node.id];
    if (!isVisible(progress)) continue;
    const world = scene.layout.positions[node.id];
    if (!world || !progress) continue;

    drawNode(
      ctx,
      node,
      progress,
      project(world, camera, viewWidth, viewHeight),
      node.id === scene.location,
      node.id === scene.selected,
    );
  }
}
