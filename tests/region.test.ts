import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { stateContext } from '../src/core/event';
import { evaluate } from '../src/core/expr';
import { shortestPath } from '../src/core/map';
import { activeMap, canEnterSubmap, enterSubmap, exitSubmap, visibleNodes } from '../src/core/region';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld();

function base(): GameState {
  return createInitialState({
    seed: 20261211,
    pathId: world.pathId,
    daotuId: 'lianqi',
    startNode: world.startNode,
    knownNodes: [],
    now: 0,
  });
}

describe('区域与子图', () => {
  it('灵山划出四个区域，所有节点都有归属', () => {
    expect(world.regions.length).toBe(4);
    const ids = new Set(world.regions.map((region) => region.id));
    for (const node of Object.values(world.map.nodes)) {
      expect(node.region, node.id).toBeDefined();
      expect(ids.has(node.region ?? ''), node.id).toBe(true);
    }
  });

  it('未解锁区域的地点不出现在可见集合里', () => {
    const state = base();
    const locked = {
      ...world,
      regions: world.regions.map((region) =>
        region.id === 'houshan' ? { ...region, unlock: 'flag.never' } : region,
      ),
    };

    const visible = visibleNodes(locked, state);
    expect(visible.has('node_cave')).toBe(false);
    expect(visible.has('node_gate')).toBe(true);
  });

  it('区域解锁条件支持 quest. 与 node. 前缀', () => {
    const state: GameState = {
      ...base(),
      quests: { q_trial: { status: 'done', progress: {} } },
      nodes: {
        node_gate: { explore: 'explored', visits: 1 },
        node_market: { explore: 'known', visits: 0 },
      },
    };

    expect(evaluate('quest.q_trial', stateContext(state))).toBe(true);
    expect(evaluate('node.node_market', stateContext(state))).toBe(true);
    expect(evaluate('node.node_ruin', stateContext(state))).toBe(false);
  });

  it('进入秘境切到子图，离开后回到原地', () => {
    const state: GameState = {
      ...base(),
      location: 'node_cave',
      quests: { q_main_sect_12: { status: 'done', progress: {} } },
    };
    const inside = enterSubmap(state, world, 'lingshan_mijing');
    expect(inside).not.toBeNull();
    if (!inside) return;

    expect(inside.submapId).toBe('lingshan_mijing');
    expect(inside.location).toBe('node_mijing_spring');
    expect(activeMap(world, inside).id).toBe('lingshan_mijing');

    const back = exitSubmap(inside, world);
    expect(back).not.toBeNull();
    if (!back) return;
    expect(back.submapId).toBeNull();
    expect(back.location).toBe(state.location);
  });

  it('不在入口点不能进入秘境', () => {
    expect(enterSubmap(base(), world, 'lingshan_mijing')).toBeNull();
  });

  it('入口条件未满足时不能进入', () => {
    const gated = {
      ...world,
      map: {
        ...world.map,
        nodes: {
          ...world.map.nodes,
          node_cave: { ...world.map.nodes.node_cave!, submapCond: 'quest.q_main_sect_12' },
        },
      },
    };
    const state: GameState = { ...base(), location: 'node_cave' };
    expect(canEnterSubmap(gated, state, 'node_cave')).toBe(false);
    expect(enterSubmap(state, gated, 'lingshan_mijing')).toBeNull();

    const cleared: GameState = {
      ...state,
      quests: { q_main_sect_12: { status: 'done', progress: {} } },
    };
    expect(canEnterSubmap(gated, cleared, 'node_cave')).toBe(true);
    expect(enterSubmap(cleared, gated, 'lingshan_mijing')).not.toBeNull();
  });

  it('节点级显隐按 unlock 过滤', () => {
    const hidden = {
      ...world,
      map: {
        ...world.map,
        nodes: {
          ...world.map.nodes,
          node_gate: { ...world.map.nodes.node_gate!, unlock: 'flag.never' },
        },
      },
    };

    expect(visibleNodes(hidden, base()).has('node_gate')).toBe(false);
    expect(visibleNodes(hidden, { ...base(), flags: { never: 1 } }).has('node_gate')).toBe(true);
  });

  it('进入不存在的秘境返回 null', () => {
    expect(enterSubmap(base(), world, 'nope')).toBeNull();
  });

  it('子图内所有地点从入口可达', () => {
    const submap = world.submaps.find((candidate) => candidate.id === 'lingshan_mijing');
    expect(submap).toBeDefined();
    if (!submap) return;

    for (const node of Object.values(submap.graph.nodes)) {
      expect(shortestPath(submap.graph, submap.startNode, node.id), node.id).not.toBeNull();
    }
  });
});
