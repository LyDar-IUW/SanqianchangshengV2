import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { advance, advanceBackground } from '../src/core/sim';
import { ItemKindSchema, createInstance } from '../src/core/item';
import {
  MAX_PUPPETS,
  dispatchPuppet,
  puppetStatus,
  recallPuppet,
  settlePuppetsDay,
} from '../src/core/puppets';
import { reincarnate } from '../src/core/reincarnate';
import { Rng } from '../src/core/rng';
import { decodeSave, encodeSave } from '../src/core/save';
import { createInitialState, type GameState } from '../src/core/state';
import type { World } from '../src/core/world';

const baseWorld = loadWorld('sect');
const gateNode = baseWorld.map.nodes[baseWorld.startNode];
if (!gateNode) throw new Error('缺少起始地点');

function fakeNode(id: string) {
  return {
    id,
    name: id,
    tags: [],
    links: [],
    danger: 0,
    actions: [],
    eventPools: [],
    facilities: [],
  };
}

const world: World = {
  ...baseWorld,
  items: {
    ...baseWorld.items,
    item_test_puppet: {
      id: 'item_test_puppet',
      name: '试作傀',
      kind: 'puppet',
      description: '测试用傀儡。',
      useEffects: [],
      equipModifiers: [],
      puppet: {
        allowedNodes: ['node_a', 'node_b', 'node_c'],
        cycleDays: 3,
        maxDays: 6,
        outputs: [{ itemId: 'item_qi_grass', count: 2 }],
      },
    },
    item_test_field_puppet: {
      id: 'item_test_field_puppet',
      name: '守田傀',
      kind: 'puppet',
      description: '须有阵法、需供养的测试傀儡。',
      useEffects: [],
      equipModifiers: [],
      puppet: {
        allowedNodes: ['node_a'],
        cycleDays: 2,
        maxDays: 4,
        requiresFormation: true,
        upkeep: {
          lingshi: 2,
          items: [{ itemId: 'item_qi_grass', count: 1 }],
        },
        outputs: [{ itemId: 'item_iron_ore', count: 1 }],
      },
    },
  },
  map: {
    ...baseWorld.map,
    nodes: {
      ...baseWorld.map.nodes,
      node_a: fakeNode('node_a'),
      node_b: fakeNode('node_b'),
      node_c: fakeNode('node_c'),
    },
  },
};

function base(location = 'node_a', lingshi = 20): GameState {
  return createInitialState({
    seed: 20261219,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: location,
    knownNodes: [],
    initial: { lingshi },
    now: 0,
  });
}

function withItems(state: GameState, entries: [string, number][], quality: 'lower' | 'upper' = 'lower'): GameState {
  let next = state;
  for (const [defId, count] of entries) {
    for (let i = 0; i < count; i++) next = createInstance(next, defId, quality, []).state;
  }
  return next;
}

function advanceDays(state: GameState, days: number): GameState {
  return advance(state, world, days, [], 0, Rng.create(1), { eventChance: 0 }).state;
}

