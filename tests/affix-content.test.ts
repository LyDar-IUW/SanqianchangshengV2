import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import {
  collectModifiers,
  createInstance,
  equipItem,
  rollAffixes,
} from '../src/core/item';
import { reforge } from '../src/core/reforge';
import { Rng } from '../src/core/rng';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld('sect');

function stateWithWeapon(
  quality: 'upper' | 'supreme' | 'immortal',
  affixes: { id: string; tier: number }[] = [],
): { state: GameState; uid: string } {
  let state = createInitialState({
    seed: 20261219,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: 'node_market',
    knownNodes: [],
    initial: { lingshi: 1000 },
    now: 0,
  });
  state = { ...state, attrs: { ...state.attrs, qili: state.attrs.qiliMax } };
  const created = createInstance(state, 'item_qingfeng_sword', quality, affixes);
  return { state: created.state, uid: created.item.uid };
}

describe('M3-4b 灵山武器构筑词条内容', () => {
  it('旧七条保留且新增构筑词条，只作用于仙器或法宝并覆盖四类修正器', () => {
    const ids = world.affixes.map((affix) => affix.id);
    const legacyIds = ['af_spirit', 'af_steady', 'af_clear', 'af_origin', 'af_artisan', 'af_greed', 'af_plain'];
    expect(ids).toEqual(expect.arrayContaining(legacyIds));
    /** C-018 扩充：新增 2–4 条构筑向词条（weapon / artifact） */
    expect(ids).toEqual(expect.arrayContaining(['af_temper', 'af_ward', 'af_echo', 'af_radiant']));
    expect(world.affixes.every((affix) => affix.only.every((kind) => kind === 'weapon' || kind === 'artifact'))).toBe(true);
    for (const id of legacyIds) {
      expect(world.affixes.find((affix) => affix.id === id)?.only).toContain('weapon');
    }

    const targets = new Set(
      world.affixes.flatMap((affix) => affix.tiers.flatMap((tier) => tier.modifiers.map((m) => m.target))),
    );
    expect([...targets].sort()).toEqual(['breakthrough', 'cultivation', 'recovery', 'yield']);
  });

  it('取舍词条带负修正，互斥关系通过同组实现', () => {
    const greed = world.affixes.find((affix) => affix.id === 'af_greed');
    const plain = world.affixes.find((affix) => affix.id === 'af_plain');
    const spirit = world.affixes.find((affix) => affix.id === 'af_spirit');
    const steady = world.affixes.find((affix) => affix.id === 'af_steady');
    expect(greed?.group).toBe(spirit?.group);
    expect(plain?.group).toBe(steady?.group);
    expect(
      greed?.tiers.some((tier) => tier.modifiers.some((m) => m.target === 'breakthrough' && m.value < 0)),
    ).toBe(true);
    expect(
      plain?.tiers.some((tier) => tier.modifiers.some((m) => m.target === 'cultivation' && m.value < 0)),
    ).toBe(true);
  });

  it('随机抽词条覆盖前后缀且同组互斥', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 120; seed++) {
      const picked = rollAffixes('weapon', 'immortal', world.affixes, Rng.create(seed));
      expect(picked.length).toBeGreaterThan(0);
      const defs = picked.map((entry) => world.affixes.find((affix) => affix.id === entry.id));
      expect(defs.every((affix) => affix !== undefined)).toBe(true);
      const groups = defs.map((affix) => affix?.group);
      expect(new Set(groups).size).toBe(groups.length);
      const prefixes = defs.filter((affix) => affix?.slot === 'prefix').length;
      const suffixes = defs.filter((affix) => affix?.slot === 'suffix').length;
      expect(prefixes).toBeLessThanOrEqual(2);
      expect(suffixes).toBeLessThanOrEqual(2);
      for (const entry of picked) seen.add(entry.id);
    }
    expect(seen.size).toBeGreaterThanOrEqual(6);
  });

  it('贪功与守拙的取舍修正会同时进入装备修正汇总', () => {
    const { state, uid } = stateWithWeapon('upper', [
      { id: 'af_greed', tier: 1 },
      { id: 'af_artisan', tier: 1 },
      { id: 'af_plain', tier: 1 },
    ]);
    const equipped = equipItem(state, world.items, uid);
    if (!equipped.ok) throw new Error('应可装备');
    const mods = collectModifiers(equipped.state, world);

    const plainState = stateWithWeapon('upper', []);
    const plainEquipped = equipItem(plainState.state, world.items, plainState.uid);
    if (!plainEquipped.ok) throw new Error('应可装备');
    const base = collectModifiers(plainEquipped.state, world);

    /** 贪功 cultivation +0.12 / breakthrough -0.03；守拙 breakthrough +0.07 / cultivation -0.04；养器 yield +0.03 */
    expect(mods.cultivation - base.cultivation).toBeCloseTo(0.12 - 0.04, 5);
    expect(mods.breakthrough - base.breakthrough).toBeCloseTo(-0.03 + 0.07, 5);
    expect(mods.yield - base.yield).toBeCloseTo(0.03, 5);
  });

  it('重铸可封印贪功并重铸其余槽位', () => {
    const { state, uid } = stateWithWeapon('upper', [
      { id: 'af_greed', tier: 1 },
      { id: 'af_artisan', tier: 1 },
    ]);
    const result = reforge(state, world, uid, 0);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.item.affixes[0]).toEqual({ id: 'af_greed', tier: 1 });
    expect(result.item.affixes).toHaveLength(2);
    const rerolledDef = world.affixes.find((affix) => affix.id === result.item.affixes[1]?.id);
    expect(rerolledDef?.slot).toBe('suffix');
    expect(result.cost).toEqual({ lingshi: 18, qili: 3, days: 2 });
  });
});
