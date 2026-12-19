import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { artLevel, craft, craftChance } from '../src/core/art';
import { collectModifiers, createInstance, equipItem, ownedFacilities } from '../src/core/item';
import { sellPrice } from '../src/core/shop';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld('sect');
const market = world.map.nodes.node_market;
const gate = world.map.nodes.node_gate;
if (!market || !gate) throw new Error('灵山缺少坊市或山门');

function base(location = 'node_market', daotuId = 'lianqi'): GameState {
  return createInitialState({
    seed: 20261219,
    pathId: 'sect',
    daotuId,
    startNode: location,
    knownNodes: ['node_gate', 'node_market'],
    now: 0,
  });
}

function withItems(state: GameState, defId: string, count: number): GameState {
  let next = state;
  for (let i = 0; i < count; i++) next = createInstance(next, defId, 'lower', []).state;
  return next;
}

function craftUntilSuccess(state: GameState, recipeId: string, heat: 'wen' | 'zhong' | 'wu' = 'zhong') {
  let result = craft(state, world, recipeId, heat);
  for (let seed = 1; seed <= 80 && result.ok && !result.success; seed++) {
    result = craft({ ...state, rng: { seed, streams: {} } }, world, recipeId, heat);
  }
  return result;
}

describe('M3-4a 灵山炼器样板内容', () => {
  it('灵山具备炼器百艺、坊市锻造设施与工具 / 材料 / 配方', () => {
    expect(world.arts.find((art) => art.id === 'forging')?.name).toBe('炼器');
    expect(market.facilities).toContain('forging');
    expect(gate.facilities).not.toContain('forging');
    expect(world.items.item_iron_ore?.kind).toBe('material');
    expect(world.items.item_forging_hammer?.grants).toBe('forging');
    expect(world.items.item_qingfeng_sword?.equipModifiers).toContainEqual({
      target: 'cultivation',
      value: 0.08,
    });
    expect(world.items.item_heavy_sword?.equipModifiers).toContainEqual({
      target: 'breakthrough',
      value: 0.05,
    });
    expect(world.recipes.find((recipe) => recipe.id === 'rc_qingfeng_sword')?.artId).toBe('forging');
    expect(world.recipes.find((recipe) => recipe.id === 'rc_heavy_sword')?.artId).toBe('forging');
    expect(market.shop?.some((entry) => entry.itemId === 'item_iron_ore' && entry.price === 12)).toBe(
      true,
    );
    expect(
      market.shop?.some((entry) => entry.itemId === 'item_forging_hammer' && entry.price === 90),
    ).toBe(true);
  });

  it('坊市锻造坊可锻出青锋剑并装备获得修炼修正', () => {
    const start = withItems(base(), 'item_iron_ore', 2);
    const result = craftUntilSuccess(start, 'rc_qingfeng_sword');
    expect(result.ok).toBe(true);
    if (!result.ok || !result.item) throw new Error('应能锻出青锋剑');

    expect(result.success).toBe(true);
    expect(result.item.defId).toBe('item_qingfeng_sword');
    expect(result.state.arts.forging?.exp ?? 0).toBeGreaterThan(0);
    expect(artLevel(result.state, 'forging')).toBeGreaterThanOrEqual(1);

    const equipped = equipItem(result.state, world.items, result.item.uid);
    expect(equipped.ok).toBe(true);
    if (!equipped.ok) return;
    expect(collectModifiers(equipped.state, world).cultivation).toBeGreaterThanOrEqual(0.08);
  });

  it('玄铁重剑提供突破修正，与青锋剑形成二选构筑', () => {
    const start = withItems(base(), 'item_iron_ore', 3);
    const result = craftUntilSuccess(start, 'rc_heavy_sword');
    if (!result.ok || !result.item) throw new Error('应能锻出玄铁重剑');
    expect(result.item.defId).toBe('item_heavy_sword');

    const equipped = equipItem(result.state, world.items, result.item.uid);
    if (!equipped.ok) throw new Error('应可装备');
    expect(collectModifiers(equipped.state, world).breakthrough).toBeGreaterThanOrEqual(0.05);
  });

  it('山门没有锻造设施，但持有百炼锤后可在山门锻造', () => {
    const atGate = withItems(base('node_gate'), 'item_iron_ore', 2);
    expect(craft(atGate, world, 'rc_qingfeng_sword')).toEqual({
      ok: false,
      reason: 'missing-facility',
    });

    const hammered = withItems(atGate, 'item_forging_hammer', 1);
    expect(ownedFacilities(hammered, world).has('forging')).toBe(true);
    const result = craft(hammered, world, 'rc_qingfeng_sword');
    expect(result.ok).toBe(true);
  });

  it('火候与道途边界：文火更稳、武火品质更高；丹途成丹加成不跨到炼器', () => {
    const swordRecipe = world.recipes.find((recipe) => recipe.id === 'rc_qingfeng_sword')!;
    const state = base('node_market', 'lianqi');
    const wen = craftChance(state, world, swordRecipe, 'wen');
    const zhong = craftChance(state, world, swordRecipe, 'zhong');
    const wu = craftChance(state, world, swordRecipe, 'wu');
    expect(wen).toBeGreaterThan(zhong);
    expect(zhong).toBeGreaterThan(wu);

    const dandu = base('node_market', 'dandu');
    expect(craftChance(dandu, world, swordRecipe, 'zhong') - zhong).toBeCloseTo(0.1, 5);
  });

  it('锻造材料与工具买入再卖出不增资', () => {
    const ore = world.items.item_iron_ore;
    const hammer = world.items.item_forging_hammer;
    if (!ore || !hammer) throw new Error('缺少炼器物品');
    expect(12 - sellPrice(12, ore, 'lower')).toBeGreaterThan(0);
    expect(90 - sellPrice(90, hammer, 'lower')).toBeGreaterThan(0);
  });

  it('溪边铁砂事件以气力换取玄铁，无免费材料分支', () => {
    const event = world.events.find((def) => def.id === 'ev_ls_iron_sand');
    expect(event).toBeDefined();
    expect(event?.pools).toContain('gather');
    const take = event?.choices.find((choice) => choice.label === '淘洗铁砂');
    expect(take?.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ target: 'g.attrs.qili', op: 'sub' }),
        expect.objectContaining({ target: 'item.item_iron_ore' }),
      ]),
    );
    const leave = event?.choices.find((choice) => choice.label === '转身离开');
    expect(leave?.effects?.some((effect) => effect.target.startsWith('item.'))).toBe(false);
  });
});
