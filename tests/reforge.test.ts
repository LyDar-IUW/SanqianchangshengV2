import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import {
  AFFIX_SLOTS,
  collectModifiers,
  createInstance,
  equipItem,
  type AffixDef,
  type QualityId,
} from '../src/core/item';
import { reforge, reforgeCost } from '../src/core/reforge';
import { decodeSave, encodeSave } from '../src/core/save';
import { createInitialState, type GameState } from '../src/core/state';
import type { World } from '../src/core/world';

const baseWorld = loadWorld('sect');

/** 补几条构筑向测试词条：覆盖恢复 / 百艺产出 / 带负修正的取舍，且分组互不冲突 */
const extraAffixes: AffixDef[] = [
  {
    id: 'af_test_guard',
    name: '凝神',
    slot: 'prefix',
    only: ['weapon'],
    group: 'guard',
    tiers: [{ tier: 1, weight: 50, modifiers: [{ target: 'recovery', value: 0.05 }] }],
  },
  {
    id: 'af_test_reckless',
    name: '孤注',
    slot: 'prefix',
    only: ['weapon'],
    group: 'reckless',
    tiers: [
      {
        tier: 1,
        weight: 50,
        modifiers: [
          { target: 'cultivation', value: 0.1 },
          { target: 'breakthrough', value: -0.03 },
        ],
      },
    ],
  },
  {
    id: 'af_test_craft',
    name: '养器',
    slot: 'suffix',
    only: ['weapon'],
    group: 'craft',
    tiers: [{ tier: 1, weight: 50, modifiers: [{ target: 'yield', value: 0.06 }] }],
  },
  {
    id: 'af_test_greed',
    name: '贪工',
    slot: 'suffix',
    only: ['weapon'],
    group: 'greed',
    tiers: [
      {
        tier: 1,
        weight: 50,
        modifiers: [
          { target: 'yield', value: 0.1 },
          { target: 'recovery', value: -0.04 },
        ],
      },
    ],
  },
];

const world: World = { ...baseWorld, affixes: [...baseWorld.affixes, ...extraAffixes] };

function weaponState(
  quality: QualityId,
  affixes: { id: string; tier: number }[] = [],
  options: { location?: string; lingshi?: number; qili?: number; seed?: number } = {},
): { state: GameState; uid: string } {
  let state = createInitialState({
    seed: options.seed ?? 11,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: options.location ?? 'node_market',
    knownNodes: [],
    initial: { lingshi: options.lingshi ?? 1000 },
    now: 0,
  });
  if (options.qili !== undefined) state = { ...state, attrs: { ...state.attrs, qili: options.qili } };
  const created = createInstance(state, 'item_qingfeng_sword', quality, affixes);
  return { state: created.state, uid: created.item.uid };
}

