import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { resolveConflictChoice } from '../src/core/conflict';
import {
  EventDefSchema,
  initialConflict,
  lethalLevel,
  presentEvent,
  type EventDef,
} from '../src/core/event';
import { Rng } from '../src/core/rng';
import { decodeSave, encodeSave } from '../src/core/save';
import {
  resolvePending,
  restorePending,
  type PendingEvent,
} from '../src/core/sim';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld('sect');

const BASE_DEF: EventDef = {
  id: 'test_strategy_conflict',
  kind: 'conflict',
  title: '试炼妖影',
  pools: ['test'],
  weight: 1,
  text: '石后有妖影伏着，呼吸一下一下。',
  enemy: {
    name: '青背山魈',
    hp: 5,
    intents: [
      {
        label: '扑击',
        text: '它压低身子扑来。',
        threat: 'mid',
        effects: [
          {
            target: 'g.attrs.xianli',
            op: 'sub',
            scale: 'max',
            value: { min: 0.1, max: 0.2 },
          },
        ],
      },
      { label: '蓄势', text: '它伏在原地，似在蓄力。', threat: 'high', effects: [] },
    ],
  },
  rounds: 3,
  victory: [
    { target: 'flag.test_beast_slain', op: 'set', value: 1 },
    { target: 'g.xiuwei', op: 'add', value: 30 },
  ],
  timeout: [{ target: 'g.attrs.xinjing', op: 'sub', value: 2 }],
  choices: [
    {
      label: '强攻',
      check: { attr: 'qili', dc: 50 },
      risk: 'mid',
      enemyDamage: { success: 2, failure: 0 },
      cost: [{ target: 'g.attrs.qili', op: 'sub', value: 2 }],
      failure: [{ target: 'g.attrs.xianli', op: 'sub', value: 5 }],
    },
    {
      label: '丹粉迷目',
      cond: 'g.daotu == "dandu" || art.alchemy >= 2',
      risk: 'low',
      once: true,
      skipEnemy: true,
      enemyDamage: { success: 3 },
      effects: [],
    },
    {
      label: '退走',
      retreat: true,
      risk: 'low',
      effects: [{ target: 'g.attrs.xinjing', op: 'sub', value: 1 }],
    },
  ],
};

function defWith(enemyHp: number, rounds = 3): EventDef {
  return { ...BASE_DEF, enemy: { ...BASE_DEF.enemy!, hp: enemyHp }, rounds };
}

function base(daotuId = 'lianqi'): GameState {
  return createInitialState({
    seed: 29,
    pathId: 'sect',
    daotuId,
    startNode: 'node_gate',
    now: 0,
  });
}

function pendingOf(state: GameState, def: EventDef, remainingDays = 0): PendingEvent {
  const conflict = initialConflict(def);
  return {
    def,
    view: presentEvent(state, def, '青云山门', null, conflict),
    remainingDays,
    pools: [],
    cultivation: 0,
    eventChance: 0,
    minGap: 0,
    npcName: null,
    conflict,
  };
}

describe('多回合冲突展示（C-012）', () => {
  it('展示敌方气血、回合、当前意图与下一回合预告', () => {
    const def = defWith(5);
    const state = base();
    const conflict = initialConflict(def);
    const view = presentEvent(state, def, '青云山门', null, conflict);

    expect(view.conflict).toMatchObject({
      enemyName: '青背山魈',
      hp: 5,
      maxHp: 5,
      round: 1,
      rounds: 3,
    });
    expect(view.conflict?.intent).toMatchObject({ label: '扑击', threat: 'mid', lethal: 'none' });
    expect(view.conflict?.nextIntent).toEqual({ label: '蓄势', threat: 'high' });

    const attack = view.choices[0];
    expect(attack).toMatchObject({
      label: '强攻',
      risk: 'mid',
      retreat: false,
      lethal: 'none',
      enemyDamage: { success: 2, failure: 0 },
    });
    expect(view.choices[1]).toMatchObject({ label: '退走', retreat: true, risk: 'low' });
  });

  it('策略可用性按道途与百艺门槛过滤', () => {
    const def = defWith(5);
    const conflict = initialConflict(def);
    expect(presentEvent(base(), def, '青云山门', null, conflict).choices.map((c) => c.label)).toEqual([
      '强攻',
      '退走',
    ]);
    expect(
      presentEvent(base('dandu'), def, '青云山门', null, conflict).choices.map((c) => c.label),
    ).toEqual(['强攻', '丹粉迷目', '退走']);

    const alchemist = base();
    alchemist.arts = { alchemy: { level: 2, exp: 0 } };
    expect(presentEvent(alchemist, def, '青云山门', null, conflict).choices).toHaveLength(3);
  });

  it('敌方意图与策略分支在高危险时给出事前致命预警', () => {
    const def = defWith(5);
    const state = base();
    const weak = { ...state, attrs: { ...state.attrs, xianli: 0.01 } };
    const view = presentEvent(weak, def, '青云山门', null, initialConflict(def));
    expect(view.conflict?.intent.lethal).not.toBe('none');

    const fragile = { ...state, attrs: { ...state.attrs, xianli: 1 } };
    const fragileView = presentEvent(fragile, def, '青云山门', null, initialConflict(def));
    expect(fragileView.choices[0]?.lethal).toBe('possible');

    expect(
      lethalLevel(fragile, [{ target: 'g.attrs.xianli', op: 'sub', value: 5 }]),
    ).toBe('certain');
  });

  it('Schema 为意图补齐默认威胁与空效果', () => {
    const parsed = EventDefSchema.parse({
      id: 'test_parse',
      kind: 'conflict',
      title: '解析',
      pools: ['test'],
      weight: 1,
      text: '解析',
      enemy: { name: '木人', hp: 3, intents: [{ label: '撞击', text: '它撞过来。' }] },
      choices: [{ label: '退走', retreat: true }],
    });
    expect(parsed.enemy?.intents[0]).toMatchObject({ threat: 'mid', effects: [] });
  });
});

