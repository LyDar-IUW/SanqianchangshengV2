import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { applyEffects } from '../src/core/effects';
import { stateContext } from '../src/core/event';
import { evaluate } from '../src/core/expr';
import { createInstance } from '../src/core/item';
import {
  acceptCommission,
  commissionTaskLines,
  commissionView,
  factionTier,
  incidentView,
  matchIncident,
  nextFactionTier,
  startIncident,
  syncCommissions,
  type CommissionDef,
  type FactionDef,
  type LoopIncidentDef,
} from '../src/core/local-loop';
import { Rng } from '../src/core/rng';
import { performAction } from '../src/core/sim';
import { createInitialState, type GameState } from '../src/core/state';
import type { World } from '../src/core/world';

const world = loadWorld();

const FACTION: FactionDef = {
  id: 'test_faction',
  name: '测试阵营',
  description: '测试用地方阵营。',
  tiers: [
    { name: '初识', value: 0 },
    { name: '熟面', value: 10 },
    { name: '倚重', value: 25 },
  ],
};

const REPEAT: CommissionDef = {
  id: 'cm_repeat',
  faction: 'test_faction',
  title: '重复委托',
  description: '与陈执事交谈并备好凝气草。',
  node: 'node_gate',
  npc: 'npc_chen',
  minRenown: 5,
  tasks: [
    { id: 't_talk', type: 'talk', npc: 'npc_chen', count: 1, label: '与陈执事交谈' },
    { id: 't_grass', type: 'collect', item: 'item_qi_grass', count: 2, label: '备好凝气草' },
  ],
  rewards: [{ target: 'g.attrs.lingshi', op: 'add', value: 12 }],
  renown: 3,
  cooldownDays: 5,
};

const ONCE: CommissionDef = {
  id: 'cm_once',
  faction: 'test_faction',
  title: '一次性委托',
  description: '在山下坊市等到时机成熟。',
  node: 'node_market',
  tasks: [{ id: 't_flag', type: 'flag', flag: 'test_ready', count: 1, label: '等到时机成熟' }],
  rewards: [
    { target: 'g.attrs.xinjing', op: 'add', value: 2 },
    { target: 'item.item_qi_pill', op: 'add', value: 1 },
  ],
  renown: 2,
  once: true,
};

const COND_COMMISSION: CommissionDef = {
  id: 'cm_cond',
  faction: 'test_faction',
  title: '有条件的委托',
  description: '境界达到要求后才可接取。',
  cond: 'g.realm >= 5',
  tasks: [{ id: 't_flag', type: 'flag', flag: 'test_ready', count: 1, label: '等待时机' }],
  rewards: [],
  renown: 1,
};

const RENOWN_COMMISSION: CommissionDef = {
  id: 'cm_renown',
  faction: 'test_faction',
  title: '高声望委托',
  description: '需要较高的地方声望。',
  minRenown: 25,
  tasks: [{ id: 't_flag', type: 'flag', flag: 'test_ready', count: 1, label: '等待时机' }],
  rewards: [],
  renown: 1,
};

const SIGNALS: CommissionDef = {
  id: 'cm_signals',
  faction: 'test_faction',
  title: '多信号委托',
  description: '经历事件、炼丹并备好凝气草。',
  tasks: [
    { id: 't_event', type: 'event', event: 'ev_sect_errand', count: 1, label: '经历外门差事' },
    { id: 't_craft', type: 'craft', item: 'item_qi_pill', count: 1, label: '炼成聚气丹' },
    { id: 't_grass', type: 'collect', item: 'item_qi_grass', count: 2, label: '备好凝气草' },
  ],
  rewards: [{ target: 'g.attrs.lingshi', op: 'add', value: 5 }],
  renown: 1,
  cooldownDays: 0,
};

const INCIDENT: LoopIncidentDef = {
  id: 'li_test',
  faction: 'test_faction',
  title: '测试地方事件',
  description: '在青云山门四处走走时触发。',
  eventId: 'ev_sect_errand',
  node: 'node_gate',
  action: 'visit',
  minRenown: 10,
  cond: 'g.realm >= 0',
  renown: 4,
  rewards: [{ target: 'g.attrs.xinjing', op: 'add', value: 1 }],
  cooldownDays: 30,
};

const ONCE_INCIDENT: LoopIncidentDef = {
  id: 'li_once',
  faction: 'test_faction',
  title: '一次性地方事件',
  description: '闭关时触发的地方事件。',
  eventId: 'ev_sect_errand',
  node: 'node_gate',
  action: 'seclude',
  minRenown: 10,
  renown: 2,
  rewards: [],
  once: true,
};

