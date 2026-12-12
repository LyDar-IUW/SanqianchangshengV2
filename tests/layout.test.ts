import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { layoutMap } from '../src/ui/map-render/layout';

const world = loadWorld();

describe('地图布局', () => {
  it('同一张图两次布局结果一致', () => {
    const a = layoutMap(world.map, 2400, 1600);
    const b = layoutMap(world.map, 2400, 1600);
    expect(a.positions).toEqual(b.positions);
  });

  it('所有地点都落在画布内', () => {
    const { positions, width, height } = layoutMap(world.map, 2400, 1600);
    for (const [id, point] of Object.entries(positions)) {
      expect(point.x, id).toBeGreaterThan(0);
      expect(point.x, id).toBeLessThan(width);
      expect(point.y, id).toBeGreaterThan(0);
      expect(point.y, id).toBeLessThan(height);
    }
  });

  it('地点之间保持最小间距', () => {
    const { positions } = layoutMap(world.map, 2400, 1600);
    const ids = Object.keys(positions);
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = positions[ids[i] ?? ''];
        const b = positions[ids[j] ?? ''];
        if (!a || !b) continue;
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(60);
      }
    }
  });

  it('内容数据不含坐标', () => {
    /** 地图坐标由布局在渲染期计算，内容里只允许玩法字段；这里禁掉一切坐标类键名 */
    const FORBIDDEN = ['x', 'y', 'position', 'coord', 'point', 'left', 'top', 'row', 'col'];

    for (const node of Object.values(world.map.nodes)) {
      const keys = Object.keys(node);
      for (const key of FORBIDDEN) expect(keys, node.id).not.toContain(key);
      expect(keys, node.id).toContain('id');
      expect(keys, node.id).toContain('links');
    }
  });
});