describe('多回合冲突结算', () => {
  it('击败敌方后结算胜利效果并结束冲突', () => {
    const def = defWith(2);
    const state = base('dandu');
    const result = resolveConflictChoice(state, def, initialConflict(def)!, 1, Rng.create(5));

    expect(result.conflict.outcome).toBe('win');
    expect(result.conflict.next).toBeNull();
    expect(result.conflict.enemyHp).toBe(0);
    expect(result.conflict.damage).toBe(2);
    expect(result.state.flags.test_beast_slain).toBe(1);
    expect(result.state.xiuwei).toBeGreaterThan(state.xiuwei);
    expect(result.state.attrs.xianli).toBe(state.attrs.xianli);
    expect(result.state.eventLog[def.id]).toBe(result.state.day);
  });

  it('未击败时推进回合，敌方意图生效并轮换意图', () => {
    const def = defWith(9);
    let verified = false;
    for (let seed = 1; seed <= 300 && !verified; seed++) {
      const state = base('lianqi');
      const result = resolveConflictChoice(state, def, initialConflict(def)!, 0, Rng.create(seed));
      if (!result.check?.success) continue;
      verified = true;
      expect(result.conflict.outcome).toBe('continue');
      expect(result.conflict.damage).toBe(2);
      expect(result.conflict.enemyHp).toBe(7);
      expect(result.conflict.round).toBe(1);
      expect(result.conflict.next).toMatchObject({ round: 2, enemyHp: 7, intentIndex: 1, used: [] });
      expect(result.conflict.intentLabel).toBe('扑击');
      expect(result.state.attrs.xianli).toBeLessThan(state.attrs.xianli);
      expect(result.state.eventLog[def.id]).toBeUndefined();

      const nextView = presentEvent(result.state, def, '青云山门', null, result.conflict.next);
      expect(nextView.conflict?.round).toBe(2);
      expect(nextView.conflict?.intent.label).toBe('蓄势');
      expect(nextView.conflict?.nextIntent).toEqual({ label: '扑击', threat: 'mid' });
    }
    expect(verified).toBe(true);
  });

  it('检定失败时不伤敌，并吃下失败分支与敌方反击', () => {
    const def = defWith(9);
    let verified = false;
    for (let seed = 1; seed <= 300 && !verified; seed++) {
      const state = base('lianqi');
      const result = resolveConflictChoice(state, def, initialConflict(def)!, 0, Rng.create(seed));
      if (result.check?.success !== false) continue;
      verified = true;
      expect(result.conflict.outcome).toBe('continue');
      expect(result.conflict.damage).toBe(0);
      expect(result.conflict.enemyHp).toBe(9);
      expect(result.state.attrs.xianli).toBeLessThan(state.attrs.xianli);
    }
    expect(verified).toBe(true);
  });

  it('丹粉迷目跳过敌方回合并整场只能用一次', () => {
    const def = defWith(9);
    const state = base('dandu');
    const first = resolveConflictChoice(state, def, initialConflict(def)!, 1, Rng.create(3));

    expect(first.conflict.outcome).toBe('continue');
    expect(first.conflict.damage).toBe(3);
    expect(first.conflict.enemyHp).toBe(6);
    expect(first.conflict.intentLabel).toBeNull();
    expect(first.conflict.next).toMatchObject({ round: 2, enemyHp: 6, intentIndex: 0, used: [1] });
    expect(first.state.attrs.xianli).toBe(state.attrs.xianli);

    const nextView = presentEvent(first.state, def, '青云山门', null, first.conflict.next);
    expect(nextView.choices.map((choice) => choice.label)).toEqual(['强攻', '退走']);
    expect(() =>
      resolveConflictChoice(first.state, def, first.conflict.next!, 1, Rng.create(3)),
    ).toThrow();
  });

  it('撤退立即结束冲突，敌方不行动', () => {
    const def = defWith(9);
    const state = base('lianqi');
    const result = resolveConflictChoice(state, def, initialConflict(def)!, 2, Rng.create(4));

    expect(result.conflict.outcome).toBe('retreat');
    expect(result.conflict.next).toBeNull();
    expect(result.conflict.enemyHp).toBe(9);
    expect(result.state.attrs.xianli).toBe(state.attrs.xianli);
    expect(result.state.attrs.xinjing).toBe(state.attrs.xinjing - 1);
    expect(result.state.eventLog[def.id]).toBe(result.state.day);
  });

  it('回合用尽按 timeout 结算', () => {
    const def = defWith(9, 1);
    const state = base('dandu');
    state.attrs = { ...state.attrs, xinjing: 50 };
    const result = resolveConflictChoice(state, def, initialConflict(def)!, 1, Rng.create(6));

    expect(result.conflict.outcome).toBe('timeout');
    expect(result.conflict.next).toBeNull();
    expect(result.state.attrs.xinjing).toBe(48);
    expect(result.state.eventLog[def.id]).toBe(result.state.day);
  });

  it('仙力被打空时结束冲突为 down', () => {
    const def: EventDef = {
      id: 'test_down',
      kind: 'conflict',
      title: '重击',
      pools: ['test'],
      weight: 1,
      text: '重击',
      enemy: {
        name: '凶兽',
        hp: 5,
        intents: [
          {
            label: '重击',
            text: '雷霆一击',
            threat: 'high',
            effects: [{ target: 'g.attrs.xianli', op: 'sub', value: 100 }],
          },
        ],
      },
      rounds: 3,
      choices: [
        { label: '硬扛', enemyDamage: { success: 0 }, effects: [] },
        { label: '退走', retreat: true, effects: [] },
      ],
    };
    const state = base();
    state.attrs = { ...state.attrs, xianli: 5 };
    const result = resolveConflictChoice(state, def, initialConflict(def)!, 0, Rng.create(1));

    expect(result.conflict.outcome).toBe('down');
    expect(result.conflict.next).toBeNull();
    expect(result.state.attrs.xianli).toBe(0);
    expect(result.state.eventLog[def.id]).toBe(result.state.day);
  });
});