const LOOP_WORLD: World = {
  ...world,
  loops: {
    factions: [FACTION],
    commissions: [REPEAT, ONCE, COND_COMMISSION, RENOWN_COMMISSION, SIGNALS],
    incidents: [INCIDENT, ONCE_INCIDENT],
  },
};

function base(overrides: Partial<GameState> = {}): GameState {
  return {
    ...createInitialState({
      seed: 31,
      pathId: 'sect',
      daotuId: 'lianqi',
      startNode: 'node_gate',
      knownNodes: ['node_market'],
      now: 0,
    }),
    ...overrides,
  };
}

function metChen(state: GameState): GameState {
  return {
    ...state,
    npcs: { ...state.npcs, npc_chen: { relation: 10, lastSeenDay: 0, alive: true, deathDay: null } },
  };
}

function withGrass(state: GameState, count: number): GameState {
  let next = state;
  for (let i = 0; i < count; i++) next = createInstance(next, 'item_qi_grass', 'lower', []).state;
  return next;
}

describe('地方声望与阵营阶位（C-020）', () => {
  it('阶位按声望取最高达标阶，下一阶与满阶正确', () => {
    expect(factionTier(FACTION, 0).name).toBe('初识');
    expect(nextFactionTier(FACTION, 0)?.value).toBe(10);
    expect(factionTier(FACTION, 9).name).toBe('初识');
    expect(factionTier(FACTION, 10).name).toBe('熟面');
    expect(nextFactionTier(FACTION, 10)?.value).toBe(25);
    expect(factionTier(FACTION, 99).name).toBe('倚重');
    expect(nextFactionTier(FACTION, 25)).toBeNull();
  });

  it('renown.<faction> 可作条件表达式与效果目标，声望下限 0', () => {
    const state = base({ localRenown: { test_faction: 12 } });
    expect(evaluate('renown.test_faction >= 10', stateContext(state))).toBe(true);
    expect(evaluate('renown.test_faction >= 25', stateContext(state))).toBe(false);
    expect(evaluate('renown.unknown_faction >= 1', stateContext(state))).toBe(false);

    const outcome = applyEffects(
      base(),
      [
        { target: 'renown.test_faction', op: 'add', value: 12 },
        { target: 'renown.test_faction', op: 'sub', value: 4 },
      ],
      new Rng(base().rng),
      {},
    );
    expect(outcome.state.localRenown.test_faction).toBe(8);
    expect(outcome.deltas).toEqual([
      { target: 'renown.test_faction', before: 0, after: 12 },
      { target: 'renown.test_faction', before: 12, after: 8 },
    ]);

    const clamped = applyEffects(
      base({ localRenown: { test_faction: 3 } }),
      [{ target: 'renown.test_faction', op: 'sub', value: 10 }],
      new Rng(base().rng),
      {},
    );
    expect(clamped.state.localRenown.test_faction).toBe(0);
  });
});

