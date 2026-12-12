import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { collectModifiers } from '../src/core/item';
import { buyItem } from '../src/core/shop';
import { createInitialState, type GameState } from '../src/core/state';
import { TECHNIQUE_SLOTS, learnTechnique } from '../src/core/technique';

const world = loadWorld();
const SHOP_NODE = 'node_market';

function base(lingshi = 600): GameState {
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

/** 直接给一本功法书，避免测试依赖坊市货架顺序 */
function withManual(state: GameState, itemId: string): GameState {
  const index = state.nextUid;
  return {
    ...state,
    inventory: [...state.inventory, { uid: `i${index}`, defId: itemId, quality: 'lower', affixes: [] }],
    nextUid: index + 1,
  };
}

describe('功法', () => {
  it('研读功法书后学会功法并消耗书与气力', () => {
    const state = withManual(base(), 'item_manual_qi_flow');
    const result = learnTechnique(state, world, 'i1');

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.state.techniques).toEqual(['tech_qi_flow']);
    expect(result.state.inventory).toHaveLength(0);
    expect(result.state.day).toBeGreaterThan(state.day);
  });

  it('学到的功法进入修正器管道', () => {
    const before = collectModifiers(base(), world);
    const learned = learnTechnique(withManual(base(), 'item_manual_qi_flow'), world, 'i1');
    expect(learned.ok).toBe(true);
    if (!learned.ok) return;

    const after = collectModifiers(learned.state, world);
    expect(after.cultivation).toBeGreaterThan(before.cultivation);
  });

  it('同样的功法不能学两次', () => {
    const learned = learnTechnique(withManual(base(), 'item_manual_qi_flow'), world, 'i1');
    expect(learned.ok).toBe(true);
    if (!learned.ok) return;

    const again = withManual(learned.state, 'item_manual_qi_flow');
    const uid = again.inventory[0]?.uid;
    expect(uid).toBeDefined();
    if (!uid) return;

    expect(learnTechnique(again, world, uid)).toEqual({ ok: false, reason: 'already-learned' });
  });

  it(`最多同时修习 ${TECHNIQUE_SLOTS} 门`, () => {
    let state = base();
    const manuals = [
      'item_manual_qi_flow',
      'item_manual_sword_heart',
      'item_manual_still_water',
      'item_manual_green_wood',
      'item_manual_star_step',
    ];

    for (let i = 0; i < TECHNIQUE_SLOTS; i++) {
      const manual = manuals[i];
      if (!manual) return;
      state = withManual(state, manual);
      const uid = state.inventory[state.inventory.length - 1]?.uid;
      if (!uid) return;
      const result = learnTechnique(state, world, uid);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      state = result.state;
    }

    const extra = withManual(state, 'item_manual_iron_bone');
    const uid = extra.inventory[extra.inventory.length - 1]?.uid;
    if (!uid) return;
    expect(learnTechnique(extra, world, uid)).toEqual({ ok: false, reason: 'no-slot' });
  });

  it('不是功法书的物品不能研读', () => {
    const state = withManual(base(), 'item_qi_grass');
    expect(learnTechnique(state, world, 'i1')).toEqual({ ok: false, reason: 'not-a-manual' });
  });

  it('功法书可在坊市买到', () => {
    const rows = shopRowsOf(SHOP_NODE);
    expect(rows.length).toBeGreaterThan(0);

    const bought = buyItem(base(600), world, SHOP_NODE, rows.findIndex((row) => row.itemId.startsWith('item_manual_')));
    expect(bought.ok).toBe(true);
  });
});

function shopRowsOf(nodeId: string) {
  const stock = world.map.nodes[nodeId]?.shop ?? [];
  return stock.map((entry) => ({ itemId: entry.itemId }));
}
