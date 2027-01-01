import { REALM_COUNT, cultivationPerDay, faliMax, xianliMax, xiuweiNeed } from './balance';
import { accumulateDays } from './clock';
import { DANDU_DECAY_PER_DAY } from './dandu';
import { registerNode } from './codex';
import { resolveConflictChoice, resolveConflictKitChoice, type ConflictResolution } from './conflict';
import { CONFLICT_KIT_BASE } from './conflict-kit';
import type { EffectDelta } from './effects';
import {
  initialConflict,
  isEventAvailable,
  presentEvent,
  resolveChoice,
  selectEvent,
  type CheckOutcome,
  type ConflictState,
  type EventDef,
  type EventView,
} from './event';
import { collectModifiers } from './item';
import { settleExpeditionEvent } from './expedition';
import {
  accumulateStrategyStep,
  createStrategyReport,
  evaluateStrategyStep,
  type StrategyReport,
} from './strategy';
import { matchIncident, startIncident } from './local-loop';
import { ageNpcs, meetNpcs } from './npc';
import { settlePuppetsDay } from './puppets';
import { questTasks } from './quest';
import { Rng } from './rng';
import type { GameState } from './state';
import { travel, type TravelFailure } from './travel';
import type { World } from './world';

const QILI_RECOVERY_DAYS = 60;
const FALI_RECOVERY_DAYS = 30;
/** 仙力被动恢复：约一年回满。没有恢复途径时，事件失败会持续磨掉仙力直至死亡 */
const XIANLI_RECOVERY_DAYS = 360;
const TRAVEL_DAYS_PER_HOP = 2;
/** 红尘劫：每 10 修仙年一次 */
const HONGCHEN_INTERVAL = 3600;
/** 行动时长超过此值时，事件概率按比例衰减，避免长时间跳跃被事件淹没 */
const REFERENCE_ACTION_DAYS = 30;
/** 一次行动最多触发的事件数；事件间隔随行动时长放大，使事件均匀分布而非扎堆 */
const MAX_EVENTS_PER_ACTION = 3;

export interface PendingEvent {
  def: EventDef;
  view: EventView;
  /** 事件暂停后尚未推进的剩余天数 */
  remainingDays: number;
  pools: string[];
  cultivation: number;
  eventChance: number;
  minGap: number;
  npcName: string | null;
  /** 对话卡借道事件卡展示；对话不写入存档，刷新即失 */
  dialogue?: boolean;
  /** 对话卡所属人物 id，用于推进 talk 类任务 */
  npcId?: string;
  /** 章末钩子卡：无选项、不写入存档，点「继续」即关 */
  hook?: boolean;
  /** 多回合冲突的运行时状态；非多回合冲突为 null / 缺省 */
  conflict?: ConflictState | null;
}

export interface AdvanceResult {
  state: GameState;
  pending: PendingEvent | null;
}

export interface AdvanceOptions {
  eventChance?: number;
  minGap?: number;
}

/** 小境自动突破；大境之末需手动突破，修为封顶在需求值 */
function breakthroughIfReady(state: GameState): GameState {
  const need = xiuweiNeed(state.realm);
  if (state.xiuwei < need) return state;

  const atBigRealmEdge = state.realm % 4 === 3 || state.realm >= REALM_COUNT - 1;
  if (atBigRealmEdge) return { ...state, xiuwei: need };

  const realm = state.realm + 1;
  return {
    ...state,
    realm,
    xiuwei: state.xiuwei - need,
    attrs: {
      ...state.attrs,
      xianliMax: xianliMax(realm),
      faliMax: faliMax(realm),
      xianli: xianliMax(realm),
      fali: faliMax(realm),
    },
  };
}

function stepDay(state: GameState, cultivation: number, recovery = 1): GameState {
  const next: GameState = { ...state, attrs: { ...state.attrs } };

  next.day += 1;
  /** 丹毒随时间自然化解 */
  next.dandu = Math.max(0, next.dandu - DANDU_DECAY_PER_DAY);
  next.attrs.qili = Math.min(
    next.attrs.qiliMax,
    next.attrs.qili + (next.attrs.qiliMax / QILI_RECOVERY_DAYS) * recovery,
  );
  next.attrs.fali = Math.min(
    next.attrs.faliMax,
    next.attrs.fali + (next.attrs.faliMax / FALI_RECOVERY_DAYS) * recovery,
  );
  next.attrs.xianli = Math.min(
    next.attrs.xianliMax,
    next.attrs.xianli + (next.attrs.xianliMax / XIANLI_RECOVERY_DAYS) * recovery,
  );
  if (cultivation > 0) next.xiuwei += cultivation * cultivationPerDay(next.realm);

  return breakthroughIfReady(next);
}