describe('地方委托：前置条件、接取与自动交付（C-020）', () => {
  it('前置条件按 条件 → 声望 → 未结识 → 地点 顺序给出不可接原因', () => {
    const atGate = metChen(base());
    expect(commissionView(atGate, LOOP_WORLD, REPEAT).block).toBe('renown');

    const withRenown = metChen(base({ localRenown: { test_faction: 5 } }));
    expect(commissionView(withRenown, LOOP_WORLD, REPEAT).status).toBe('available');

    const stranger = base({ localRenown: { test_faction: 5 } });
    const npcBlocked = commissionView(stranger, LOOP_WORLD, REPEAT);
    expect(npcBlocked).toMatchObject({ status: 'locked', block: 'npc' });

    const wrongPlace = commissionView(withRenown, LOOP_WORLD, ONCE);
    expect(wrongPlace).toMatchObject({ status: 'locked', block: 'location' });

    expect(commissionView(base(), LOOP_WORLD, COND_COMMISSION)).toMatchObject({ status: 'locked', block: 'cond' });
    expect(commissionView(base({ realm: 5 }), LOOP_WORLD, COND_COMMISSION).status).toBe('available');
    expect(commissionView(base({ localRenown: { test_faction: 10 } }), LOOP_WORLD, RENOWN_COMMISSION)).toMatchObject({
      status: 'locked',
      block: 'renown',
    });
  });

  it('接取校验失败原因；一次性委托完成后奖励入账并可触发图鉴与 done 状态', () => {
    const start = metChen(base({ localRenown: { test_faction: 5 } }));
    expect(acceptCommission(start, LOOP_WORLD, 'nope')).toEqual({ ok: false, reason: 'unknown-commission' });
    expect(acceptCommission(start, LOOP_WORLD, 'cm_once')).toEqual({ ok: false, reason: 'location' });

    const accepted = acceptCommission(start, LOOP_WORLD, REPEAT.id);
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    expect(accepted.state.commissions.cm_repeat).toMatchObject({
      status: 'active',
      progress: {},
      acceptedDay: start.day,
      completedCount: 0,
    });
    expect(acceptCommission(accepted.state, LOOP_WORLD, REPEAT.id)).toEqual({ ok: false, reason: 'active' });
    /** 接取不改原状态 */
    expect(start.commissions).toEqual({});

    const ready = {
      ...start,
      location: 'node_market',
      flags: { ...start.flags, test_ready: 1 },
    };
    const onceAccepted = acceptCommission(ready, LOOP_WORLD, ONCE.id);
    expect(onceAccepted.ok).toBe(true);
    if (!onceAccepted.ok) return;
    const synced = syncCommissions(onceAccepted.state, LOOP_WORLD, { kind: 'none' });
    expect(synced.completed.map((def) => def.id)).toEqual([ONCE.id]);
    expect(synced.state.commissions.cm_once).toMatchObject({ status: 'done', completedCount: 1 });
    expect(synced.state.localRenown.test_faction).toBe(7);
    expect(synced.state.attrs.xinjing).toBe(3);
    expect(synced.state.inventory.some((item) => item.defId === 'item_qi_pill')).toBe(true);
    expect(synced.state.codex.items.item_qi_pill).toBeDefined();
    expect(synced.rewards.some((delta) => delta.target === 'item.item_qi_pill' && delta.after === 1)).toBe(true);
    expect(synced.rewards.some((delta) => delta.target === 'g.attrs.xinjing' && delta.after === 3)).toBe(true);

    expect(acceptCommission(synced.state, LOOP_WORLD, ONCE.id)).toEqual({ ok: false, reason: 'done' });
    expect(commissionView(synced.state, LOOP_WORLD, ONCE)).toMatchObject({ status: 'done', completedCount: 1 });
  });

  it('可重复委托：交付进入冷却，到期后可再次接取并累计完成次数', () => {
    const start = metChen(base({ localRenown: { test_faction: 5 } }));
    const first = acceptCommission(start, LOOP_WORLD, REPEAT.id);
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const prepared = withGrass(first.state, 2);
    const synced = syncCommissions(prepared, LOOP_WORLD, { kind: 'talk', npc: 'npc_chen' });
    expect(synced.completed.map((def) => def.id)).toEqual([REPEAT.id]);
    expect(synced.state.localRenown.test_faction).toBe(8);
    expect(synced.state.attrs.lingshi).toBe(start.attrs.lingshi + 12);
    expect(synced.state.commissions.cm_repeat).toMatchObject({
      status: 'cooldown',
      readyDay: start.day + 5,
      completedCount: 1,
      progress: {},
    });

    expect(acceptCommission(synced.state, LOOP_WORLD, REPEAT.id)).toEqual({ ok: false, reason: 'cooldown' });
    expect(commissionView(synced.state, LOOP_WORLD, REPEAT)).toMatchObject({
      status: 'cooldown',
      readyDay: start.day + 5,
    });

    const later = { ...synced.state, day: start.day + 5 };
    expect(commissionView(later, LOOP_WORLD, REPEAT).status).toBe('available');
    const second = acceptCommission(later, LOOP_WORLD, REPEAT.id);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    const again = syncCommissions(second.state, LOOP_WORLD, { kind: 'talk', npc: 'npc_chen' });
    expect(again.completed).toHaveLength(1);
    expect(again.state.commissions.cm_repeat).toMatchObject({
      status: 'cooldown',
      readyDay: later.day + 5,
      completedCount: 2,
    });
    expect(again.state.localRenown.test_faction).toBe(11);
  });

  it('步骤进度按 event / craft / collect 信号推进并保留中间进度；冷却 0 立即刷新', () => {
    const start = base();
    const accepted = acceptCommission(start, LOOP_WORLD, SIGNALS.id);
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;

    const collected = withGrass(accepted.state, 2);
    const step1 = syncCommissions(collected, LOOP_WORLD, { kind: 'none' });
    expect(step1.completed).toEqual([]);
    expect(step1.state.commissions.cm_signals!.progress).toEqual({ t_event: 0, t_craft: 0, t_grass: 2 });
    const lines = commissionTaskLines(SIGNALS, step1.state.commissions.cm_signals!.progress);
    expect(lines.map((line) => line.done)).toEqual([false, false, true]);

    const step2 = syncCommissions(step1.state, LOOP_WORLD, { kind: 'event', eventId: 'ev_sect_errand' });
    expect(step2.completed).toEqual([]);
    expect(step2.state.commissions.cm_signals!.progress).toMatchObject({ t_event: 1, t_craft: 0, t_grass: 2 });

    const step3 = syncCommissions(step2.state, LOOP_WORLD, { kind: 'craft', item: 'item_qi_pill' });
    expect(step3.completed.map((def) => def.id)).toEqual([SIGNALS.id]);
    expect(step3.state.commissions.cm_signals).toMatchObject({
      status: 'cooldown',
      readyDay: step3.state.day,
      completedCount: 1,
    });
    expect(step3.state.localRenown.test_faction).toBe(1);
    expect(step3.rewards.some((delta) => delta.target === 'g.attrs.lingshi' && delta.after === start.attrs.lingshi + 5)).toBe(
      true,
    );
    /** cooldownDays = 0：当天即可再次接取 */
    expect(commissionView(step3.state, LOOP_WORLD, SIGNALS).status).toBe('available');
  });
});

