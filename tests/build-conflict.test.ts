import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { resolveConflictChoice } from '../src/core/conflict';
import { buildConflictKitOptions, CONFLICT_KIT_BASE } from '../src/core/conflict-kit';
import {
  initialConflict,
  presentEvent,
  type ConflictState,
  type EventDef,
} from '../src/core/event';
import {
  collectModifiers,
  createInstance,
  equipItem,
  findItem,
  removeItem,
  rollAffixes,
  type AffixDef,
  type ItemDef,
} from '../src/core/item';
import { reforge } from '../src/core/reforge';
import { Rng } from '../src/core/rng';
import { decodeSave, encodeSave } from '../src/core/save';
import {
  resolvePending,
  restorePending,
  type PendingEvent,
} from '../src/core/sim';
import { createInitialState, type GameState } from '../src/core/state';
import type { TechniqueDef } from '../src/core/technique';
import type { World } from '../src/core/world';

const world = loadWorld('sect');

const ARTIFACT: ItemDef = {
  id: 'test_artifact_bell',
  name: '试炼法铃',
  kind: 'artifact',
  description: '测试用法宝。',
  useEffects: [],
  equipModifiers: [{ target: 'breakthrough', value: 0.04 }],
};

const TALISMAN: ItemDef = {
  id: 'test_talisman_fire',
  name: '试火符',
  kind: 'talisman',
  description: '测试用冲突符。',
  useEffects: [{ target: 'g.dandu', op: 'sub', value: 1 }],
  equipModifiers: [],
  conflictAction: {
    label: '扬符定身',
    description: '符火一扬，妖物退避。',
    enemyDamage: { success: 2 },
    skipEnemy: true,
  },
};

const FORMATION: ItemDef = {
  id: 'test_formation_array',
  name: '试阵盘',
  kind: 'formation',
  description: '测试用冲突阵盘。',
  useEffects: [],
  equipModifiers: [],
  formation: { days: 10, modifiers: [{ target: 'cultivation', value: 0.1 }] },
  conflictAction: { label: '引阵锁敌', description: '阵纹一紧。', enemyDamage: { success: 1 }, cooldown: 1 },
};

const PUPPET: ItemDef = {
  id: 'test_puppet_guard',
  name: '试卫傀',
  kind: 'puppet',
  description: '测试用冲突傀儡。',
  useEffects: [],
  equipModifiers: [],
  puppet: {
    allowedNodes: ['node_gate'],
    cycleDays: 5,
    maxDays: 20,
    outputs: [{ itemId: 'item_qi_grass', count: 1 }],
  },
  conflictAction: { label: '傀臂横扫', description: '铁臂自侧击来。', enemyDamage: { success: 2 }, cooldown: 2 },
};

const AFFIX: AffixDef = {
  id: 'test_affix_artifact',
  name: '器灵',
  slot: 'prefix',
  only: ['artifact'],
  group: 'test_artifact_group',
  tiers: [
    {
      tier: 1,
      weight: 10,
      modifiers: [
        { target: 'cultivation', value: 0.08 },
        { target: 'recovery', value: -0.02 },
      ],
    },
  ],
};

const ACTIVE_TECH: TechniqueDef = {
  id: 'test_tech_strike',
  name: '试剑诀',
  description: '测试用主动功法。',
  modifiers: [{ target: 'breakthrough', value: 0.01 }],
  active: {
    label: '催剑一斩',
    description: '剑光一闪。',
    cooldown: 1,
    enemyDamage: { success: 2 },
  },
};

const CONFLICT: EventDef = {
  id: 'test_build_conflict',
  kind: 'conflict',
  title: '试炼妖影',
  pools: ['test'],
  weight: 1,
  text: '石后有妖影伏着。',
  enemy: {
    name: '青背山魈',
    hp: 20,
    intents: [
      {
        label: '扑击',
        text: '它压低身子扑来。',
        threat: 'mid',
        effects: [{ target: 'g.attrs.xianli', op: 'sub', scale: 'max', value: 0.1 }],
      },
      { label: '蓄势', text: '它伏在原地蓄力。', threat: 'low', effects: [] },
    ],
  },
  rounds: 5,
  choices: [
    { label: '强攻', enemyDamage: { success: 2 } },
    { label: '退走', retreat: true },
  ],
};

