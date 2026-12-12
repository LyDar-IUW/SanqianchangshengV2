import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { HEAT_EFFECT, craft, craftChance } from '../src/core/art';
import { createInstance } from '../src/core/item';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld();
const RECIPE = 'rc_qi_pill';

function stocked(): GameState {
  let state = createInitialState({
    seed: 20261211,
    pathId: world.pathId,
    daotuId: 'lianqi',
    startNode: world.startNode,
    knownNodes: [],
    now: 0,
  });
  state = { ...state, attrs: { ...state.attrs, qili: state.attrs.qiliMax } };

  for (let i = 0; i < 6; i++) {
    state = createInstance(state, 'item_qi_grass', 'lower', []).state;
  }
  return state;
}

describe('火候', () => {
  it('文火成功率最高，武火最低', () => {
    const state = stocked();
    const recipe = world.recipes.find((candidate) => candidate.id === RECIPE);
    expect(recipe).toBeDefined();
    if (!recipe) return;

    const wen = craftChance(state, world, recipe, 'wen');
    const zhong = craftChance(state, world, recipe, 'zhong');
    const wu = craftChance(state, world, recipe, 'wu');

    expect(wen).toBeGreaterThan(zhong);
    expect(zhong).toBeGreaterThan(wu);
  });

  it('成功率始终被夹在 5%–95% 之间', () => {
    const state = stocked();
    const recipe = world.recipes.find((candidate) => candidate.id === RECIPE);
    if (!recipe) return;

    for (const heat of ['wen', 'zhong', 'wu'] as const) {
      const chance = craftChance(state, world, recipe, heat);
      expect(chance).toBeGreaterThanOrEqual(0.05);
      expect(chance).toBeLessThanOrEqual(0.95);
    }
  });

  it('武火急炼会积丹毒，文火不会', () => {
    const wu = craft(stocked(), world, RECIPE, 'wu');
    expect(wu.ok).toBe(true);
    if (!wu.ok) return;
    expect(wu.state.dandu).toBe(HEAT_EFFECT.wu.dandu);

    const wen = craft(stocked(), world, RECIPE, 'wen');
    expect(wen.ok).toBe(true);
    if (!wen.ok) return;
    expect(wen.state.dandu).toBe(0);
  });

  it('默认火候与显式中火结果一致', () => {
    const a = craft(stocked(), world, RECIPE);
    const b = craft(stocked(), world, RECIPE, 'zhong');
    expect(a.ok).toBe(b.ok);
    if (!a.ok || !b.ok) return;

    expect(a.success).toBe(b.success);
    expect(a.state.dandu).toBe(b.state.dandu);
  });

  it('火候不改变材料与气力的消耗', () => {
    const base = stocked();
    const wu = craft(base, world, RECIPE, 'wu');
    expect(wu.ok).toBe(true);
    if (!wu.ok) return;

    const recipe = world.recipes.find((candidate) => candidate.id === RECIPE);
    if (!recipe) return;

    expect(wu.state.inventory.filter((item) => item.defId === 'item_qi_grass')).toHaveLength(
      base.inventory.length - (recipe.inputs[0]?.count ?? 0),
    );
    expect(wu.state.day).toBeGreaterThan(base.day);
  });
});