describe('地方事件循环（C-020）', () => {
  it('按声望 / 条件 / 地点 / 行动 / 事件可用性匹配；一次性与冷却生效', () => {
    const low = base();
    expect(incidentView(low, LOOP_WORLD, INCIDENT)).toMatchObject({ status: 'locked', block: 'renown' });
    expect(matchIncident(low, LOOP_WORLD, 'visit')).toBeNull();

    const ready = base({ localRenown: { test_faction: 10 } });
    expect(incidentView(ready, LOOP_WORLD, INCIDENT).status).toBe('ready');
    expect(matchIncident(ready, LOOP_WORLD, 'visit')?.id).toBe(INCIDENT.id);
    expect(matchIncident(ready, LOOP_WORLD, 'seclude')?.id).toBe(ONCE_INCIDENT.id);
    expect(matchIncident({ ...ready, location: 'node_duty' }, LOOP_WORLD, 'visit')).toBeNull();

    const condDef: LoopIncidentDef = { ...INCIDENT, id: 'li_cond', cond: 'g.realm >= 5' };
    expect(incidentView(base({ localRenown: { test_faction: 10 } }), LOOP_WORLD, condDef)).toMatchObject({
      status: 'locked',
      block: 'cond',
    });
    expect(incidentView(base({ localRenown: { test_faction: 10 }, realm: 5 }), LOOP_WORLD, condDef).status).toBe('ready');
  });

  it('startIncident 记录触发日并立即结算声望与奖励', () => {
    const state = base({ localRenown: { test_faction: 10 }, day: 40 });
    const started = startIncident(state, LOOP_WORLD, INCIDENT, new Rng(state.rng));
    expect(started.state.localRenown.test_faction).toBe(14);
    expect(started.state.attrs.xinjing).toBe(2);
    expect(started.state.localIncidents.li_test).toBe(40);
    expect(started.deltas.some((delta) => delta.target === 'g.attrs.xinjing' && delta.after === 2)).toBe(true);
    expect(incidentView(started.state, LOOP_WORLD, INCIDENT)).toMatchObject({
      status: 'cooldown',
      remainingDays: 30,
    });

    const onceStarted = startIncident(started.state, LOOP_WORLD, ONCE_INCIDENT, new Rng(state.rng));
    expect(onceStarted.state.localIncidents.li_once).toBe(40);
    expect(incidentView(onceStarted.state, LOOP_WORLD, ONCE_INCIDENT).status).toBe('done');
    expect(incidentView({ ...onceStarted.state, day: 9999 }, LOOP_WORLD, ONCE_INCIDENT).status).toBe('done');
  });

  it('performAction 优先触发地方事件：不触发随机事件、行动天数照常推进并写入待处理事件', () => {
    const start = base({ localRenown: { test_faction: 10 } });
    const result = performAction(start, LOOP_WORLD, 'visit');
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.pending?.def.id).toBe('ev_sect_errand');
    expect(result.state.localIncidents.li_test).toBe(result.state.day);
    expect(result.state.day).toBeGreaterThan(start.day);
    expect(result.state.localRenown.test_faction).toBe(14);
    expect(result.state.attrs.xinjing).toBe(2);
    expect(result.state.pendingEvent?.eventId).toBe('ev_sect_errand');
    expect(result.state.pendingEvent?.remainingDays).toBe(0);
    expect(result.state.eventLog).toEqual({});

    /** 冷却未到：不再匹配同一事件 */
    const cooling = { ...result.state, pendingEvent: null };
    expect(matchIncident(cooling, LOOP_WORLD, 'visit')).toBeNull();
    /** 冷却到期且事件本身可用后可再次触发 */
    const later = { ...cooling, day: cooling.day + 30 };
    expect(matchIncident(later, LOOP_WORLD, 'visit')?.id).toBe(INCIDENT.id);
  });
});
