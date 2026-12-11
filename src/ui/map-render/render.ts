import type { MapGraph, NodeDef, NodeProgress } from '../../core/map';
import { PALETTE } from '../palette';
import type { LayoutResult, Point } from './layout';
import { drawTerrain } from './terrain';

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

function drawSpark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.strokeStyle = PALETTE.goldLight;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - size, y);
  ctx.lineTo(x + size, y);
  ctx.moveTo(x, y - size);
  ctx.lineTo(x, y + size);
  ctx.stroke();
}

function drawSelection(ctx: CanvasRenderingContext2D, at: Point): void {
  const ring = NODE_RADIUS + 7;
  ctx.strokeStyle = PALETTE.goldLight;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(at.x, at.y, ring, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    ctx.beginPath();
    ctx.moveTo(at.x + Math.cos(angle) * ring, at.y + Math.sin(angle) * ring);
    ctx.lineTo(at.x + Math.cos(angle) * (ring + 5), at.y + Math.sin(angle) * (ring + 5));
    ctx.stroke();
  }
}

function drawKnownNode(ctx: CanvasRenderingContext2D, at: Point): void {
  ctx.fillStyle = 'rgba(14, 20, 32, 0.85)';
  ctx.beginPath();
  ctx.arc(at.x, at.y, NODE_RADIUS, 0, Math.PI * 2);
  ctx.fill();

  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = PALETTE.silver;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(at.x, at.y, NODE_RADIUS, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawExploredNode(ctx: CanvasRenderingContext2D, at: Point, deep: boolean): void {
  const glow = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, NODE_RADIUS * 2.4);
  glow.addColorStop(0, 'rgba(232, 199, 102, 0.5)');
  glow.addColorStop(1, 'rgba(232, 199, 102, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(at.x, at.y, NODE_RADIUS * 2.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = PALETTE.nightDeep;
  ctx.beginPath();
  ctx.arc(at.x, at.y, NODE_RADIUS, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(at.x, at.y, NODE_RADIUS, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = PALETTE.goldLight;
  ctx.beginPath();
  ctx.arc(at.x, at.y, NODE_RADIUS * 0.34, 0, Math.PI * 2);
  ctx.fill();

  if (!deep) return;

  ctx.strokeStyle = PALETTE.goldLight;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(at.x, at.y, NODE_RADIUS + 4, 0, Math.PI * 2);
  ctx.stroke();
  drawSpark(ctx, at.x, at.y, NODE_RADIUS + 9);
}

/** 朱砂法阵：玩家所在地的标记，例外着色 */
function drawHereMarker(ctx: CanvasRenderingContext2D, at: Point): void {
  const glow = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, NODE_RADIUS * 2.6);
  glow.addColorStop(0, 'rgba(224, 86, 63, 0.55)');
  glow.addColorStop(1, 'rgba(224, 86, 63, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(at.x, at.y, NODE_RADIUS * 2.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = PALETTE.cinnabar;
  ctx.beginPath();
  ctx.arc(at.x, at.y, NODE_RADIUS * 0.62, 0, Math.PI * 2);
  ctx.fill();

  const ring = NODE_RADIUS + 10;
  ctx.strokeStyle = 'rgba(224, 86, 63, 0.9)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(at.x, at.y, ring, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(at.x + Math.cos(angle) * ring, at.y + Math.sin(angle) * ring);
    ctx.lineTo(at.x + Math.cos(angle) * (ring + 5), at.y + Math.sin(angle) * (ring + 5));
    ctx.stroke();
  }
}

function drawNode(
  ctx: CanvasRenderingContext2D,
  node: NodeDef,
  progress: NodeProgress,
  at: Point,
  isHere: boolean,
  isSelected: boolean,
): void {
  if (isSelected) drawSelection(ctx, at);

  if (progress.explore === 'known') drawKnownNode(ctx, at);
  else drawExploredNode(ctx, at, progress.explore === 'deep');

  if (isHere) drawHereMarker(ctx, at);

  ctx.font = LABEL_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(10, 18, 48, 0.9)';
  ctx.strokeText(node.name, at.x, at.y + NODE_RADIUS + 8);
  ctx.fillStyle = progress.explore === 'known' ? PALETTE.silver : PALETTE.goldLight;
  ctx.fillText(node.name, at.x, at.y + NODE_RADIUS + 8);
}

function drawVignette(ctx: CanvasRenderingContext2D, viewWidth: number, viewHeight: number): void {
  const center = Math.min(viewWidth, viewHeight) * 0.35;
  const edge = Math.max(viewWidth, viewHeight) * 0.75;
  const vignette = ctx.createRadialGradient(
    viewWidth / 2,
    viewHeight / 2,
    center,
    viewWidth / 2,
    viewHeight / 2,
    edge,
  );
  vignette.addColorStop(0, 'rgba(4, 6, 14, 0)');
  vignette.addColorStop(1, 'rgba(4, 6, 14, 0.6)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, viewWidth, viewHeight);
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
  ctx.fillStyle = PALETTE.nightDeep;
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

    ctx.strokeStyle = solid ? 'rgba(201, 162, 39, 0.78)' : 'rgba(143, 166, 217, 0.55)';
    ctx.lineWidth = solid ? 1.6 : 1.2;
    ctx.setLineDash(solid ? [] : [5, 5]);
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

  drawVignette(ctx, viewWidth, viewHeight);
}
