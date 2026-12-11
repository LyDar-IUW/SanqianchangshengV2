import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { hitTestNode } from '../src/ui/map-render/hit';
import { ambienceAt } from '../src/ui/map-render/ambience';
import { layoutMap } from '../src/ui/map-render/layout';
import { project, type MapScene } from '../src/ui/map-render/render';
import { styleFor } from '../src/ui/map-render/styles';

const world = loadWorld();
const layout = layoutMap(world.map, 3200, 2000);
const camera = { x: 1600, y: 1000, zoom: 1 };
const VIEW_WIDTH = 1200;
const VIEW_HEIGHT = 800;

const scene: MapScene = {
  map: world.map,
  layout,
  progress: {
    node_gate: { explore: 'explored', visits: 1 },
    node_market: { explore: 'known', visits: 0 },
  },
  location: 'node_gate',
  selected: null,
  terrainSeed: 1,
  ambience: ambienceAt(0),
  style: styleFor(world.realmId),
};

function screenOf(nodeId: string): { x: number; y: number } {
  const point = layout.positions[nodeId];
  if (!point) throw new Error(`布局缺少 ${nodeId}`);
  return project(point, camera, VIEW_WIDTH, VIEW_HEIGHT);
}

describe('点选命中', () => {
  it('点在图标上命中该地点', () => {
    const at = screenOf('node_market');
    expect(hitTestNode(scene, camera, VIEW_WIDTH, VIEW_HEIGHT, at.x, at.y)).toBe('node_market');
  });

  it('在容差范围内仍可命中', () => {
    const at = screenOf('node_market');
    expect(hitTestNode(scene, camera, VIEW_WIDTH, VIEW_HEIGHT, at.x + 15, at.y)).toBe('node_market');
  });

  it('偏离过远不命中', () => {
    const at = screenOf('node_market');
    expect(hitTestNode(scene, camera, VIEW_WIDTH, VIEW_HEIGHT, at.x + 40, at.y)).toBeNull();
  });

  it('未知地点不参与命中', () => {
    const at = screenOf('node_village');
    expect(hitTestNode(scene, camera, VIEW_WIDTH, VIEW_HEIGHT, at.x, at.y)).toBeNull();
  });

  it('缩放后命中位置随之变化', () => {
    const zoomed = { ...camera, zoom: 2 };
    const at = project(layout.positions.node_market ?? { x: 0, y: 0 }, zoomed, VIEW_WIDTH, VIEW_HEIGHT);
    expect(hitTestNode(scene, zoomed, VIEW_WIDTH, VIEW_HEIGHT, at.x, at.y)).toBe('node_market');
  });
});
