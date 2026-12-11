import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import {
  QUALITY_IDS,
  collectModifiers,
  createInstance,
  equipItem,
  findItem,
  qualityCap,
  rollAffixes,
  useItem,
} from '../src/core/item';
import { Rng } from '../src/core/rng';
import { createInitialState } from '../src/core/state';

const world = loadWorld();

function base() {
  return createInitialState({
    seed: 17,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: 'node_gate',
    now: 0,
  });
}

describe('品质', () => {
  it('品质上限随境界开放', () => {
    expect(qualityCap(0)).toBe('lower');
    expect(qualityCap(3)).toBe('lower');
    expect(qualityCap(4)).toBe('middle');
    expect(qualityCap(8)).toBe('upper');
    expect(qualityCap(16)).toBe('supreme');
    expect(qualityCap(28)).toBe('immortal');
  });

  it('下品不带词条，仙品最多四条', () => {
    const rng = Rng.create(1);
    expect(rollAffixes('weapon', 'lower', world.affixes, rng)).toHaveLength(0);

    for (let seed = 1; seed <= 30; seed++) {
      const picked = rollAffixes('weapon', 'immortal', world.affixes, Rng.create(seed));
      expect(picked.length).toBeLessThanOrEqual(4);
    }
  });

  it('同组词条互斥', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const picked = rollAffixes('weapon', 'immortal', world.affixes, Rng.create(seed));
      const groups = picked.map((entry) => world.affixes.find((affix) => affix.id === entry.id)?.group);
      expect(new Set(groups).size).toBe(groups.length);
    }
  });

  it('词条只出现在适用类型上', () => {
    const picked = rollAffixes('pill', 'immortal', world.affixes, Rng.create(3));
    expect(picked).toHaveLength(0);
  });
});

describe('行囊', () => {
  it('使用丹药按品质放大效果并消耗物品', () => {
    const start = base();
    const created = createInstance(start, 'item_qi_pill', 'upper', []);
    const result = useItem(created.state, world.items, created.item.uid, Rng.create(2));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.xiuwei).toBeGreaterThan(0);
    expect(findItem(result.state, created.item.uid)).toBeUndefined();
  });

  it('品质越高药力越足', () => {
    const lower = createInstance(base(), 'item_calm_pill', 'lower', []);
    const higher = createInstance(base(), 'item_calm_pill', 'immortal', []);

    const a = useItem(lower.state, world.items, lower.item.uid, Rng.create(1));
    const b = useItem(higher.state, world.items, higher.item.uid, Rng.create(1));
    if (!a.ok || !b.ok) throw new Error('应可使用');

    expect(b.state.attrs.xinjing).toBeGreaterThan(a.state.attrs.xinjing);
  });

  it('材料不可使用，丹药不可装备', () => {
    const material = createInstance(base(), 'item_qi_grass', 'lower', []);
    expect(useItem(material.state, world.items, material.item.uid, Rng.create(1))).toEqual({
      ok: false,
      reason: 'not-usable',
    });

    const pill = createInstance(base(), 'item_qi_pill', 'lower', []);
    expect(equipItem(pill.state, world.items, pill.item.uid)).toEqual({
      ok: false,
      reason: 'not-equippable',
    });
  });

  it('装备仙器后汇总修正', () => {
    const created = createInstance(base(), 'item_bronze_sword', 'upper', [
      { id: 'af_spirit', tier: 2 },
      { id: 'af_steady', tier: 1 },
    ]);
    const equipped = equipItem(created.state, world.items, created.item.uid);
    expect(equipped.ok).toBe(true);
    if (!equipped.ok) return;

    const modifiers = collectModifiers(equipped.state, world.items, world.affixes);
    expect(modifiers.cultivation).toBeCloseTo(0.05 + 0.06, 10);
    expect(modifiers.breakthrough).toBeCloseTo(0.02, 10);
  });

  it('未装备时没有修正', () => {
    expect(collectModifiers(base(), world.items, world.affixes)).toEqual({
      cultivation: 0,
      breakthrough: 0,
    });
  });

  it('品质枚举顺序固定', () => {
    expect(QUALITY_IDS).toEqual(['lower', 'middle', 'upper', 'supreme', 'immortal']);
  });
});
