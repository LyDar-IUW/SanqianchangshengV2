import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import {
  initialConflict,
  isEventAvailable,
  lethalLevel,
  presentEvent,
  xianliLossRange,
  type EventDef,
} from '../src/core/event';
import { resolvePending, type PendingEvent } from '../src/core/sim';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld('sect');
const trialBeast = world.events.find((def) => def.id === 'cf_ls_trial_beast');
const altarGuard = world.events.find((def) => def.id === 'cf_ls_altar_guard');
if (!trialBeast) throw new Error('灵山缺少 cf_ls_trial_beast');
if (!altarGuard) throw new Error('灵山缺少 cf_ls_altar_guard');

function base(daotuId = 'lianqi', seed = 29): GameState {
  return createInitialState({
    seed,
    pathId: 'sect',
    daotuId,
    startNode: 'node_gate',
    now: 0,
  });
}

function pendingOf(state: GameState, def: EventDef): PendingEvent {
  const conflict = initialConflict(def);
  return {
    def,
    view: presentEvent(state, def, '青云山门', null, conflict),
    remainingDays: 0,
    pools: [],
    cultivation: 0,
    eventChance: 0,
    minGap: 0,
    npcName: null,
    conflict,
  };
}

/** 按回合依次选择指定标签的策略，直到冲突结束；plan 最后一项复用到结束 */
function fight(
  daotuId: string,
  def: EventDef,
  plan: readonly string[],
  seed = 29,
): { state: GameState; outcomes: string[]; labels: string[] } {
  let state = base(daotuId, seed);
  let pending: PendingEvent | null = pendingOf(state, def);
  const outcomes: string[] = [];
  const labels: string[] = [];

  for (let round = 0; round < 12 && pending; round++) {
    const wanted = plan[Math.min(round, plan.length - 1)];
    const choice = pending.view.choices.find((item) => item.label === wanted);
    if (!choice) throw new Error(`冲突 ${def.id} 缺少策略 ${wanted}`);
    labels.push(choice.label);
    const result = resolvePending(state, world, pending, choice.index);
    state = result.state;
    outcomes.push(result.conflict?.outcome ?? 'none');
    pending = result.pending;
  }

  return { state, outcomes, labels };
}