function lastEventDay(state: GameState): number {
  let last = Number.NEGATIVE_INFINITY;
  for (const day of Object.values(state.eventLog)) last = Math.max(last, day);
  return last;
}

interface HongchenEvent {
  def: EventDef;
  view: EventView;
  npcName: string;
  /** 悼亡事件触发后标记该故人已悼念，避免重复触发 */
  mournedId: string | null;
}

/**
 * 红尘劫：每 10 修仙年一次，只在结识过故人后触发。
 * 有尚未悼念的已故故人时优先触发悼亡事件；否则在有健在故人时触发音讯事件；
 * 两者都没有时不触发，避免在漫长岁月里反复弹出无意义的事件。
 */
function hongchenEvent(state: GameState, world: World, rng: Rng): HongchenEvent | null {
  if (state.day === 0 || state.day % HONGCHEN_INTERVAL !== 0) return null;

  const met = world.npcs.filter((def) => state.npcs[def.id] !== undefined);
  if (met.length === 0) return null;

  const placeName = world.map.nodes[state.location]?.name ?? state.location;

  const unmourned = met.filter(
    (def) => state.npcs[def.id]?.alive === false && state.flags[`mourned_${def.id}`] === undefined,
  );
  if (unmourned.length > 0) {
    const npc = rng.pick('npc', unmourned);
    const def = selectEvent(state, world.events, ['hongchen_death'], rng, world.tide?.periodDays);
    if (def) {
      return {
        def,
        view: presentEvent(state, def, placeName, npc.name, initialConflict(def), world),
        npcName: npc.name,
        mournedId: npc.id,
      };
    }
  }

  const alive = met.filter((def) => state.npcs[def.id]?.alive === true);
  if (alive.length === 0) return null;

  const npc = rng.pick('npc', alive);
  const def = selectEvent(state, world.events, ['hongchen'], rng, world.tide?.periodDays);
  if (!def) return null;

  return {
    def,
    view: presentEvent(state, def, placeName, npc.name, initialConflict(def), world),
    npcName: npc.name,
    mournedId: null,
  };
}

/**
 * 任务明确要求触发某个事件时（event 类步骤），只要该事件在当前事件池里且可用，
 * 就优先触发它，避免主线 / 支线被随机权重与冷却拖成长时间刷取。
 */
function questEventTarget(state: GameState, world: World, pools: readonly string[]): EventDef | null {
  for (const quest of world.quests) {
    const record = state.quests[quest.id];
    if (record?.status !== 'active') continue;
    for (const task of questTasks(quest)) {
      if (task.type !== 'event' || !task.event) continue;
      if ((record.progress[task.id] ?? 0) >= task.count) continue;
      const def = world.events.find((event) => event.id === task.event);
      if (!def || def.chainOnly === true) continue;
      if (!def.pools.some((pool) => pools.includes(pool))) continue;
      if (!isEventAvailable(state, def, world.tide?.periodDays)) continue;
      return def;
    }
  }
  return null;
}

/**
 * 推进修仙日：恢复气力与法力、累积修为并判定突破、判定故人寿元，逐日检定事件。
 * 触发需决策的事件时立即暂停，返回剩余天数，由调用方在结算后继续推进。
 */