const TEST_WORLD: World = {
  ...world,
  items: {
    ...world.items,
    [ARTIFACT.id]: ARTIFACT,
    [TALISMAN.id]: TALISMAN,
    [FORMATION.id]: FORMATION,
    [PUPPET.id]: PUPPET,
  },
  /** 夹具隔离：只保留纯 weapon 词条再加测试 artifact 词条，避免真实内容池改变确定性抽样 */
  affixes: [
    ...world.affixes.filter(
      (affix) => affix.id !== AFFIX.id && affix.only.every((kind) => kind === 'weapon'),
    ),
    AFFIX,
  ],
  techniques: [...world.techniques.filter((technique) => technique.id !== ACTIVE_TECH.id), ACTIVE_TECH],
  events: [...world.events.filter((event) => event.id !== CONFLICT.id), CONFLICT],
};

function base(): GameState {
  return createInitialState({
    seed: 31,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: 'node_gate',
    now: 0,
  });
}

function pendingOf(
  state: GameState,
  conflict: ConflictState,
  def: EventDef = CONFLICT,
  testWorld: World = TEST_WORLD,
): PendingEvent {
  return {
    def,
    view: presentEvent(state, def, '青云山门', null, conflict, testWorld),
    remainingDays: 0,
    pools: [],
    cultivation: 0,
    eventChance: 0,
    minGap: 0,
    npcName: null,
    conflict,
  };
}

describe('法宝槽位与词条池扩充（C-018）', () => {
  it('仙器与法宝分占两个装备槽，修正同时生效', () => {
    const start = base();
    const weapon = createInstance(start, 'item_bronze_sword', 'lower', []);
    const artifact = createInstance(weapon.state, ARTIFACT.id, 'upper', [{ id: 'test_affix_artifact', tier: 1 }]);

    const noArtifact = equipItem(artifact.state, TEST_WORLD.items, weapon.item.uid);
    expect(noArtifact.ok).toBe(true);
    if (!noArtifact.ok) return;
    const before = collectModifiers(noArtifact.state, TEST_WORLD);

    const both = equipItem(noArtifact.state, TEST_WORLD.items, artifact.item.uid);
    expect(both.ok).toBe(true);
    if (!both.ok) return;
    expect(both.state.equipment).toEqual({ weapon: weapon.item.uid, artifact: artifact.item.uid });

    const after = collectModifiers(both.state, TEST_WORLD);
    /** 青铜剑 cultivation +0.05；法宝 breakthrough +0.04；器灵词条 cultivation +0.08 / recovery -0.02 */
    expect(after.cultivation - before.cultivation).toBeCloseTo(0.08, 6);
    expect(after.breakthrough - before.breakthrough).toBeCloseTo(0.04, 6);
    expect(after.recovery - before.recovery).toBeCloseTo(-0.02, 6);

    const removed = removeItem(both.state, artifact.item.uid);
    expect(removed.equipment).toEqual({ weapon: weapon.item.uid, artifact: null });
  });

  it('法宝与仙器都可重铸，其他物品不可重铸', () => {
    const withHammer = createInstance(base(), 'item_forging_hammer', 'lower', []);
    const artifact = createInstance(withHammer.state, ARTIFACT.id, 'upper', []);
    const state: GameState = {
      ...artifact.state,
      attrs: { ...artifact.state.attrs, qili: artifact.state.attrs.qiliMax, lingshi: 500 },
    };
    const reforged = reforge(state, TEST_WORLD, artifact.item.uid, null);
    expect(reforged.ok).toBe(true);
    if (reforged.ok) expect(reforged.item.affixes.every((picked) => picked.id === AFFIX.id)).toBe(true);

    const pill = createInstance(state, 'item_qi_pill', 'upper', []);
    expect(reforge(pill.state, TEST_WORLD, pill.item.uid, null)).toEqual({
      ok: false,
      reason: 'not-weapon',
    });
  });

  it('词条池只对声明的适用类型生效（artifact 专属词条不会抽到仙器上）', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const onWeapon = rollAffixes('weapon', 'immortal', TEST_WORLD.affixes, Rng.create(seed));
      expect(onWeapon.some((picked) => picked.id === AFFIX.id)).toBe(false);
    }
    const rolled = rollAffixes('artifact', 'immortal', TEST_WORLD.affixes, Rng.create(3));
    expect(rolled.some((picked) => picked.id === AFFIX.id)).toBe(true);
  });
});