describe('多回合冲突接入待决事件与存档', () => {
  it('中间回合不推进剩余天数，结束回合才推进；存档可恢复回合状态', () => {
    const def = defWith(9, 3);
    const testWorld = { ...world, events: [...world.events, def] };
    const state = { ...base('dandu'), day: 10 };
    const pending = pendingOf(state, def, 2);

    const first = resolvePending(state, testWorld, pending, 1);
    expect(first.conflict?.outcome).toBe('continue');
    expect(first.pending?.conflict).toMatchObject({ round: 2, enemyHp: 6, intentIndex: 0 });
    expect(first.state.day).toBe(10);
    expect(first.state.eventLog[def.id]).toBeUndefined();
    expect(first.state.pendingEvent?.conflict).toMatchObject({ round: 2, enemyHp: 6 });

    const restored = decodeSave(encodeSave(first.state, 100));
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    const restoredPending = restorePending(restored.state, testWorld);
    expect(restoredPending?.conflict).toMatchObject({ round: 2, enemyHp: 6, intentIndex: 0 });
    expect(restoredPending?.view.conflict?.round).toBe(2);
    expect(restoredPending?.view.conflict?.hp).toBe(6);

    const second = resolvePending(restored.state, testWorld, restoredPending!, 2);
    expect(second.conflict?.outcome).toBe('retreat');
    expect(second.pending).toBeNull();
    expect(second.state.day).toBe(12);
    expect(second.state.eventLog[def.id]).toBeDefined();
  });

  it('相同状态与种子结果可复现', () => {
    const def = defWith(9, 3);
    const state = base('dandu');
    const pending = pendingOf(state, def);
    expect(resolvePending(state, world, pending, 1)).toEqual(resolvePending(state, world, pending, 1));
  });

  it('非多回合冲突的事件仍走原单次检定路径', () => {
    const def: EventDef = {
      id: 'test_single',
      kind: 'conflict',
      title: '单次冲突',
      pools: ['test'],
      weight: 1,
      text: '一次检定。',
      choices: [{ label: '一试', check: { attr: 'qili', dc: 1 }, success: [{ target: 'flag.test_single_ok', op: 'set', value: 1 }] }],
    };
    const state = base();
    const pending: PendingEvent = {
      ...pendingOf(state, def),
      conflict: null,
    };
    const result = resolvePending(state, world, pending, 0);
    expect(result.conflict).toBeNull();
    expect(result.state.flags.test_single_ok).toBe(1);
    expect(result.state.eventLog[def.id]).toBe(result.state.day);
  });
});
