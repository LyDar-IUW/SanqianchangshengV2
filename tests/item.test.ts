import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { applyEffects } from '../src/core/effects';
import { resolveChoice } from '../src/core/event';
import {
  QUALITY_IDS,
  collectModifiers,
  createInstance,
  equipItem,
  findItem,
  groupInventory,
  qualityCap,
  rollAffixes,
  useItem,
  useItemsBatch,
  type ItemInstance,
} from '../src/core/item';
import { syncQuests, type QuestDef } from '../src/core/quest';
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
    const result = useItem(created.state, world, created.item.uid, Rng.create(2));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.xiuwei).toBeGreaterThan(0);
    expect(findItem(result.state, created.item.uid)).toBeUndefined();
  });

  it('品质越高药力越足', () => {
    const lower = createInstance(base(), 'item_calm_pill', 'lower', []);
    const higher = createInstance(base(), 'item_calm_pill', 'immortal', []);

    const a = useItem(lower.state, world, lower.item.uid, Rng.create(1));
    const b = useItem(higher.state, world, higher.item.uid, Rng.create(1));
    if (!a.ok || !b.ok) throw new Error('应可使用');

    expect(b.state.attrs.xinjing).toBeGreaterThan(a.state.attrs.xinjing);
  });

  it('材料不可使用，丹药不可装备', () => {
    const material = createInstance(base(), 'item_qi_grass', 'lower', []);
    expect(useItem(material.state, world, material.item.uid, Rng.create(1))).toEqual({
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

    const modifiers = collectModifiers(equipped.state, world);
    /** 0.05 炼气道途 + 0.05 青铜剑本身 + 0.06 af_spirit 二级 */
    expect(modifiers.cultivation).toBeCloseTo(0.16, 10);
    expect(modifiers.breakthrough).toBeCloseTo(0.02, 10);
  });

  it('未装备时只有道途修正', () => {
    expect(collectModifiers(base(), world)).toEqual({
      cultivation: 0.05,
      breakthrough: 0,
      recovery: 0,
      yield: 0,
    });
  });

  it('品质枚举顺序固定', () => {
    expect(QUALITY_IDS).toEqual(['lower', 'middle', 'upper', 'supreme', 'immortal']);
  });
});

describe('大道印记', () => {
  it('印记修正计入汇总', () => {
    const modifiers = collectModifiers({ ...base(), marks: ['mark_space'] }, world);
    /** 0.1 来自空间大道，0.05 来自炼气道途 */
    expect(modifiers.cultivation).toBeCloseTo(0.15, 10);
    expect(modifiers.recovery).toBeCloseTo(0.2, 10);
  });

  it('效果目标可领悟印记且不重复', () => {
    const first = applyEffects(base(), [{ target: 'mark.mark_five', op: 'set', value: 1 }], Rng.create(1));
    expect(first.state.marks).toEqual(['mark_five']);

    const second = applyEffects(first.state, [{ target: 'mark.mark_five', op: 'set', value: 1 }], Rng.create(1));
    expect(second.state.marks).toEqual(['mark_five']);
    expect(second.deltas).toHaveLength(0);
  });
});

describe('物品奖励', () => {
  it('事件选项可发放物品并登记图鉴', () => {
    const def = world.events.find((event) => event.id === 'ev_farm_harvest');
    if (!def) throw new Error('缺少事件 ev_farm_harvest');

    const index = def.choices.findIndex((choice) => choice.label === '收割');
    const result = resolveChoice(base(), def, index, Rng.create(1), world);

    expect(result.state.inventory.some((item) => item.defId === 'item_qi_grass')).toBe(true);
    expect(result.state.codex.items.item_qi_grass).toBeDefined();
  });

  it('任务奖励可发放物品', () => {
    /** 用临时任务，避免测试依赖某条会被内容侧增删的剧情任务 */
    const def: QuestDef = {
      id: 'q_test_reward',
      title: '试作',
      summary: '试作',
      tasks: [{ id: 'flag', type: 'flag', flag: 'test_done', count: 1, label: '完成' }],
      rewards: [{ target: 'item.item_qi_grass', op: 'add', value: 1 }],
    };

    const result = syncQuests(
      {
        ...base(),
        flags: { test_done: 1 },
        quests: { q_test_reward: { status: 'active', progress: {} } },
      },
      [def],
      { kind: 'none' },
      world,
    );

    expect(result.completed.map((quest) => quest.id)).toEqual(['q_test_reward']);
    expect(result.state.inventory.some((item) => item.defId === 'item_qi_grass')).toBe(true);
  });
});

describe('行囊合并展示与批量使用（真机反馈热修）', () => {
  const inst = (uid: string, defId: string, quality: ItemInstance['quality'], affixes: ItemInstance['affixes'] = []): ItemInstance => ({
    uid,
    defId,
    quality,
    affixes,
  });

  it('同种同品质丹药与材料合并计数，不同品质与带词条装备分开', () => {
    const items: ItemInstance[] = [
      inst('a1', 'item_qi_pill', 'lower'),
      inst('a2', 'item_qi_pill', 'lower'),
      inst('b1', 'item_qi_pill', 'middle'),
      inst('c1', 'item_qi_grass', 'lower'),
      inst('c2', 'item_qi_grass', 'middle'), // 材料不按品质拆行
      inst('w1', 'item_alchemy_furnace', 'lower'),
      inst('s1', 'item_qi_sword', 'lower', [{ id: 'af_spirit', tier: 1 }]),
    ];
    const groups = groupInventory(items, world.items);
    const byKey = new Map(groups.map((g) => [g.key, g.count]));
    expect(byKey.get('use:item_qi_pill:lower')).toBe(2);
    expect(byKey.get('use:item_qi_pill:middle')).toBe(1);
    expect(byKey.get('mat:item_qi_grass')).toBe(2);
    expect(groups.filter((g) => g.key.startsWith('uid:'))).toHaveLength(2);
  });

  it('useItemsBatch 逐颗走正式 useItem 通道：扣库存、累丹毒、药性递减', () => {
    const uids = ['p1', 'p2', 'p3'];
    const state = { ...base(), inventory: uids.map((uid) => inst(uid, 'item_qi_pill', 'lower')) };
    const result = useItemsBatch(state, world, uids, Rng.create(5));
    expect(result.usedCount).toBe(3);
    expect(result.failedCount).toBe(0);
    expect(result.state.inventory).toHaveLength(0);
    expect(result.state.dandu).toBeGreaterThan(0);
    expect(result.state.pillStreak).toEqual({ defId: 'item_qi_pill', count: 3 });
    expect(state.inventory).toHaveLength(3); // 不改传入 state
  });
});