describe('傀儡（C-016）派驻与召回', () => {
  it('物品类型与配置基础：kind puppet 已加入契约', () => {
    expect(ItemKindSchema.safeParse('puppet').success).toBe(true);
    expect(world.items.item_test_puppet?.puppet?.cycleDays).toBe(3);
  });

  it('派驻校验：不存在 / 非傀儡 / 不在允许节点 / 同节点已占用 / 达到全局上限', () => {
    const state = base('node_a');
    expect(dispatchPuppet(state, world, 'missing')).toEqual({ ok: false, reason: 'not-found' });

    const grass = withItems(base('node_a'), [['item_qi_grass', 1]]);
    expect(dispatchPuppet(grass, world, grass.inventory[0]!.uid)).toEqual({
      ok: false,
      reason: 'not-puppet',
    });

    const wrongNode = withItems(base('node_gate'), [['item_test_puppet', 1]]);
    expect(dispatchPuppet(wrongNode, world, wrongNode.inventory[0]!.uid)).toEqual({
      ok: false,
      reason: 'wrong-node',
    });

    let occupied = withItems(base('node_a'), [['item_test_puppet', 2]]);
    const firstUid = occupied.inventory[0]!.uid;
    const secondUid = occupied.inventory[1]!.uid;
    const first = dispatchPuppet(occupied, world, firstUid);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    occupied = first.state;
    expect(dispatchPuppet(occupied, world, secondUid)).toEqual({
      ok: false,
      reason: 'node-occupied',
    });

    /** 占满 2 只后，第三处节点派驻被全局上限拒绝 */
    const atB = withItems({ ...occupied, location: 'node_b' }, [['item_test_puppet', 1]]);
    const uidB = atB.inventory.find((item) => item.defId === 'item_test_puppet')!.uid;
    const second = dispatchPuppet(atB, world, uidB);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    const atC = withItems({ ...second.state, location: 'node_c' }, [['item_test_puppet', 1]]);
    const uidC = atC.inventory.find((item) => item.defId === 'item_test_puppet')!.uid;
    expect(dispatchPuppet(atC, world, uidC)).toEqual({ ok: false, reason: 'limit-reached' });
    expect(Object.keys(second.state.puppets)).toHaveLength(MAX_PUPPETS);
  });

  it('派驻后从行囊移除但保留实例；完整周期产出进缓冲，未满周期不产出', () => {
    const start = withItems(base('node_a'), [['item_test_puppet', 1]], 'upper');
    const uid = start.inventory[0]!.uid;
    const dispatched = dispatchPuppet(start, world, uid);
    expect(dispatched.ok).toBe(true);
    if (!dispatched.ok) return;

    expect(dispatched.state.inventory).toHaveLength(0);
    expect(dispatched.state.puppets.node_a?.item.uid).toBe(uid);
    expect(dispatched.state.puppets.node_a?.item.quality).toBe('upper');

    const partial = advanceDays(dispatched.state, 2);
    expect(partial.puppets.node_a?.workedDays).toBe(2);
    expect(partial.puppets.node_a?.cycleProgress).toBe(2);
    expect(partial.puppets.node_a?.buffer).toEqual({});

    const full = advanceDays(dispatched.state, 3);
    expect(full.puppets.node_a?.workedDays).toBe(3);
    expect(full.puppets.node_a?.cycleProgress).toBe(0);
    expect(full.puppets.node_a?.buffer).toEqual({ item_qi_grass: 2 });
  });

  it('满期停工：到 maxDays 后不再消耗也不产出，召回时原样返还傀儡与下品产出', () => {
    const start = withItems(base('node_a'), [['item_test_puppet', 1]], 'upper');
    const dispatched = dispatchPuppet(start, world, start.inventory[0]!.uid);
    if (!dispatched.ok) throw new Error('派驻失败');
    const uid = start.inventory[0]!.uid;

    const after = advanceDays(dispatched.state, 10);
    const record = after.puppets.node_a!;
    expect(record.workedDays).toBe(6);
    expect(record.buffer).toEqual({ item_qi_grass: 4 });
    expect(puppetStatus(after, world, 'node_a')).toBe('halted');

    /** 满期后继续推进不会增加产出 */
    const more = settlePuppetsDay({ ...after, day: after.day + 1 }, world);
    expect(more.puppets.node_a?.workedDays).toBe(6);
    expect(more.puppets.node_a?.buffer).toEqual({ item_qi_grass: 4 });

    const recalled = recallPuppet(after, world, 'node_a');
    expect(recalled.ok).toBe(true);
    if (!recalled.ok) return;
    expect(recalled.item.uid).toBe(uid);
    expect(recalled.item.quality).toBe('upper');
    expect(recalled.outputs).toEqual([{ itemId: 'item_qi_grass', count: 4 }]);
    expect(recalled.state.puppets).toEqual({});
    expect(recalled.state.inventory.find((item) => item.uid === uid)?.quality).toBe('upper');
    const grass = recalled.state.inventory.filter((item) => item.defId === 'item_qi_grass');
    expect(grass).toHaveLength(4);
    expect(grass.every((item) => item.quality === 'lower' && item.affixes.length === 0)).toBe(true);
    expect(recallPuppet(recalled.state, world, 'node_a')).toEqual({ ok: false, reason: 'not-found' });
  });

  it('召回可在任意地点进行，保留缓冲产出', () => {
    const start = withItems(base('node_a'), [['item_test_puppet', 1]]);
    const dispatched = dispatchPuppet(start, world, start.inventory[0]!.uid);
    if (!dispatched.ok) throw new Error('派驻失败');
    const moved = advanceDays(dispatched.state, 3);
    const elsewhere = { ...moved, location: 'node_gate' };
    const recalled = recallPuppet(elsewhere, world, 'node_a');
    expect(recalled.ok).toBe(true);
    if (recalled.ok) {
      expect(recalled.outputs).toEqual([{ itemId: 'item_qi_grass', count: 2 }]);
      expect(recalled.state.location).toBe('node_gate');
    }
  });
});