export function advance(
  state: GameState,
  world: World,
  days: number,
  pools: readonly string[],
  cultivation: number,
  rng: Rng,
  options: AdvanceOptions = {},
): AdvanceResult {
  const eventChance = options.eventChance ?? world.eventChancePerDay;
  const minGap = options.minGap ?? world.eventMinGapDays;

  let current = state;
  const gapFrom = lastEventDay(state);
  const recovery = 1 + collectModifiers(state, world).recovery;

  for (let i = 0; i < days; i++) {
    if (current.attrs.xianli <= 0) {
      return { state: withPending(meetNpcs(current, world.npcs), null), pending: null };
    }

    current = settlePuppetsDay(ageNpcs(stepDay(current, cultivation, recovery), world.npcs), world);

    if (current.day - gapFrom >= minGap) {
      const hongchen = hongchenEvent(current, world, rng);
      if (hongchen) {
        const marked: GameState = hongchen.mournedId
          ? { ...current, flags: { ...current.flags, [`mourned_${hongchen.mournedId}`]: 1 } }
          : current;
        const pending: PendingEvent = {
          def: hongchen.def,
          view: hongchen.view,
          remainingDays: days - i - 1,
          pools: [...pools],
          cultivation,
          eventChance,
          minGap,
          npcName: hongchen.npcName,
          conflict: initialConflict(hongchen.def),
        };
        return { state: withPending(meetNpcs(marked, world.npcs), pending), pending };
      }
    }

    /** 任务点名要触发的事件：优先发生，不耗随机、也不被最小间隔拦住 */
    if (eventChance > 0) {
      const target = questEventTarget(current, world, pools);
      if (target) {
        const placeName = world.map.nodes[current.location]?.name ?? current.location;
        const conflict = initialConflict(target);
        const pending: PendingEvent = {
          def: target,
          view: presentEvent(current, target, placeName, null, conflict, world),
          remainingDays: days - i - 1,
          pools: [...pools],
          cultivation,
          eventChance,
          minGap,
          npcName: null,
          conflict,
        };
        return { state: withPending(meetNpcs(current, world.npcs), pending), pending };
      }
    }

    if (current.day - gapFrom < minGap) continue;
    if (!rng.chance('event', eventChance)) continue;

    const def = selectEvent(current, world.events, pools, rng, world.tide?.periodDays);
    if (!def) continue;

    const placeName = world.map.nodes[current.location]?.name ?? current.location;
    const conflict = initialConflict(def);
    const pending: PendingEvent = {
      def,
      view: presentEvent(current, def, placeName, null, conflict, world),
      remainingDays: days - i - 1,
      pools: [...pools],
      cultivation,
      eventChance,
      minGap,
      npcName: null,
      conflict,
    };
    return { state: withPending(meetNpcs(current, world.npcs), pending), pending };
  }

  return { state: withPending(meetNpcs(current, world.npcs), null), pending: null };
}

export type ActionFailure = 'unknown-action' | 'not-available-here' | 'not-enough-qili';

export interface BackgroundResult {
  state: GameState;
  pending: PendingEvent | null;
  /** 自律策略本段执行账单（C-022）：纯数据，localStorage 持久化由 UI 负责 */
  strategyReport?: StrategyReport;
}

/**
 * 背景时钟推进：先把不足一日的余数累积起来，只把完整修仙日交给逐日模拟。
 * 在线与离线都走这里；离线（载入补算、标签页隐藏期间）不触发需决策的事件。
 * 常驻行动决定挂机期间是否产出修为与使用哪些事件池；不消耗气力。
 */
export function advanceBackground(
  state: GameState,
  world: World,
  days: number,
  allowEvents = true,
): BackgroundResult {
  const { wholeDays, carry } = accumulateDays(state.timeCarry, days);
  const base: GameState = { ...state, timeCarry: carry };
  if (wholeDays <= 0) return { state: base, pending: null };

  const rng = new Rng(state.rng);
  const strategyActive =
    base.strategy.enabled && base.strategy.rules.some((rule) => rule.enabled);

  /** 策略关闭时走原单次 advance 路径，逐日结果与旧版本 100% 一致（balance 基线零漂移） */
  if (!strategyActive) {
    const node = world.map.nodes[base.location];
    const persistent = state.persistentAction ? world.actions[state.persistentAction] : undefined;
    const available = persistent && node?.actions.includes(persistent.id) ? persistent : undefined;

    const modifiers = collectModifiers(base, world);
    const cultivation = available ? available.cultivation * (1 + modifiers.cultivation) : 0;
    const pools = allowEvents
      ? [...(node?.eventPools ?? []), ...(available?.eventPools ?? [])]
      : [];

    const result = advance(base, world, wholeDays, pools, cultivation, rng, {
      eventChance: allowEvents ? world.backgroundEventChancePerDay : 0,
      minGap: world.backgroundEventGapDays * state.speed,
    });

    return {
      state: { ...result.state, rng: rng.snapshot() },
      pending: result.pending,
      strategyReport: createStrategyReport(base.day),
    };
  }

  /** 策略开启：逐日「先评估策略（共用纯函数）→ 推 1 修仙日」，在线 tick 与离线补算同一评估入口 */
  let current = base;
  let nextPending: PendingEvent | null = null;
  let report = createStrategyReport(base.day);
  const minGap = world.backgroundEventGapDays * state.speed;
  const eventChance = allowEvents ? world.backgroundEventChancePerDay : 0;

  for (let i = 0; i < wholeDays; i += 1) {
    if (current.attrs.xianli <= 0) break;

    const step = evaluateStrategyStep(current, world, rng);
    current = step.state;
    report = accumulateStrategyStep(report, current.day, step);

    const node = world.map.nodes[current.location];
    const persistent = current.persistentAction ? world.actions[current.persistentAction] : undefined;
    const available = persistent && node?.actions.includes(persistent.id) ? persistent : undefined;
    const modifiers = collectModifiers(current, world);
    const cultivation = available ? available.cultivation * (1 + modifiers.cultivation) : 0;
    const pools = allowEvents
      ? [...(node?.eventPools ?? []), ...(available?.eventPools ?? [])]
      : [];

    const one = advance(current, world, 1, pools, cultivation, rng, { eventChance, minGap });
    current = one.state;
    if (one.pending) {
      const remaining = wholeDays - i - 1;
      const patched: PendingEvent = { ...one.pending, remainingDays: remaining };
      current = withPending(current, patched);
      nextPending = patched;
      break;
    }
    report = { ...report, toDay: current.day, days: Math.max(0, current.day - report.fromDay) };
  }

  return {
    state: { ...current, rng: rng.snapshot() },
    pending: nextPending,
    strategyReport: report,
  };
}

