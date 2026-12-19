import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { artLevel, craft, craftChance } from '../src/core/art';
import {
  ToolGrantSchema,
  collectModifiers,
  createInstance,
  equipItem,
  ownedFacilities,
} from '../src/core/item';
import { createInitialState, type GameState } from '../src/core/state';
import type { World } from '../src/core/world';

const baseWorld = loadWorld();
const gateNode = baseWorld.map.nodes[baseWorld.startNode];
if (!gateNode) throw new Error('缺少起始地点');

/** 合成一个带「炼器」百艺、锻造坊、玄铁、百炼锤与青锋剑配方的测试世界 */
const world: World = {
  ...baseWorld,
  arts: [
    ...baseWorld.arts,
    { id: 'forging', name: '炼器', description: '以材料入炉锻打仙器。', maxLevel: 10 },
  ],
  items: {
    ...baseWorld.items,
    item_test_ore: {
      id: 'item_test_ore',
      name: '玄铁',
      kind: 'material',
      description: '锻造用的灵矿。',
      useEffects: [],
      equipModifiers: [],
    },
    item_test_hammer: {
      id: 'item_test_hammer',
      name: '百炼锤',
      kind: 'tool',
      description: '持之可在任意地点开炉锻造。',
      useEffects: [],
      equipModifiers: [],
      grants: 'forging',
    },
    item_test_blade: {
      id: 'item_test_blade',
      name: '青锋剑',
      kind: 'weapon',
      description: '锻打而成的长剑。',
      useEffects: [],
      equipModifiers: [{ target: 'cultivation', value: 0.08 }],
    },
  },
  recipes: [
    ...baseWorld.recipes,
    {
      id: 'rc_test_blade',
      name: '青锋剑',
      artId: 'forging',
      output: 'item_test_blade',
      inputs: [{ itemId: 'item_test_ore', count: 2 }],
      days: 4,
      qili: 3,
      baseSuccess: 0.8,
    },
  ],
  map: {
    ...baseWorld.map,
    nodes: {
      ...baseWorld.map.nodes,
      node_forge: {
        ...gateNode,
        id: 'node_forge',
        name: '锻造坊',
        facilities: [...gateNode.facilities, 'forging'],
      },
    },
  },
};

function base(daotuId = 'lianqi', location = 'node_forge'): GameState {
  return createInitialState({
    seed: 41,
    pathId: world.pathId,
    daotuId,
    startNode: location,
    now: 0,
  });
}

function withOre(state: GameState, count: number): GameState {
  let next = state;
  for (let i = 0; i < count; i++) {
    next = createInstance(next, 'item_test_ore', 'lower', []).state;
  }
  return next;
}

function craftUntil(
  state: GameState,
  recipeId: string,
  wantSuccess: boolean,
  heat: 'wen' | 'zhong' | 'wu' = 'zhong',
) {
  let result = craft(state, world, recipeId, heat);
  for (let seed = 1; seed <= 80 && result.ok && result.success !== wantSuccess; seed++) {
    result = craft({ ...state, rng: { seed, streams: {} } }, world, recipeId, heat);
  }
  return result;
}

describe('炼器（forging）引擎闭环', () => {
  it('工具契约接受 forging 且百艺持有判定生效', () => {
    expect(ToolGrantSchema.safeParse('forging').success).toBe(true);
    expect(ToolGrantSchema.safeParse('unknown').success).toBe(false);

    const withHammer = {
      ...base('lianqi', baseWorld.startNode),
      inventory: [{ uid: 'i1', defId: 'item_test_hammer', quality: 'lower' as const, affixes: [] }],
      nextUid: 2,
    };
    expect(ownedFacilities(withHammer, world).has('forging')).toBe(true);
  });

  it('不在锻造坊且没有锻造工具时不能锻造', () => {
    const state: GameState = { ...withOre(base('lianqi', baseWorld.startNode), 2) };
    expect(craft(state, world, 'rc_test_blade')).toEqual({
      ok: false,
      reason: 'missing-facility',
    });
  });

  it('在锻造坊成功锻出仙器：消耗材料与气力、推进天数并积累炼器经验', () => {
    const start = withOre(base(), 2);
    const result = craftUntil(start, 'rc_test_blade', true, 'zhong');
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.success).toBe(true);
    expect(result.item?.defId).toBe('item_test_blade');
    expect(result.state.inventory.some((item) => item.defId === 'item_test_blade')).toBe(true);
    expect(result.state.inventory.some((item) => item.defId === 'item_test_ore')).toBe(false);
    expect(result.state.day).toBe(start.day + 4);
    expect(artLevel(result.state, 'forging')).toBeGreaterThanOrEqual(1);
    expect(result.state.arts.forging?.exp ?? 0).toBeGreaterThan(0);
  });

  it('失败时消耗材料但不出器，也不推进 craft 产出', () => {
    const result = craftUntil(withOre(base(), 2), 'rc_test_blade', false, 'zhong');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.success).toBe(false);
    expect(result.item).toBeNull();
    expect(result.state.inventory).toHaveLength(0);
  });

  it('持有百炼锤可在没有锻造坊的地点锻造', () => {
    const atGate = withOre(base('lianqi', baseWorld.startNode), 2);
    const withHammer = createInstance(atGate, 'item_test_hammer', 'lower', []).state;
    const result = craft(withHammer, world, 'rc_test_blade', 'zhong');
    expect(result.ok).toBe(true);
  });

  it('锻出的仙器可装备并计入修炼修正', () => {
    const start = withOre(base(), 2);
    const result = craftUntil(start, 'rc_test_blade', true, 'zhong');
    if (!result.ok || !result.item) throw new Error('应能锻出仙器');
    const equipped = equipItem(result.state, world.items, result.item.uid);
    expect(equipped.ok).toBe(true);
    if (!equipped.ok) return;
    expect(collectModifiers(equipped.state, world).cultivation).toBeGreaterThanOrEqual(0.08);
  });

  it('武火只对炼丹积丹毒，锻造不积丹毒', () => {
    const forge = craftUntil(withOre(base(), 2), 'rc_test_blade', true, 'wu');
    expect(forge.ok).toBe(true);
    if (forge.ok) expect(forge.state.dandu).toBe(0);

    let alchemyState = base('lianqi', baseWorld.startNode);
    for (let i = 0; i < 2; i++) {
      alchemyState = createInstance(alchemyState, 'item_qi_grass', 'lower', []).state;
    }
    const pill = craft(alchemyState, world, 'rc_qi_pill', 'wu');
    expect(pill.ok).toBe(true);
    if (pill.ok) expect(pill.state.dandu).toBeGreaterThan(0);
  });

  it('炼丹道途的 craftSuccess 只作用于炼丹，不跨到锻造；通用 yield 仍生效', () => {
    const forgeRecipe = world.recipes.find((recipe) => recipe.id === 'rc_test_blade')!;
    const pillRecipe = world.recipes.find((recipe) => recipe.id === 'rc_qi_pill')!;

    const lianqiForge = craftChance(base('lianqi'), world, forgeRecipe, 'zhong');
    const danduForge = craftChance(base('dandu'), world, forgeRecipe, 'zhong');
    expect(danduForge - lianqiForge).toBeCloseTo(0.1, 5);

    const lianqiPill = craftChance(base('lianqi'), world, pillRecipe, 'zhong');
    const danduPill = craftChance(base('dandu'), world, pillRecipe, 'zhong');
    expect(danduPill - lianqiPill).toBeCloseTo(0.18, 5);
  });
});