describe('傀儡逐日结算：阵法、供养与离线一致性', () => {
  it('requiresFormation：缺阵时不耗不出，补齐阵法后次日恢复，阵法到期再次停工', () => {
    let state = withItems(base('node_a'), [
      ['item_test_field_puppet', 1],
      ['item_qi_grass', 5],
    ]);
    const dispatched = dispatchPuppet(state, world, state.inventory[0]!.uid);
    if (!dispatched.ok) throw new Error('派驻失败');

    const idle = advanceDays(dispatched.state, 3);
    expect(idle.puppets.node_a?.workedDays).toBe(0);
    expect(idle.puppets.node_a?.buffer).toEqual({});
    expect(idle.attrs.lingshi).toBe(20);
    expect(puppetStatus(idle, world, 'node_a')).toBe('missing-formation');

    /** 布下阵法（余 3 日：第 4、5 日工作，第 6 日到期），完成一轮 2 日周期 */
    state = {
      ...idle,
      formations: { node_a: { defId: 'item_gather_array', expiresDay: idle.day + 3 } },
    };
    const active = advanceDays(state, 2);
    expect(active.puppets.node_a?.workedDays).toBe(2);
    expect(active.puppets.node_a?.buffer).toEqual({ item_iron_ore: 1 });
    expect(active.attrs.lingshi).toBe(18);
    expect(active.inventory.filter((item) => item.defId === 'item_qi_grass')).toHaveLength(4);

    /** 再推 3 日：阵法到期，剩余日子停工（未到 maxDays，状态为缺阵停工） */
    const stalled = advanceDays(active, 3);
    expect(stalled.puppets.node_a?.workedDays).toBe(2);
    expect(stalled.puppets.node_a?.buffer).toEqual({ item_iron_ore: 1 });
    expect(stalled.attrs.lingshi).toBe(18);
    expect(puppetStatus(stalled, world, 'node_a')).toBe('missing-formation');
  });

  it('周期开始扣供养（灵石 + 物品）；不足则停工，补足后次日继续', () => {
    let state = withItems(base('node_a', 10), [
      ['item_test_field_puppet', 1],
      ['item_qi_grass', 5],
    ]);
    state = {
      ...state,
      formations: { node_a: { defId: 'item_gather_array', expiresDay: 100 } },
    };
    const uid = state.inventory.find((item) => item.defId === 'item_test_field_puppet')!.uid;
    const dispatched = dispatchPuppet(state, world, uid);
    if (!dispatched.ok) throw new Error('派驻失败');

    /** 第 1 日扣 2 灵石 + 1 草；第 2 日完工出铁 */
    const first = advanceDays(dispatched.state, 2);
    expect(first.attrs.lingshi).toBe(8);
    expect(first.inventory.filter((item) => item.defId === 'item_qi_grass')).toHaveLength(4);
    expect(first.puppets.node_a?.buffer).toEqual({ item_iron_ore: 1 });

    /** 给养不足：灵石只剩 1，下一轮开始即停 */
    const starved = advanceDays({ ...first, attrs: { ...first.attrs, lingshi: 1 } }, 3);
    expect(starved.puppets.node_a?.workedDays).toBe(2);
    expect(starved.attrs.lingshi).toBe(1);
    expect(puppetStatus(starved, world, 'node_a')).toBe('starved');

    /** 补足灵石后次日恢复 */
    const resumed = advanceDays(
      { ...starved, attrs: { ...starved.attrs, lingshi: 3 } },
      1,
    );
    expect(resumed.puppets.node_a?.workedDays).toBe(3);
    expect(resumed.attrs.lingshi).toBe(1);
    expect(puppetStatus(resumed, world, 'node_a')).toBe('working');
  });

  it('在线 advance 与离线 advanceBackground 逐日结算结果一致，且傀儡结算不消耗 RNG', () => {
    const start = withItems(base('node_a'), [['item_test_puppet', 1]]);
    const dispatched = dispatchPuppet(start, world, start.inventory[0]!.uid);
    if (!dispatched.ok) throw new Error('派驻失败');

    const online = advanceDays(dispatched.state, 7);
    const offline = advanceBackground(dispatched.state, world, 7, false).state;

    expect(offline.puppets.node_a?.workedDays).toBe(online.puppets.node_a?.workedDays);
    expect(offline.puppets.node_a?.cycleProgress).toBe(online.puppets.node_a?.cycleProgress);
    expect(offline.puppets.node_a?.buffer).toEqual(online.puppets.node_a?.buffer);
    expect(offline.day).toBe(online.day);

    /** 单独执行一日傀儡结算不触碰 RNG 状态 */
    const settledOneDay = settlePuppetsDay({ ...dispatched.state, day: 1 }, world);
    expect(settledOneDay.rng).toEqual(dispatched.state.rng);
  });

  it('存档往返保留派驻与缓冲，轮回清空傀儡', () => {
    const start = withItems(base('node_a'), [['item_test_puppet', 1]]);
    const dispatched = dispatchPuppet(start, world, start.inventory[0]!.uid);
    if (!dispatched.ok) throw new Error('派驻失败');
    const advanced = advanceDays(dispatched.state, 3);

    const decoded = decodeSave(encodeSave(advanced, 500));
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.state.puppets).toEqual(advanced.puppets);

    const reborn = reincarnate(advanced, world, '测试', 500);
    expect(reborn.ok).toBe(true);
    if (reborn.ok) expect(reborn.state.puppets).toEqual({});
  });
});
