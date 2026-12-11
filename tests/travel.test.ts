import { describe, expect, it } from 'vitest';
import { buildMap, type NodeDef } from '../src/core/map';
import { createInitialState, type GameState } from '../src/core/state';
import { travel } from '../src/core/travel';

const defs: NodeDef[] = [
  { id: 'a', name: '甲', tags: [], links: ['b', 'c'], danger: 0, actions: [], eventPools: [], facilities: [] },
  { id: 'b', name: '乙', tags: [], links: ['d'], danger: 0, actions: [], eventPools: [], facilities: [] },
  { id: 'c', name: '丙', tags: [], links: [], danger: 0, actions: [], eventPools: [], facilities: [] },
  { id: 'd', name: '丁', tags: [], links: [], danger: 0, actions: [], eventPools: [], facilities: [] },
  { id: 'e', name: '戊', tags: [], links: [], danger: 0, actions: [], eventPools: [], facilities: [] },
];

const map = buildMap(defs);

function stateAt(node: string, known: readonly string[] = []): GameState {
  return createInitialState({
    seed: 1,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: node,
    knownNodes: known,
    now: 0,
  });
}

describe('旅行与迷雾', () => {
  it('前往已知地点成功并返回路线', () => {
    const result = travel(stateAt('a', ['b']), map, 'b');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.path).toEqual(['a', 'b']);
    expect(result.state.location).toBe('b');
    expect(result.state.nodes.b).toEqual({ explore: 'explored', visits: 1 });
  });

  it('抵达后相邻的未知地点变为已知', () => {
    const result = travel(stateAt('a', ['b']), map, 'b');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.nodes.d).toEqual({ explore: 'known', visits: 0 });
  });

  it('未知地点不可前往', () => {
    expect(travel(stateAt('a'), map, 'c')).toEqual({ ok: false, reason: 'not-known' });
  });

  it('不存在的地点返回 unknown-node', () => {
    expect(travel(stateAt('a'), map, 'z')).toEqual({ ok: false, reason: 'unknown-node' });
  });

  it('已在当前地点时返回 same-node', () => {
    expect(travel(stateAt('a'), map, 'a')).toEqual({ ok: false, reason: 'same-node' });
  });

  it('已知但不可达时返回 not-reachable', () => {
    expect(travel(stateAt('a', ['e']), map, 'e')).toEqual({ ok: false, reason: 'not-reachable' });
  });

  it('不修改传入的状态', () => {
    const state = stateAt('a', ['b']);
    const before = JSON.stringify(state);
    travel(state, map, 'b');
    expect(JSON.stringify(state)).toBe(before);
  });

  it('往返旅行累计访问次数', () => {
    const first = travel(stateAt('a', ['b']), map, 'b');
    if (!first.ok) throw new Error('首次旅行应成功');
    const second = travel(first.state, map, 'a');
    if (!second.ok) throw new Error('返程应成功');
    const third = travel(second.state, map, 'b');
    if (!third.ok) throw new Error('再次前往应成功');
    expect(third.state.nodes.b?.visits).toBe(2);
  });

  it('深度探索状态不会被降级', () => {
    const state = stateAt('a', ['b']);
    state.nodes.b = { explore: 'deep', visits: 3 };
    const result = travel(state, map, 'b');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.nodes.b).toEqual({ explore: 'deep', visits: 4 });
  });
});