describe('重铸词条（C-014）', () => {
  it('重铸费用按品质槽位与是否封印计算', () => {
    expect(reforgeCost('lower', false)).toBeNull();
    expect(reforgeCost('middle', false)).toEqual({ lingshi: 18, qili: 3, days: 2 });
    expect(reforgeCost('middle', true)).toBeNull();
    expect(reforgeCost('upper', false)).toEqual({ lingshi: 26, qili: 4, days: 3 });
    expect(reforgeCost('upper', true)).toEqual({ lingshi: 18, qili: 3, days: 2 });
    expect(reforgeCost('immortal', true)).toEqual({ lingshi: 34, qili: 5, days: 4 });
  });

  it('拒绝不存在的物品、非法部位、无槽位、无设施与资源不足', () => {
    const { state, uid } = weaponState('upper');
    expect(reforge(state, world, 'missing')).toEqual({ ok: false, reason: 'not-found' });

    const ore = createInstance(state, 'item_iron_ore', 'lower', []).state;
    expect(reforge(ore, world, ore.inventory[ore.inventory.length - 1]!.uid)).toEqual({
      ok: false,
      reason: 'not-weapon',
    });

    const lower = weaponState('lower');
    expect(reforge(lower.state, world, lower.uid)).toEqual({
      ok: false,
      reason: 'no-affix-slots',
    });

    const noFacility = weaponState('upper', [], { location: 'node_gate' });
    expect(reforge(noFacility.state, world, noFacility.uid)).toEqual({
      ok: false,
      reason: 'missing-facility',
    });

    const poor = weaponState('upper', [], { lingshi: 0 });
    expect(reforge(poor.state, world, poor.uid)).toEqual({
      ok: false,
      reason: 'not-enough-lingshi',
    });

    const tired = weaponState('upper', [], { qili: 0 });
    expect(reforge(tired.state, world, tired.uid)).toEqual({ ok: false, reason: 'not-enough-qili' });

    const invalidSeal = weaponState('upper', [], {});
    expect(reforge(invalidSeal.state, world, invalidSeal.uid, 0)).toEqual({
      ok: false,
      reason: 'invalid-seal',
    });

    const middle = weaponState('middle', [{ id: 'af_spirit', tier: 1 }]);
    expect(reforge(middle.state, world, middle.uid, 0)).toEqual({
      ok: false,
      reason: 'invalid-seal',
    });
    expect(uid).toBeTruthy();
  });

  it('全部重铸：按槽位上限补齐并遵守同组互斥，扣除灵石与天数', () => {
    const { state, uid } = weaponState('upper');
    const result = reforge(state, world, uid);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.sealed).toBeNull();
    expect(result.item.uid).toBe(uid);
    expect(result.item.defId).toBe('item_qingfeng_sword');
    expect(result.item.quality).toBe('upper');
    expect(result.item.affixes).toHaveLength(2);
    expect(result.rerolled).toHaveLength(2);

    const slots = result.item.affixes.map(
      (picked) => world.affixes.find((affix) => affix.id === picked.id)?.slot,
    );
    expect(slots.sort()).toEqual(['prefix', 'suffix']);
    const groups = result.item.affixes.map(
      (picked) => world.affixes.find((affix) => affix.id === picked.id)?.group,
    );
    expect(new Set(groups).size).toBe(groups.length);

    expect(result.cost).toEqual({ lingshi: 26, qili: 4, days: 3 });
    expect(result.state.attrs.lingshi).toBe(state.attrs.lingshi - 26);
    expect(result.state.day).toBe(state.day + 3);

    /** 新词条登记进图鉴 */
    const codexAffixes = result.state.codex.items.item_qingfeng_sword?.affixes ?? [];
    for (const picked of result.item.affixes) expect(codexAffixes).toContain(picked.id);
  });

  it('封印一条后保留该词条，只重铸其余槽位', () => {
    const original = [
      { id: 'af_test_reckless', tier: 1 },
      { id: 'af_test_craft', tier: 1 },
    ];
    const { state, uid } = weaponState('upper', original);
    const result = reforge(state, world, uid, 0);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.sealed).toEqual(original[0]);
    expect(result.item.affixes[0]).toEqual(original[0]);
    expect(result.rerolled).toHaveLength(1);
    expect(result.cost).toEqual({ lingshi: 18, qili: 3, days: 2 });
    expect(result.state.attrs.lingshi).toBe(state.attrs.lingshi - 18);
    expect(result.state.day).toBe(state.day + 2);

    const rerolledDef = world.affixes.find((affix) => affix.id === result.item.affixes[1]?.id);
    expect(rerolledDef?.slot).toBe('suffix');
    expect(rerolledDef?.group).not.toBe('reckless');
  });

  it('相同状态与种子重铸结果可复现，且抵御旧档往返', () => {
    const { state, uid } = weaponState('upper', [], { seed: 23 });
    const first = reforge(state, world, uid, null);
    const second = reforge(state, world, uid, null);
    expect(first).toEqual(second);
    if (!first.ok) return;

    const decoded = decodeSave(encodeSave(first.state, 500));
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    const stored = decoded.state.inventory.find((item) => item.uid === uid);
    expect(stored?.affixes).toEqual(first.item.affixes);
  });

  it('词条负修正作为取舍生效，正负修正同时计入装备修正', () => {
    const withAffix = weaponState('upper', [{ id: 'af_test_reckless', tier: 1 }]);
    const weaponUid = withAffix.uid;
    const equipped = equipItem(withAffix.state, world.items, weaponUid);
    if (!equipped.ok) throw new Error('应可装备');
    const modified = collectModifiers(equipped.state, world);

    const plain = weaponState('upper', []);
    const plainEquipped = equipItem(plain.state, world.items, plain.uid);
    if (!plainEquipped.ok) throw new Error('应可装备');
    const base = collectModifiers(plainEquipped.state, world);

    expect(modified.cultivation - base.cultivation).toBeCloseTo(0.1, 5);
    expect(modified.breakthrough - base.breakthrough).toBeCloseTo(-0.03, 5);
  });

  it('多组随机种子下始终满足槽位上限与同组互斥', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { state, uid } = weaponState('immortal', [], { seed });
      const result = reforge(state, world, uid);
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(result.item.affixes.length).toBeLessThanOrEqual(
        AFFIX_SLOTS.immortal.prefix + AFFIX_SLOTS.immortal.suffix,
      );
      const groups = result.item.affixes.map(
        (picked) => world.affixes.find((affix) => affix.id === picked.id)?.group,
      );
      expect(new Set(groups).size).toBe(groups.length);
    }
  });
});
