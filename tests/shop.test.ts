import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { ownedFacilities } from '../src/core/item';
import { buyItem, sellItem, sellPrice, shopRows } from '../src/core/shop';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld();
const SHOP_NODE = 'node_market';

function base(lingshi = 200): GameState {
  return createInitialState({
    seed: 20261211,
    pathId: world.pathId,
    daotuId: 'lianqi',
    startNode: world.startNode,
    knownNodes: [],
    initial: { lingshi },
    now: 0,
  });
}

describe('坊市', () => {
  it('货架按地点给出价格与可负担状态', () => {
    const rows = shopRows(base(200), world, SHOP_NODE);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.price > 0)).toBe(true);
    expect(rows.every((row) => row.affordable)).toBe(true);
  });

  it('买入扣灵石、进图鉴', () => {
    const state = base(200);
    const result = buyItem(state, world, SHOP_NODE, 0);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.state.attrs.lingshi).toBe(200 - result.price);
    expect(result.state.inventory).toHaveLength(1);
    expect(Object.keys(result.state.codex.items).length).toBe(1);
  });

  it('灵石不足时拒绝买入', () => {
    const state = base(1);
    const result = buyItem(state, world, SHOP_NODE, 0);
    expect(result).toEqual({ ok: false, reason: 'not-enough-lingshi' });
  });

  it('卖出移除物品并返还灵石', () => {
    const bought = buyItem(base(200), world, SHOP_NODE, 0);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;

    const item = bought.state.inventory[0];
    expect(item).toBeDefined();
    if (!item) return;

    const sold = sellItem(bought.state, world, SHOP_NODE, item.uid);
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;

    expect(sold.state.inventory).toHaveLength(0);
    expect(sold.state.attrs.lingshi).toBeGreaterThan(bought.state.attrs.lingshi);
  });

  it('卖出价随品质提高', () => {
    const def = world.items.item_qi_grass;
    expect(def).toBeDefined();
    if (!def) return;
    expect(sellPrice(10, def, 'upper')).toBeGreaterThan(sellPrice(10, def, 'lower'));
  });

  it('买下丹炉后即可炼丹，与所在身份无关', () => {
    const state = base(200);
    expect(ownedFacilities(state, world).has('alchemy')).toBe(false);

    const furnaceIndex = shopRows(state, world, SHOP_NODE).findIndex(
      (row) => row.itemId === 'item_alchemy_furnace',
    );
    expect(furnaceIndex).toBeGreaterThanOrEqual(0);

    const bought = buyItem(state, world, SHOP_NODE, furnaceIndex);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;

    expect(ownedFacilities(bought.state, world).has('alchemy')).toBe(true);
  });

  it('没有货架的地点无法交易', () => {
    expect(buyItem(base(200), world, world.startNode, 0)).toEqual({ ok: false, reason: 'no-shop' });
  });
});
