import { NODE_RADIUS, project, type Camera, type MapScene } from './render';

/** 触摸命中容差：手指比鼠标粗，判定半径要比图标本身大一圈 */
export const HIT_SLOP = 12;

export function hitTestNode(
  scene: MapScene,
  camera: Camera,
  viewWidth: number,
  viewHeight: number,
  x: number,
  y: number,
): string | null {
  let best: string | null = null;
  let bestDistance = NODE_RADIUS + HIT_SLOP;

  for (const node of Object.values(scene.map.nodes)) {
    const progress = scene.progress[node.id];
    if (!progress || progress.explore === 'unknown') continue;

    const world = scene.layout.positions[node.id];
    if (!world) continue;

    const at = project(world, camera, viewWidth, viewHeight);
    const distance = Math.hypot(at.x - x, at.y - y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = node.id;
    }
  }

  return best;
}
