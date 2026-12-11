import { describe, expect, it } from 'vitest';
import { buildMap, neighbors, shortestPath, type NodeDef } from '../src/core/map';

const defs: NodeDef[] = [
  { id: 'a', name: '甲', tags: [], links: ['b'], danger: 0, actions: [], eventPools: [], facilities: [] },
  { id: 'b', name: '乙', tags: [], links: ['c'], danger: 1, actions: [], eventPools: [], facilities: [] },
  { id: 'c', name: '丙', tags: [], links: [], danger: 2, actions: [], eventPools: [], facilities: [] },
  { id: 'd', name: '丁', tags: [], links: [], danger: 0, actions: [], eventPools: [], facilities: [] },
];

const map = buildMap(defs);

describe('玩法关系图', () => {
  it('路线双向展开', () => {
    expect(neighbors(map, 'a')).toEqual(['b']);
    expect(neighbors(map, 'b')).toEqual(['a', 'c']);
  });

  it('最短路线按跳数计算', () => {
    expect(shortestPath(map, 'a', 'c')).toEqual(['a', 'b', 'c']);
    expect(shortestPath(map, 'c', 'a')).toEqual(['c', 'b', 'a']);
  });

  it('起点与终点相同时返回单点路线', () => {
    expect(shortestPath(map, 'a', 'a')).toEqual(['a']);
  });

  it('不可达时返回 null', () => {
    expect(shortestPath(map, 'a', 'd')).toBeNull();
  });

  it('未知地点抛错', () => {
    expect(() => neighbors(map, 'z')).toThrow();
    expect(() => shortestPath(map, 'a', 'z')).toThrow();
  });

  it('指向不存在的地点时抛错', () => {
    const broken: NodeDef[] = [
      { id: 'x', name: 'X', tags: [], links: ['missing'], danger: 0, actions: [], eventPools: [], facilities: [] },
    ];
    expect(() => buildMap(broken)).toThrow();
  });

  it('地点 id 重复时抛错', () => {
    expect(() => buildMap([defs[0]!, defs[0]!])).toThrow();
  });

  it('连向自身时抛错', () => {
    const selfLink: NodeDef[] = [
      { id: 'x', name: 'X', tags: [], links: ['x'], danger: 0, actions: [], eventPools: [], facilities: [] },
    ];
    expect(() => buildMap(selfLink)).toThrow();
  });
});