export type PerformResult =
  | { ok: true; state: GameState; pending: PendingEvent | null }
  | { ok: false; reason: ActionFailure };

export function performAction(state: GameState, world: World, actionId: string): PerformResult {
  const action = world.actions[actionId];
  if (!action) return { ok: false, reason: 'unknown-action' };

  const node = world.map.nodes[state.location];
  if (!node || !node.actions.includes(actionId)) return { ok: false, reason: 'not-available-here' };
  if (state.attrs.qili < action.qili) return { ok: false, reason: 'not-enough-qili' };

  const rng = new Rng(state.rng);
  const modifiers = collectModifiers(state, world);
  const start: GameState = {
    ...state,
    attrs: { ...state.attrs, qili: state.attrs.qili - action.qili },
  };

  const chance = world.eventChancePerDay * Math.min(1, REFERENCE_ACTION_DAYS / Math.max(1, action.days));
  const minGap = Math.max(world.eventMinGapDays, action.days / MAX_EVENTS_PER_ACTION);
  const pools = [...node.eventPools, ...action.eventPools];
  const cultivation = action.cultivation * (1 + modifiers.cultivation);

  /** 地方事件循环（C-020）：满足条件的事件优先于随机事件；本次行动不触发随机事件 */
  const incident = matchIncident(start, world, actionId);
  const incidentEvent = incident ? world.events.find((event) => event.id === incident.eventId) : undefined;
  if (incident && incidentEvent) {
    const quiet = advance(start, world, action.days, pools, cultivation, rng, {
      eventChance: 0,
      minGap: Number.POSITIVE_INFINITY,
    });
    /** 行动期间恰逢红尘劫：红尘劫优先，地方事件留待下次匹配行动 */
    if (quiet.pending) {
      return { ok: true, state: { ...quiet.state, rng: rng.snapshot() }, pending: quiet.pending };
    }
    const applied = startIncident(quiet.state, world, incident, rng);
    const placeName = world.map.nodes[applied.state.location]?.name ?? applied.state.location;
    const npcName = incident.npc
      ? world.npcs.find((npc) => npc.id === incident.npc)?.name ?? null
      : null;
    const conflict = initialConflict(incidentEvent);
    const pending: PendingEvent = {
      def: incidentEvent,
      view: presentEvent(applied.state, incidentEvent, placeName, npcName, conflict, world),
      remainingDays: 0,
      pools: [],
      cultivation: 0,
      eventChance: 0,
      minGap: 0,
      npcName,
      conflict,
    };
    return { ok: true, state: { ...withPending(applied.state, pending), rng: rng.snapshot() }, pending };
  }

  const result = advance(start, world, action.days, pools, cultivation, rng, {
    eventChance: chance,
    minGap,
  });

  return { ok: true, state: { ...result.state, rng: rng.snapshot() }, pending: result.pending };
}