describe('灵山 M3-3 多回合冲突内容（C-012）', () => {
  it('两场冲突均满足 C-012 结构约束', () => {
    for (const def of [trialBeast, altarGuard]) {
      expect(def.kind).toBe('conflict');
      expect(def.enemy).toBeDefined();
      expect(def.enemy?.intents.length).toBe(3);
      expect(def.rounds).toBe(5);
      expect(def.choices.some((choice) => choice.retreat === true && !choice.cond)).toBe(true);
      expect(
        def.choices.some(
          (choice) =>
            (choice.enemyDamage?.success ?? 0) > 0 || (choice.enemyDamage?.failure ?? 0) > 0,
        ),
      ).toBe(true);
      expect(def.choices.filter((choice) => choice.once).length).toBeGreaterThan(0);
      expect(def.victory && def.victory.length).toBeGreaterThan(0);
      expect(def.timeout && def.timeout.length).toBeGreaterThan(0);
    }
    expect(trialBeast.cond).toBe('quest.q_main_sect_11');
    expect(altarGuard.cond).toBe('flag.ls_mijing_entered == 1');
  });

  it('触发条件：试炼妖兽在见过沈师姐后出现，石台灵卫仅在进入灵泉秘境后出现', () => {
    const start = base();
    expect(isEventAvailable(start, trialBeast)).toBe(false);
    expect(isEventAvailable(start, altarGuard)).toBe(false);

    const afterShen: GameState = {
      ...start,
      quests: { ...start.quests, q_main_sect_11: { status: 'done', progress: {} } },
    };
    expect(isEventAvailable(afterShen, trialBeast)).toBe(true);
    expect(isEventAvailable(afterShen, altarGuard)).toBe(false);

    const entered: GameState = { ...start, flags: { ...start.flags, ls_mijing_entered: 1 } };
    expect(isEventAvailable(entered, trialBeast)).toBe(false);
    expect(isEventAvailable(entered, altarGuard)).toBe(true);
  });

  it('道途与百艺门槛体现差异：丹途 / 炼丹 2 级可见专属策略', () => {
    const trialLianqi = presentEvent(
      base('lianqi'),
      trialBeast,
      '后山',
      null,
      initialConflict(trialBeast),
    );
    expect(trialLianqi.choices.map((choice) => choice.label)).toEqual(['提剑直取', '退到路口']);
    expect(trialLianqi.conflict).toMatchObject({
      enemyName: '青背山魈',
      hp: 6,
      maxHp: 6,
      round: 1,
      rounds: 5,
    });
    expect(trialLianqi.conflict?.intent).toMatchObject({ label: '扑击', threat: 'mid' });
    expect(trialLianqi.conflict?.nextIntent).toEqual({ label: '蓄势', threat: 'low' });

    const trialDandu = presentEvent(
      base('dandu'),
      trialBeast,
      '后山',
      null,
      initialConflict(trialBeast),
    );
    expect(trialDandu.choices.map((choice) => choice.label)).toEqual([
      '提剑直取',
      '撒丹粉迷目',
      '退到路口',
    ]);
    const powder = trialDandu.choices[1];
    expect(powder).toMatchObject({
      risk: 'low',
      retreat: false,
      enemyDamage: { success: 3, failure: 0 },
    });

    const alchemist = base('lianqi');
    alchemist.arts = { alchemy: { level: 2, exp: 0 } };
    expect(
      presentEvent(alchemist, trialBeast, '后山', null, initialConflict(trialBeast)).choices,
    ).toHaveLength(3);

    const altarLianqi = presentEvent(
      base('lianqi'),
      altarGuard,
      '石台',
      null,
      initialConflict(altarGuard),
    );
    expect(altarLianqi.choices.map((choice) => choice.label)).toEqual(['硬闯阵眼', '记下阵纹后撤走']);
    expect(altarLianqi.conflict).toMatchObject({ enemyName: '残阵灵卫', hp: 8, maxHp: 8, rounds: 5 });
    expect(
      presentEvent(base('dandu'), altarGuard, '石台', null, initialConflict(altarGuard)).choices.map(
        (choice) => choice.label,
      ),
    ).toEqual(['硬闯阵眼', '以丹破阵', '记下阵纹后撤走']);
  });

  it('丹途可稳定击败青背山魈并拿到 victory 奖励', () => {
    const run = fight('dandu', trialBeast, ['撒丹粉迷目', '提剑直取']);
    expect(run.labels[0]).toBe('撒丹粉迷目');
    expect(run.labels.slice(1).every((label) => label === '提剑直取')).toBe(true);
    expect(run.outcomes.at(-1)).toBe('win');
    expect(run.outcomes).not.toContain('down');
    expect(run.state.flags.ls_beast_slain).toBe(1);
    expect(run.state.xiuwei).toBeGreaterThan(0);
    expect(run.state.attrs.xianli).toBeGreaterThan(0);
    expect(run.state.eventLog[trialBeast.id]).toBeDefined();
  });

  it('炼气无百艺也能靠提剑直取取胜或拖到超时，或直接退走', () => {
    let won = false;
    for (let seed = 1; seed <= 50 && !won; seed++) {
      const run = fight('lianqi', trialBeast, ['提剑直取'], seed);
      /** 无百艺全败也至少 5 点伤害（差 1 点），不会失败致死，只可能超时 */
      expect(['win', 'timeout']).toContain(run.outcomes.at(-1));
      expect(run.outcomes).not.toContain('down');
      if (run.outcomes.at(-1) === 'win') {
        expect(run.state.flags.ls_beast_slain).toBe(1);
        won = true;
      }
    }
    expect(won).toBe(true);

    const retreat = fight('lianqi', trialBeast, ['退到路口']);
    expect(retreat.outcomes).toEqual(['retreat']);
    expect(retreat.state.flags.ls_beast_slain).toBeUndefined();
    expect(retreat.state.eventLog[trialBeast.id]).toBeDefined();
    expect(retreat.state.attrs.xianli).toBe(base('lianqi').attrs.xianli);
  });

  it('丹途可击败残阵灵卫，撤退可拿到阵纹线索且不结算伤害', () => {
    const run = fight('dandu', altarGuard, ['以丹破阵', '硬闯阵眼']);
    expect(run.labels[0]).toBe('以丹破阵');
    expect(run.outcomes.at(-1)).toBe('win');
    expect(run.outcomes).not.toContain('down');
    expect(run.state.flags.ls_altar_cleared).toBe(1);
    expect(run.state.attrs.lingshi).toBeGreaterThan(base('dandu').attrs.lingshi);
    expect(run.state.xiuwei).toBeGreaterThan(0);

    const retreat = fight('lianqi', altarGuard, ['记下阵纹后撤走']);
    expect(retreat.outcomes).toEqual(['retreat']);
    expect(retreat.state.flags.ls_altar_pattern).toBe(1);
    expect(retreat.state.flags.ls_altar_cleared).toBeUndefined();
    expect(retreat.state.attrs.xianli).toBe(base('lianqi').attrs.xianli);
  });

  it('满仙力走完最坏意图循环不致死；仙力过低时给出致命预警', () => {
    const cycleEffects = (def: EventDef, count: number) => {
      const effects = [];
      const intents = def.enemy?.intents ?? [];
      for (let i = 0; i < count; i++) effects.push(...(intents[i % intents.length]?.effects ?? []));
      return effects;
    };

    for (const def of [trialBeast, altarGuard]) {
      const state = base();
      expect(lethalLevel(state, cycleEffects(def, 5))).toBe('none');
      expect(xianliLossRange(state, cycleEffects(def, 5)).max).toBeLessThan(state.attrs.xianli);
    }

    const weak = base();
    weak.attrs = { ...weak.attrs, xianli: 0.01 };
    const heavy = { ...initialConflict(trialBeast)!, round: 3, intentIndex: 2 };
    const view = presentEvent(weak, trialBeast, '后山', null, heavy);
    expect(view.conflict?.intent.label).toBe('重击');
    expect(view.conflict?.intent.lethal).not.toBe('none');
  });
});
