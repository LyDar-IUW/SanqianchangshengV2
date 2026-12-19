import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { craft } from '../src/core/art';
import { activeFormation, deployFormation } from '../src/core/formations';
import { collectModifiers, createInstance, useItem } from '../src/core/item';
import { Rng } from '../src/core/rng';
import { sellPrice } from '../src/core/shop';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld('sect');
const library = world.map.nodes.node_library;
const peak = world.map.nodes.node_peak;
const gate = world.map.nodes.node_gate;
if (!library || !peak || !gate) throw new Error('灵山缺少藏经阁 / 主峰 / 山门');

function base(location = 'node_library', seed = 31): GameState {
  return createInitialState({
    seed,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: location,
    knownNodes: ['node_gate', 'node_library', 'node_peak'],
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

function craftUntilSuccess(state: GameState, recipeId: string) {
  let result = craft(state, world, recipeId);
  for (let seed = 1; seed <= 60 && result.ok && !result.success; seed++) {
    result = craft({ ...state, rng: { seed, streams: {} } }, world, recipeId);
  }
  return result;
}

describe('M3-4c 灵山符箓与阵法样板内容', () => {
  it('灵山具备符箓 / 阵法百艺、物品、配方与对应设施', () => {
    expect(world.arts.find((art) => art.id === 'talisman')?.name).toBe('符箓');
    expect(world.arts.find((art) => art.id === 'formation')?.name).toBe('阵法');

    expect(library.facilities).toContain('talisman');
    expect(peak.facilities).toContain('formation');
    expect(gate.facilities).not.toContain('talisman');
    expect(gate.facilities).not.toContain('formation');

    expect(world.items.item_clearmind_talisman?.kind).toBe('talisman');
    expect(world.items.item_calm_talisman?.kind).toBe('talisman');
    expect(world.items.item_gather_array?.kind).toBe('formation');
    expect(world.items.item_gather_array?.formation).toEqual({
      days: 30,
      modifiers: [{ target: 'cultivation', value: 0.12 }],
    });

    expect(world.recipes.find((recipe) => recipe.id === 'rc_clearmind_talisman')?.artId).toBe(
      'talisman',
    );
    expect(world.recipes.find((recipe) => recipe.id === 'rc_calm_talisman')?.artId).toBe('talisman');
    expect(world.recipes.find((recipe) => recipe.id === 'rc_gather_array')?.artId).toBe(
      'formation',
    );
  });

  it('藏经阁可制净心符，低品清 8 丹毒、上品按 3 倍清毒，且不积丹毒不触药性', () => {
    const start = withItems({ ...base('node_library'), dandu: 20 }, [['item_qi_grass', 1]]);
    const crafted = craftUntilSuccess(start, 'rc_clearmind_talisman');
    if (!crafted.ok || !crafted.item) throw new Error('应能制出净心符');
    expect(crafted.item.defId).toBe('item_clearmind_talisman');

    const prepared: GameState = { ...crafted.state, dandu: 20 };
    const used = useItem(prepared, world, crafted.item.uid, Rng.create(1));
    expect(used.ok).toBe(true);
    if (!used.ok) return;
    expect(used.state.dandu).toBe(12);
    expect(used.state.pillStreak).toEqual(prepared.pillStreak);
    expect(used.state.inventory).toHaveLength(0);
    expect(used.deltas).toContainEqual({ target: 'g.dandu', before: 20, after: 12 });

    const upperState = withItems(base('node_library'), [['item_clearmind_talisman', 1]]);
    const upper = createInstance({ ...base('node_library'), dandu: 30 }, 'item_clearmind_talisman', 'upper', []).state;
    const upperUid = upper.inventory[0]!.uid;
    const upperUsed = useItem(upper, world, upperUid, Rng.create(1));
    expect(upperUsed.ok).toBe(true);
    if (upperUsed.ok) expect(upperUsed.state.dandu).toBe(6);
    expect(upperState.inventory).toHaveLength(1);
  });

  it('藏经阁可制凝神符，使用后提升心境且不增丹毒', () => {
    const start = withItems({ ...base('node_library'), attrs: { ...base().attrs, xinjing: 50 } }, [
      ['item_qi_grass', 2],
    ]);
    const crafted = craftUntilSuccess(start, 'rc_calm_talisman');
    if (!crafted.ok || !crafted.item) throw new Error('应能制出凝神符');
    expect(crafted.item.defId).toBe('item_calm_talisman');

    const used = useItem(crafted.state, world, crafted.item.uid, Rng.create(1));
    expect(used.ok).toBe(true);
    if (!used.ok) return;
    expect(used.state.attrs.xinjing).toBe(52);
    expect(used.state.dandu).toBe(crafted.state.dandu);
    expect(used.state.pillStreak).toEqual(crafted.state.pillStreak);
  });

  it('主峰可制聚灵阵盘，布置后仅主峰获得修炼 +12%，离开或到期失效', () => {
    const start = withItems(base('node_peak'), [
      ['item_iron_ore', 1],
      ['item_qi_grass', 2],
    ]);
    const crafted = craftUntilSuccess(start, 'rc_gather_array');
    if (!crafted.ok || !crafted.item) throw new Error('应能制出聚灵阵盘');
    expect(crafted.item.defId).toBe('item_gather_array');

    const baseMods = collectModifiers(crafted.state, world);
    const deployed = deployFormation(crafted.state, world, crafted.item.uid);
    expect(deployed.ok).toBe(true);
    if (!deployed.ok) return;

    expect(deployed.state.inventory).toHaveLength(0);
    expect(deployed.state.formations.node_peak).toEqual({
      defId: 'item_gather_array',
      expiresDay: deployed.state.day + 30,
    });
    expect(activeFormation(deployed.state, world)?.remainingDays).toBe(30);
    expect(collectModifiers(deployed.state, world).cultivation - baseMods.cultivation).toBeCloseTo(
      0.12,
      5,
    );

    /** 离开主峰不生效；到期后失效 */
    const elsewhere = { ...deployed.state, location: 'node_library' };
    expect(collectModifiers(elsewhere, world).cultivation).toBeCloseTo(baseMods.cultivation, 5);
    const expired = { ...deployed.state, day: deployed.state.day + 30 };
    expect(activeFormation(expired, world)).toBeNull();
    expect(collectModifiers(expired, world).cultivation).toBeCloseTo(baseMods.cultivation, 5);
  });

  it('山门没有符箓 / 阵法设施时不能制作，符箓与阵盘卖出不增资', () => {
    const atGate = withItems(base('node_gate'), [
      ['item_qi_grass', 2],
      ['item_iron_ore', 1],
    ]);
    expect(craft(atGate, world, 'rc_clearmind_talisman')).toEqual({
      ok: false,
      reason: 'missing-facility',
    });
    expect(craft(atGate, world, 'rc_calm_talisman')).toEqual({
      ok: false,
      reason: 'missing-facility',
    });
    expect(craft(atGate, world, 'rc_gather_array')).toEqual({
      ok: false,
      reason: 'missing-facility',
    });

    const talisman = world.items.item_clearmind_talisman!;
    const array = world.items.item_gather_array!;
    expect(sellPrice(10, talisman, 'lower')).toBeLessThan(10);
    expect(sellPrice(20, array, 'lower')).toBeLessThan(20);
  });
});