export interface ResolveResult {
  state: GameState;
  pending: PendingEvent | null;
  /**
   * 多幕链显式接续标记（C-022）：当本选项结算后需立即衔接下一张 chainOnly 事件卡时非 null；
   * UI（choose）据此跳过中间 resultView 直接展示下一幕。正常结束或非链式新事件恒为 null。
   */
  chainedNext?: PendingEvent | null;
  deltas: EffectDelta[];
  check: CheckOutcome | null;
  /** 多回合冲突本回合的结果摘要；普通事件为 null */
  conflict: ConflictResolution | null;
  /** 秘境岔路 / 词缀等系统附加提示（可选展示为气泡） */
  notices?: string[];
}

/** 结算事件选项，并在必要时继续推进剩余天数（可能再次触发事件） */
export function resolvePending(
  state: GameState,
  world: World,
  pending: PendingEvent,
  choiceIndex: number,
): ResolveResult {
  const rng = new Rng(state.rng);
  let current = state;
  let nextPending: PendingEvent | null = null;
  let deltas: EffectDelta[] = [];
  let check: CheckOutcome | null = null;
  let conflictResolution: ConflictResolution | null = null;

  const activeConflict = pending.def.enemy ? (pending.conflict ?? initialConflict(pending.def)) : null;

  if (activeConflict) {
    /** 下标 >= CONFLICT_KIT_BASE 的是构筑联动选项（C-018），其余为事件自带选项 */
    const resolved =
      choiceIndex >= CONFLICT_KIT_BASE
        ? resolveConflictKitChoice(state, pending.def, activeConflict, choiceIndex, rng, world)
        : resolveConflictChoice(state, pending.def, activeConflict, choiceIndex, rng, world);
    current = resolved.state;
    deltas = resolved.deltas;
    check = resolved.check;
    conflictResolution = resolved.conflict;

    /** 冲突尚未结束：保留剩余天数，构造下一回合的待决事件 */
    if (resolved.conflict.outcome === 'continue' && resolved.conflict.next) {
      const placeName = world.map.nodes[state.location]?.name ?? state.location;
      const continuing: PendingEvent = {
        def: pending.def,
        view: presentEvent(current, pending.def, placeName, pending.npcName, resolved.conflict.next, world),
        remainingDays: pending.remainingDays,
        pools: pending.pools,
        cultivation: pending.cultivation,
        eventChance: pending.eventChance,
        minGap: pending.minGap,
        npcName: pending.npcName,
        conflict: resolved.conflict.next,
      };
      return {
        state: withPending({ ...current, rng: rng.snapshot() }, continuing),
        pending: continuing,
        chainedNext: null,
        deltas,
        check,
        conflict: conflictResolution,
      };
    }
  } else {
    const resolved = resolveChoice(state, pending.def, choiceIndex, rng, world);
    current = resolved.state;
    deltas = resolved.deltas;
    check = resolved.check;
  }

  /** C-022 多幕链：按检定成败解析 next / failureNext（缺省回退 next），只跳 chainOnly 目标且不额外推进修仙日 */
  let chainedPending: PendingEvent | null = null;
  const choice = choiceIndex < CONFLICT_KIT_BASE ? pending.def.choices[choiceIndex] : undefined;
  if (choice) {
    const checkFailed = choice.check !== undefined && check !== null && !check.success;
    const targetId = checkFailed ? (choice.failureNext ?? choice.next) : choice.next;
    if (targetId) {
      const target = world.events.find(
        (event) => event.id === targetId && event.chainOnly === true,
      );
      if (target) {
        const placeName = world.map.nodes[current.location]?.name ?? current.location;
        const conflict = initialConflict(target);
        chainedPending = {
          def: target,
          view: presentEvent(current, target, placeName, pending.npcName, conflict, world),
          remainingDays: pending.remainingDays,
          pools: [...pending.pools],
          cultivation: pending.cultivation,
          eventChance: pending.eventChance,
          minGap: pending.minGap,
          npcName: pending.npcName,
          conflict,
        };
      }
    }
  }

  let notices: string[] | undefined;
  let nextChained: PendingEvent | null = chainedPending;

  if (chainedPending) {
    /** 链中接续：剩余天数暂存于 chainedPending，链尾结算后再推进；state.pendingEvent 同步记录便于读档恢复 */
    nextPending = chainedPending;
  } else {
    if (pending.remainingDays > 0) {
      const result = advance(current, world, pending.remainingDays, pending.pools, pending.cultivation, rng, {
        eventChance: pending.eventChance,
        minGap: pending.minGap,
      });
      current = result.state;
      nextPending = result.pending;
    }

    /** C-022 远航秘境：事件流程收尾时感知岔路完成 / stash 入袋 / 失败护命撤回 */
    if (current.expedition?.activeNode) {
      const settled = settleExpeditionEvent(current, world, {
        conflictOutcome: conflictResolution?.outcome ?? null,
        checkSuccess: check ? check.success : null,
      });
      current = settled.state;
      if (settled.notices.length > 0) notices = settled.notices;
      if (settled.failed) {
        nextPending = null;
        nextChained = null;
      }
    }
  }

  return {
    state: withPending({ ...current, rng: rng.snapshot() }, nextPending),
    pending: nextPending,
    chainedNext: nextChained,
    deltas,
    check,
    conflict: conflictResolution,
    ...(notices ? { notices } : {}),
  };
}