describe('冲突联动：功法主动 / 符箓 / 阵法 / 傀儡（C-018）', () => {
  it('已学主动功法自动出现在冲突选项中，按冷却恢复', () => {
    let state: GameState = { ...base(), techniques: [ACTIVE_TECH.id] };
    let pending: PendingEvent = pendingOf(state, initialConflict(CONFLICT)!, CONFLICT);
    const option = pending.view.choices.find((choice) => choice.source === '功法');
    expect(option).toMatchObject({ label: '催剑一斩', index: CONFLICT_KIT_BASE });
    expect(option?.hint).toContain('冷却 1 回合');

    const first = resolvePending(state, TEST_WORLD, pending, option!.index);
    expect(first.conflict?.outcome).toBe('continue');
    expect(first.conflict?.damage).toBe(2);
    expect(first.conflict?.enemyHp).toBe(18);
    expect(first.pending?.conflict?.cooldowns).toEqual({ [`tech:${ACTIVE_TECH.id}`]: 3 });
    state = first.state;

    /** 第 2 回合技能在冷却中，不显示；第 3 回合恢复 */
    expect(first.pending!.view.choices.some((choice) => choice.source === '功法')).toBe(false);
    const second = resolvePending(state, TEST_WORLD, first.pending!, 0);
    expect(second.conflict?.outcome).toBe('continue');
    expect(second.pending!.view.choices.some((choice) => choice.source === '功法')).toBe(true);
  });

  it('符箓选项消耗一张（优先下品），跳过敌方行动且不按品质放大；用尽后不再出现', () => {
    let state = base();
    const low = createInstance(state, TALISMAN.id, 'lower', []);
    const high = createInstance(low.state, TALISMAN.id, 'upper', []);
    state = high.state;

    const pending = pendingOf(state, initialConflict(CONFLICT)!, CONFLICT);
    const option = pending.view.choices.find((choice) => choice.source === '符箓');
    expect(option).toMatchObject({ label: '扬符定身', index: CONFLICT_KIT_BASE });
    expect(option?.hint).toContain('余 2 张');

    const first = resolvePending(state, TEST_WORLD, pending, option!.index);
    expect(first.conflict?.outcome).toBe('continue');
    expect(first.conflict?.damage).toBe(2);
    expect(first.conflict?.intentLabel).toBeNull();
    expect(first.state.attrs.xianli).toBe(state.attrs.xianli);
    expect(findItem(first.state, low.item.uid)).toBeUndefined();
    expect(findItem(first.state, high.item.uid)).toBeDefined();
    expect(first.pending!.view.choices.find((choice) => choice.source === '符箓')?.hint).toContain('余 1 张');

    const second = resolvePending(first.state, TEST_WORLD, first.pending!, option!.index);
    expect(second.conflict?.damage).toBe(2);
    expect(second.state.inventory.some((item) => item.defId === TALISMAN.id)).toBe(false);
    expect(second.pending!.view.choices.some((choice) => choice.source === '符箓')).toBe(false);
  });

  it('阵法需当前地点生效且不消耗，按冷却恢复；过期或不在该地不可用', () => {
    const state: GameState = {
      ...base(),
      formations: { node_gate: { defId: FORMATION.id, expiresDay: 10 } },
    };
    const pending = pendingOf(state, initialConflict(CONFLICT)!, CONFLICT);
    const option = pending.view.choices.find((choice) => choice.source === '阵法');
    expect(option).toMatchObject({ label: '引阵锁敌', index: CONFLICT_KIT_BASE });

    const first = resolvePending(state, TEST_WORLD, pending, option!.index);
    expect(first.conflict?.damage).toBe(1);
    expect(first.conflict?.intentLabel).not.toBeNull();
    expect(first.state.formations.node_gate?.defId).toBe(FORMATION.id);
    expect(first.state.inventory.some((item) => item.defId === FORMATION.id)).toBe(false);
    expect(first.pending!.view.choices.some((choice) => choice.source === '阵法')).toBe(false);

    const second = resolvePending(first.state, TEST_WORLD, first.pending!, 0);
    expect(second.pending!.view.choices.some((choice) => choice.source === '阵法')).toBe(true);

    /** 过期阵法与异地阵法都不提供选项 */
    const expired = pendingOf(
      { ...base(), formations: { node_gate: { defId: FORMATION.id, expiresDay: 0 } } },
      initialConflict(CONFLICT)!,
      CONFLICT,
    );
    expect(expired.view.choices.some((choice) => choice.source === '阵法')).toBe(false);
    const elsewhere = pendingOf(
      { ...base(), formations: { node_other: { defId: FORMATION.id, expiresDay: 10 } } },
      initialConflict(CONFLICT)!,
      CONFLICT,
    );
    expect(elsewhere.view.choices.some((choice) => choice.source === '阵法')).toBe(false);
  });

  it('傀儡需派驻在当前地点且不消耗，冷却 2 回合', () => {
    const puppetState: GameState = {
      ...base(),
      puppets: {
        node_gate: {
          item: { uid: 'p1', defId: PUPPET.id, quality: 'lower', affixes: [] },
          sinceDay: 0,
          workedDays: 0,
          cycleProgress: 0,
          buffer: {},
        },
      },
    };
    const pending = pendingOf(puppetState, initialConflict(CONFLICT)!, CONFLICT);
    const option = pending.view.choices.find((choice) => choice.source === '傀儡');
    expect(option).toMatchObject({ label: '傀臂横扫', index: CONFLICT_KIT_BASE });

    const first = resolvePending(puppetState, TEST_WORLD, pending, option!.index);
    expect(first.conflict?.damage).toBe(2);
    expect(first.state.puppets.node_gate?.item.defId).toBe(PUPPET.id);
    /** 冷却 2：第 2、3 回合不可用，第 4 回合恢复 */
    expect(first.pending!.view.choices.some((choice) => choice.source === '傀儡')).toBe(false);
    const second = resolvePending(first.state, TEST_WORLD, first.pending!, 0);
    expect(second.pending!.view.choices.some((choice) => choice.source === '傀儡')).toBe(false);
    const third = resolvePending(second.state, TEST_WORLD, second.pending!, 0);
    expect(third.pending!.view.choices.some((choice) => choice.source === '傀儡')).toBe(true);

    const other = pendingOf(
      {
        ...base(),
        puppets: {
          node_other: puppetState.puppets.node_gate!,
        },
      },
      initialConflict(CONFLICT)!,
      CONFLICT,
    );
    expect(other.view.choices.some((choice) => choice.source === '傀儡')).toBe(false);
  });

  it('事件自带选项支持 cooldown：使用后冷却回合内不可选，结算层亦拒绝', () => {
    const def: EventDef = {
      ...CONFLICT,
      choices: [
        { label: '重招', enemyDamage: { success: 1 }, cooldown: 1 },
        { label: '周旋', enemyDamage: { success: 0 } },
        { label: '退走', retreat: true },
      ],
    };
    const state = base();
    const pending = pendingOf(state, initialConflict(def)!, def);
    expect(pending.view.choices.map((choice) => choice.label)).toContain('重招');

    const first = resolvePending(state, TEST_WORLD, pending, 0);
    expect(first.conflict?.outcome).toBe('continue');
    expect(first.pending!.view.choices.map((choice) => choice.label)).not.toContain('重招');
    expect(() =>
      resolveConflictChoice(first.state, def, first.pending!.conflict!, 0, Rng.create(1), TEST_WORLD),
    ).toThrow();

    const second = resolvePending(first.state, TEST_WORLD, first.pending!, 1);
    expect(second.pending!.view.choices.map((choice) => choice.label)).toContain('重招');
  });

  it('冷却随存档写入与恢复，读档后仍受冷却约束', () => {
    const state: GameState = { ...base(), techniques: [ACTIVE_TECH.id] };
    const pending = pendingOf(state, initialConflict(CONFLICT)!, CONFLICT);
    const option = pending.view.choices.find((choice) => choice.source === '功法')!;
    const first = resolvePending(state, TEST_WORLD, pending, option.index);

    const decoded = decodeSave(encodeSave(first.state, 900));
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.state.pendingEvent?.conflict?.cooldowns).toEqual({
      [`tech:${ACTIVE_TECH.id}`]: 3,
    });

    const restored = restorePending(decoded.state, TEST_WORLD);
    expect(restored?.view.choices.some((choice) => choice.source === '功法')).toBe(false);
    expect(buildConflictKitOptions(decoded.state, TEST_WORLD, restored!.conflict!)).toEqual([]);
  });

  it('未学功法 / 无符箓时视图与原事件选项完全一致，且相同状态结果可复现', () => {
    const state = base();
    const conflict = initialConflict(CONFLICT)!;
    const view = presentEvent(state, CONFLICT, '青云山门', null, conflict, TEST_WORLD);
    expect(view.choices.map((choice) => choice.label)).toEqual(['强攻', '退走']);
    expect(view.choices.every((choice) => choice.source === undefined)).toBe(true);

    const withTech: GameState = { ...state, techniques: [ACTIVE_TECH.id] };
    const pending = pendingOf(withTech, initialConflict(CONFLICT)!, CONFLICT);
    const index = pending.view.choices.find((choice) => choice.source === '功法')!.index;
    expect(resolvePending(withTech, TEST_WORLD, pending, index)).toEqual(
      resolvePending(withTech, TEST_WORLD, pending, index),
    );
  });
});
