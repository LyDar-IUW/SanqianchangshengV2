import { NODE_RADIUS, project, type Camera, type MapScene } from './render';
import { nameplateAnchor, nameplateHitBox, NAMEPLATE_HEIGHT } from './nameplate';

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

  // 地点圆标命中优先，保持原点击手感不变
  if (best !== null) return best;

  // 名称牌也是该地点的可点击区域：使用与 drawNameplate 完全一致的锚点与尺寸公式
  let bestPlate: string | null = null;
  let bestPlateDistance = Number.POSITIVE_INFINITY;
  for (const node of Object.values(scene.map.nodes)) {
    const progress = scene.progress[node.id];
    if (!progress || progress.explore === 'unknown') continue;

    const world = scene.layout.positions[node.id];
    if (!world) continue;

    const anchor = nameplateAnchor(world, camera, viewWidth, viewHeight);
    const box = nameplateHitBox(anchor.centerX, anchor.topY, node.name);
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) continue;

    const d = Math.hypot(anchor.centerX - x, box.top + NAMEPLATE_HEIGHT / 2 - y);
    if (d < bestPlateDistance) {
      bestPlateDistance = d;
      bestPlate = node.id;
    }
  }
  return bestPlate;
}