export type TravelResult =
  | { ok: true; state: GameState; path: string[]; pending: PendingEvent | null }
  | { ok: false; reason: TravelFailure };

/**
 * 旅行途中可用事件池：主图旅行会额外并入界域层「travel」事件池（渡口拖船、远航、官道劫掠等）；
 * 秘境（submap）里的节点间移动只在秘境节点自己的事件池里抽取，避免海眼 / 地宫里出现地表旅行事件。
 */
export function travelEventPools(
  node: { eventPools: readonly string[] } | undefined,
  inSubmap: boolean,
): string[] {
  if (inSubmap) return node ? [...node.eventPools] : [];
  return node ? [...node.eventPools, 'travel'] : ['travel'];
}

/** 旅行：按跳数消耗修仙日，途中可能触发事件 */
export function travelTo(state: GameState, world: World, destination: string): TravelResult {
  const moved = travel(state, world.map, destination);
  if (!moved.ok) return moved;

  const days = Math.max(1, (moved.path.length - 1) * TRAVEL_DAYS_PER_HOP);
  const node = world.map.nodes[destination];
  const rng = new Rng(state.rng);

  const persistent =
    state.persistentAction && node && !node.actions.includes(state.persistentAction)
      ? null
      : state.persistentAction;
  const departed = persistent === state.persistentAction ? moved.state : { ...moved.state, persistentAction: null };

  const result = advance(
    registerNode(departed, destination),
    world,
    days,
    travelEventPools(node, Boolean(state.submapId)),
    0,
    rng,
  );

  return {
    ok: true,
    state: { ...result.state, rng: rng.snapshot() },
    path: moved.path,
    pending: result.pending,
  };
}

/** 把待决事件写入状态，供存档使用 */
export function withPending(state: GameState, pending: PendingEvent | null): GameState {
  return {
    ...state,
    pendingEvent:
      pending && !pending.dialogue && !pending.hook
        ? {
          eventId: pending.def.id,
          remainingDays: pending.remainingDays,
          pools: pending.pools,
          cultivation: pending.cultivation,
          eventChance: pending.eventChance,
          minGap: pending.minGap,
          npcName: pending.npcName,
          conflict: pending.conflict ?? null,
        }
      : null,
  };
}

/** 从存档记录重建待决事件；事件已不在内容中时返回 null */
export function restorePending(state: GameState, world: World): PendingEvent | null {
  const record = state.pendingEvent;
  if (!record) return null;

  const def = world.events.find((event) => event.id === record.eventId);
  if (!def) return null;

  const stored = record.conflict;
  const conflict: ConflictState | null = def.enemy
    ? stored
      ? {
          round: stored.round,
          enemyHp: stored.enemyHp,
          intentIndex: stored.intentIndex,
          used: [...stored.used],
          cooldowns: stored.cooldowns ? { ...stored.cooldowns } : {},
        }
      : initialConflict(def)
    : null;

  const placeName = world.map.nodes[state.location]?.name ?? state.location;
  return {
    def,
    view: presentEvent(state, def, placeName, record.npcName, conflict, world),
    remainingDays: record.remainingDays,
    pools: record.pools,
    cultivation: record.cultivation,
    eventChance: record.eventChance,
    minGap: record.minGap,
    npcName: record.npcName,
    conflict,
  };
}
