import { describe, expect, it } from 'vitest';
import { ageNpcs, meetNpcs, npcView, relationTier, type NpcDef } from '../src/core/npc';
import { createInitialState } from '../src/core/state';

const defs: NpcDef[] = [
  {
    id: 'npc_gate',
    name: '陈执事',
    role: '外门执事',
    realm: 6,
    lifespan: 100,
    node: 'node_gate',
    relation: 10,
    note: '执事',
  },
  {
    id: 'npc_market',
    name: '货郎周',
    role: '行商',
    realm: 1,
    lifespan: 2,
    node: 'node_market',
    relation: 0,
    note: '行商',
  },
];

function base(node = 'node_gate') {
  return createInitialState({
    seed: 9,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: node,
    now: 0,
  });
}

describe('故人录', () => {
  it('在人物所在地点相遇后记入故人录', () => {
    const state = meetNpcs(base('node_gate'), defs);
    expect(state.npcs.npc_gate).toEqual({
      relation: 10,
      lastSeenDay: 0,
      alive: true,
      deathDay: null,
    });
    expect(state.npcs.npc_market).toBeUndefined();
  });

  it('再次相遇只更新最后相见', () => {
    const first = meetNpcs(base('node_gate'), defs);
    const later = meetNpcs({ ...first, day: 30, npcs: { npc_gate: { ...first.npcs.npc_gate!, relation: 25 } } }, defs);
    expect(later.npcs.npc_gate).toEqual({
      relation: 25,
      lastSeenDay: 30,
      alive: true,
      deathDay: null,
    });
  });

  it('寿元耗尽后坐化并记录坐化日', () => {
    const met = meetNpcs(base('node_market'), defs);
    const aged = ageNpcs({ ...met, day: 2 * 360 + 1 }, defs);
    expect(aged.npcs.npc_market?.alive).toBe(false);
    expect(aged.npcs.npc_market?.deathDay).toBe(720);
  });

  it('未到寿元时保持健在', () => {
    const met = meetNpcs(base('node_market'), defs);
    const aged = ageNpcs({ ...met, day: 100 }, defs);
    expect(aged.npcs.npc_market?.alive).toBe(true);
  });

  it('未相遇的人物不参与寿元判定', () => {
    const aged = ageNpcs({ ...base('node_gate'), day: 99999 }, defs);
    expect(aged.npcs.npc_market).toBeUndefined();
  });

  it('不修改传入的状态', () => {
    const state = base('node_gate');
    const before = JSON.stringify(state);
    meetNpcs(state, defs);
    expect(JSON.stringify(state)).toBe(before);
  });

  it('故人视图在未相遇时返回 null', () => {
    expect(npcView(defs[0]!, undefined)).toBeNull();
    const met = meetNpcs(base('node_gate'), defs);
    expect(npcView(defs[0]!, met.npcs.npc_gate)?.name).toBe('陈执事');
  });
});

describe('关系分级', () => {
  it('按 20 / 50 / 80 分四档', () => {
    expect(relationTier(-5)).toBe('陌生');
    expect(relationTier(19)).toBe('陌生');
    expect(relationTier(20)).toBe('相识');
    expect(relationTier(49)).toBe('相识');
    expect(relationTier(50)).toBe('故交');
    expect(relationTier(79)).toBe('故交');
    expect(relationTier(80)).toBe('生死之交');
  });
});
