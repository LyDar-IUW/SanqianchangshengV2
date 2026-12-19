import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { craft } from '../src/core/art';
import { activeFormation, deployFormation } from '../src/core/formations';
import { createInstance } from '../src/core/item';
import { dispatchPuppet, puppetStatus, recallPuppet } from '../src/core/puppets';
import { Rng } from '../src/core/rng';
import { sellPrice } from '../src/core/shop';
import { advance } from '../src/core/sim';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld('sect');
const market = world.map.nodes.node_market;
const field = world.map.nodes.node_field;
const herb = world.map.nodes.node_herb;
const backhill = world.map.nodes.node_backhill;
if (!market || !field || !herb || !backhill) throw new Error('灵山缺少坊市 / 灵田 / 药圃 / 后山');

function base(location: string, lingshi = 100): GameState {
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

function withItems(state: GameState, entries: [string, number][]): GameState {
  let next = state;
  for (const [defId, count] of entries) {
    for (let i = 0; i < count; i++) next = createInstance(next, defId, 'lower', []).state;
  }
  return next;
}

function advanceDays(state: GameState, days: number): GameState {
  return advance(state, world, days, [], 0, Rng.create(1), { eventChance: 0 }).state;
}

function craftUntilSuccess(state: GameState, recipeId: string) {
  let result = craft(state, world, recipeId);
  for (let seed = 1; seed <= 80 && result.ok && !result.success; seed++) {
    result = craft({ ...state, rng: { seed, streams: {} } }, world, recipeId);
  }
  return result;
}

describe('M3-5 灵山傀儡样板内容', () => {
  it('守田傀与采药傀定义、配方与设施符合 C-016', () => {
    expect(world.items.item_field_puppet?.kind).toBe('puppet');
    expect(world.items.item_field_puppet?.puppet).toEqual({
      allowedNodes: ['node_field'],
      cycleDays: 7,
      maxDays: 70,
      requiresFormation: true,
      upkeep: { lingshi: 1 },
      outputs: [{ itemId: 'item_qi_grass', count: 1 }],
    });

    expect(world.items.item_herb_puppet?.kind).toBe('puppet');
    expect(world.items.item_herb_puppet?.puppet).toEqual({
      allowedNodes: ['node_herb', 'node_backhill'],
      cycleDays: 10,
      maxDays: 60,
      upkeep: { lingshi: 2 },
      outputs: [{ itemId: 'item_qi_grass', count: 2 }],
    });

    const fieldRecipe = world.recipes.find((recipe) => recipe.id === 'rc_field_puppet');
    const herbRecipe = world.recipes.find((recipe) => recipe.id === 'rc_herb_puppet');
    expect(fieldRecipe).toMatchObject({
      artId: 'forging',
      output: 'item_field_puppet',
      days: 6,
      qili: 4,
      baseSuccess: 0.5,
    });
    expect(fieldRecipe?.inputs).toEqual(
      expect.arrayContaining([
        { itemId: 'item_iron_ore', count: 2 },
        { itemId: 'item_qi_grass', count: 2 },
        { itemId: 'item_gather_array', count: 1 },
      ]),
    );
    expect(herbRecipe).toMatchObject({
      artId: 'forging',
      output: 'item_herb_puppet',
      days: 5,
      qili: 3,
      baseSuccess: 0.55,
    });
    expect(herbRecipe?.inputs).toEqual(
      expect.arrayContaining([
        { itemId: 'item_iron_ore', count: 1 },
        { itemId: 'item_qi_grass', count: 2 },
        { itemId: 'item_calm_talisman', count: 1 },
      ]),
    );
    expect(market.facilities).toContain('forging');
  });

  it('坊市可炼制两只傀儡：分别以聚灵阵盘 / 凝神符为核心', () => {
    const fieldStart = withItems(base('node_market'), [
      ['item_iron_ore', 2],
      ['item_qi_grass', 2],
      ['item_gather_array', 1],
    ]);
    const fieldCrafted = craftUntilSuccess(fieldStart, 'rc_field_puppet');
    if (!fieldCrafted.ok || !fieldCrafted.item) throw new Error('应能制出守田傀');
    expect(fieldCrafted.item.defId).toBe('item_field_puppet');

    const herbStart = withItems(base('node_market'), [
      ['item_iron_ore', 1],
      ['item_qi_grass', 2],
      ['item_calm_talisman', 1],
    ]);
    const herbCrafted = craftUntilSuccess(herbStart, 'rc_herb_puppet');
    if (!herbCrafted.ok || !herbCrafted.item) throw new Error('应能制出采药傀');
    expect(herbCrafted.item.defId).toBe('item_herb_puppet');

    const atGate = withItems(base('node_gate'), [
      ['item_iron_ore', 2],
      ['item_qi_grass', 2],
      ['item_gather_array', 1],
    ]);
    expect(craft(atGate, world, 'rc_field_puppet')).toEqual({
      ok: false,
      reason: 'missing-facility',
    });
  });

  it('采药傀可在药圃或后山派驻：10 日耗 2 灵石产 2 草，召回返还', () => {
    for (const location of ['node_herb', 'node_backhill']) {
      let start = withItems(base(location, 100), [['item_herb_puppet', 1]]);
      const uid = start.inventory[0]!.uid;
      const dispatched = dispatchPuppet(start, world, uid);
      expect(dispatched.ok).toBe(true);
      if (!dispatched.ok) continue;

      const after = advanceDays(dispatched.state, 20);
      const record = after.puppets[location]!;
      expect(record.workedDays).toBe(20);
      expect(record.cycleProgress).toBe(0);
      expect(record.buffer).toEqual({ item_qi_grass: 4 });
      expect(after.attrs.lingshi).toBe(96);
      expect(puppetStatus(after, world, location)).toBe('working');

      const recalled = recallPuppet(after, world, location);
      expect(recalled.ok).toBe(true);
      if (!recalled.ok) continue;
      expect(recalled.item.uid).toBe(uid);
      expect(recalled.outputs).toEqual([{ itemId: 'item_qi_grass', count: 4 }]);
      expect(recalled.state.puppets).toEqual({});
      start = recalled.state;
      expect(start.inventory.filter((item) => item.defId === 'item_qi_grass')).toHaveLength(4);
    }
  });

  it('采药傀不能在坊市派驻；满期 60 日后停工待召回', () => {
    const atMarket = withItems(base('node_market'), [['item_herb_puppet', 1]]);
    expect(dispatchPuppet(atMarket, world, atMarket.inventory[0]!.uid)).toEqual({
      ok: false,
      reason: 'wrong-node',
    });

    const atHerb = withItems(base('node_herb'), [['item_herb_puppet', 1]]);
    const dispatched = dispatchPuppet(atHerb, world, atHerb.inventory[0]!.uid);
    if (!dispatched.ok) throw new Error('派驻失败');
    const after = advanceDays(dispatched.state, 80);
    expect(after.puppets.node_herb?.workedDays).toBe(60);
    expect(after.puppets.node_herb?.buffer).toEqual({ item_qi_grass: 12 });
    expect(puppetStatus(after, world, 'node_herb')).toBe('halted');
  });

  it('守田傀依赖未到期阵法：无阵停工，布阵后 7 日耗 1 灵石产 1 草', () => {
    let start = withItems(base('node_field', 100), [
      ['item_field_puppet', 1],
      ['item_gather_array', 1],
    ]);
    const puppetUid = start.inventory.find((item) => item.defId === 'item_field_puppet')!.uid;
    const dispatched = dispatchPuppet(start, world, puppetUid);
    if (!dispatched.ok) throw new Error('派驻失败');

    const idle = advanceDays(dispatched.state, 7);
    expect(idle.puppets.node_field?.workedDays).toBe(0);
    expect(idle.puppets.node_field?.buffer).toEqual({});
    expect(idle.attrs.lingshi).toBe(100);
    expect(puppetStatus(idle, world, 'node_field')).toBe('missing-formation');

    const arrayUid = idle.inventory.find((item) => item.defId === 'item_gather_array')!.uid;
    const deployed = deployFormation(idle, world, arrayUid);
    if (!deployed.ok) throw new Error('布阵失败');
    expect(activeFormation(deployed.state, world)?.def.id).toBe('item_gather_array');

    const working = advanceDays(deployed.state, 7);
    expect(working.puppets.node_field?.workedDays).toBe(7);
    expect(working.puppets.node_field?.cycleProgress).toBe(0);
    expect(working.puppets.node_field?.buffer).toEqual({ item_qi_grass: 1 });
    expect(working.attrs.lingshi).toBe(99);
    expect(puppetStatus(working, world, 'node_field')).toBe('working');

    const recalled = recallPuppet(working, world, 'node_field');
    if (!recalled.ok) throw new Error('召回失败');
    expect(recalled.outputs).toEqual([{ itemId: 'item_qi_grass', count: 1 }]);
    expect(recalled.state.inventory.some((item) => item.uid === puppetUid)).toBe(true);
  });

  it('跨地图安全与防套利：其他图不可派驻灵山傀儡，卖出价远低于成本', () => {
    const otherWorld = loadWorld('yinshi');
    const otherState = createInitialState({
      seed: 7,
      pathId: 'yinshi',
      daotuId: 'lianqi',
      startNode: otherWorld.startNode,
      knownNodes: [],
      now: 0,
    });
    const withPuppet = withItems(otherState, [['item_field_puppet', 1]]);
    expect(dispatchPuppet(withPuppet, otherWorld, withPuppet.inventory[0]!.uid)).toEqual({
      ok: false,
      reason: 'wrong-node',
    });

    const puppetDef = world.items.item_field_puppet!;
    expect(sellPrice(30, puppetDef, 'lower')).toBeLessThan(30);
    const soldEverywhere = Object.values(world.map.nodes).flatMap(
      (node) => node.shop?.map((entry) => entry.itemId) ?? [],
    );
    expect(soldEverywhere).not.toContain('item_field_puppet');
    expect(soldEverywhere).not.toContain('item_herb_puppet');
  });
});
