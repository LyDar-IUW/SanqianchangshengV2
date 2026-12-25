import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { activeWorld } from '../src/core/region';
import { performAction, travelEventPools, travelTo } from '../src/core/sim';
import { createInitialState, type GameState } from '../src/core/state';
import type { World } from '../src/core/world';

/** 真机第二轮复测 HF-7：秘境里不应触发界域层 travel 事件（如渡口拖船、远航、官道劫掠） */
const PATH_IDS = ['sect', 'shijia', 'yinshi', 'sanxiu', 'xiandao', 'xingmo'] as const;

function insideSubmap(world: World, submapId: string, seed: number): GameState {
  const submap = world.submaps.find((item) => item.id === submapId)!;
  const nodeIds = Object.keys(submap.graph.nodes);
  const base = createInitialState({
    seed,
    pathId: world.pathId,
    daotuId: 'lianqi',
    startNode: submap.startNode,
    knownNodes: [],
    now: 0,
  });
  const nodes: GameState['nodes'] = {};
  for (const id of nodeIds) nodes[id] = { explore: 'explored', visits: 1 };
  return {
    ...base,
    submapId: submap.id,
    submapReturn: world.startNode,
    location: submap.startNode,
    nodes,
  };
}

describe('秘境事件池隔离（HF-7）', () => {
  it('travelEventPools：主图保留界域层 travel 池，秘境只留节点自身事件池', () => {
    expect(travelEventPools({ eventPools: ['cm_eye'] }, true)).toEqual(['cm_eye']);
    expect(travelEventPools({ eventPools: ['cm_eye'] }, false)).toEqual(['cm_eye', 'travel']);
    expect(travelEventPools(undefined, true)).toEqual([]);
    expect(travelEventPools(undefined, false)).toEqual(['travel']);
  });

  it.each(PATH_IDS)('%s 秘境节点间旅行只从秘境节点事件池抽取，不会出现 travel 事件', (pathId) => {
    const world = loadWorld(pathId);
    expect(world.submaps.length).toBeGreaterThan(0);
    const submap = world.submaps[0]!;
    const start = submap.graph.nodes[submap.startNode]!;
    const neighborId = start.links.find((id) => Boolean(submap.graph.nodes[id]));
    expect(neighborId, `${pathId} 秘境起点应有相邻节点`).toBeTruthy();
    const neighbor = submap.graph.nodes[neighborId!]!;

    let seenPending = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const state = insideSubmap(world, submap.id, seed);
      /** 提高触发概率：只要抽到事件，就必须来自秘境节点自己的事件池 */
      const aggressive: World = {
        ...activeWorld(world, state),
        eventChancePerDay: 1,
        eventMinGapDays: 0,
      };
      const result = travelTo(state, aggressive, neighbor.id);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      if (!result.pending) continue;
      seenPending += 1;
      expect(result.pending.def.pools).not.toContain('travel');
      expect(result.pending.def.pools.some((pool) => neighbor.eventPools.includes(pool))).toBe(true);
    }
    expect(seenPending).toBeGreaterThan(0);
  });

  it('沧溟秘境探索行动不会抽到渡口拖船 / 远航 / 海盗等界域层 travel 事件', () => {
    const world = loadWorld('xiandao');
    const submap = world.submaps.find((item) => item.id === 'cm_guixu')!;
    const node = submap.graph.nodes[submap.startNode]!;
    const allowedPools = [...node.eventPools, 'explore'];

    let seenPending = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const inside = insideSubmap(world, submap.id, seed);
      const state: GameState = { ...inside, attrs: { ...inside.attrs, qili: 100 } };
      const aggressive: World = {
        ...activeWorld(world, state),
        eventChancePerDay: 1,
        eventMinGapDays: 0,
      };
      const result = performAction(state, aggressive, 'explore');
      if (!result.ok || !result.pending) continue;
      seenPending += 1;
      expect(['ev_cm_tide', 'ev_cm_voyage', 'cf_cm_pirate']).not.toContain(result.pending.def.id);
      expect(result.pending.def.pools).not.toContain('travel');
      expect(result.pending.def.pools.some((pool) => allowedPools.includes(pool))).toBe(true);
    }
    expect(seenPending).toBeGreaterThan(0);
  });

  it('主图旅行仍会触发界域层 travel 事件（修复未误伤渡口 / 远航等主图事件）', () => {
    const world = loadWorld('xiandao');
    const start = world.map.nodes[world.startNode]!;
    const neighborId = start.links.find((id) => Boolean(world.map.nodes[id]))!;
    const neighbor = world.map.nodes[neighborId]!;

    let sawTravelEvent = false;
    for (let seed = 1; seed <= 120 && !sawTravelEvent; seed++) {
      const base = createInitialState({
        seed,
        pathId: world.pathId,
        daotuId: 'lianqi',
        startNode: world.startNode,
        knownNodes: [],
        now: 0,
      });
      const state: GameState = {
        ...base,
        nodes: { ...base.nodes, [neighbor.id]: { explore: 'known', visits: 0 } },
      };
      const aggressive: World = { ...world, eventChancePerDay: 1, eventMinGapDays: 0 };
      const result = travelTo(state, aggressive, neighbor.id);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      if (result.pending?.def.pools.includes('travel')) sawTravelEvent = true;
    }
    expect(sawTravelEvent).toBe(true);
  });
});
