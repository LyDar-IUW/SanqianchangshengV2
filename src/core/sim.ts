import { REALM_COUNT, cultivationPerDay, faliMax, xianliMax, xiuweiNeed } from './balance';
import { accumulateDays } from './clock';
import type { EffectDelta } from './effects';
import { presentEvent, resolveChoice, selectEvent, type EventDef, type EventView } from './event';
import { ageNpcs, meetNpcs } from './npc';
import { Rng } from './rng';
import type { GameState } from './state';
import { travel, type TravelFailure } from './travel';
import type { World } from './world';

const QILI_RECOVERY_DAYS = 60;
const FALI_RECOVERY_DAYS = 30;
const TRAVEL_DAYS_PER_HOP = 2;
/** 红尘劫：每 10 修仙年一次 */
const HONGCHEN_INTERVAL = 3600;

export interface PendingEvent {
  def: EventDef;
  view: EventView;
  /** 事件暂停后尚未推进的剩余天数 */
  remainingDays: number;
  pools: string[];
  cultivation: number;
  npcName: string | null;
}

export interface AdvanceResult {
  state: GameState;
  pending: PendingEvent | null;
}

/** 小境自动突破；大境之末需手动突破（待 M1 实现），修为封顶在需求值 */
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

function stepDay(state: GameState, cultivation: number): GameState {
  const next: GameState = { ...state, attrs: { ...state.attrs } };

  next.day += 1;
  next.attrs.qili = Math.min(
    next.attrs.qiliMax,
    next.attrs.qili + next.attrs.qiliMax / QILI_RECOVERY_DAYS,
  );
  next.attrs.fali = Math.min(
    next.attrs.faliMax,
    next.attrs.fali + next.attrs.faliMax / FALI_RECOVERY_DAYS,
  );
  if (cultivation > 0) next.xiuwei += cultivation * cultivationPerDay(next.realm);

  return breakthroughIfReady(next);
}

function lastEventDay(state: GameState): number {
  let last = Number.NEGATIVE_INFINITY;
  for (const day of Object.values(state.eventLog)) last = Math.max(last, day);
  return last;
}

/** 红尘劫：每 10 修仙年一次，只在结识过故人后触发；有已故故人时改用悼亡事件池 */
function hongchenEvent(
  state: GameState,
  world: World,
  rng: Rng,
): { def: EventDef; view: EventView; npcName: string } | null {
  if (state.day === 0 || state.day % HONGCHEN_INTERVAL !== 0) return null;

  const met = world.npcs.filter((def) => state.npcs[def.id] !== undefined);
  if (met.length === 0) return null;

  const dead = met.filter((def) => state.npcs[def.id]?.alive === false);
  const def = selectEvent(state, world.events, [dead.length > 0 ? 'hongchen_death' : 'hongchen'], rng);
  if (!def) return null;

  const npc = rng.pick('npc', dead.length > 0 ? dead : met);
  const placeName = world.map.nodes[state.location]?.name ?? state.location;
  return { def, view: presentEvent(state, def, placeName, npc.name), npcName: npc.name };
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
): AdvanceResult {
  let current = state;
  const gapFrom = lastEventDay(state);

  for (let i = 0; i < days; i++) {
    current = ageNpcs(stepDay(current, cultivation), world.npcs);

    const hongchen = hongchenEvent(current, world, rng);
    if (hongchen) {
      const pending: PendingEvent = {
        def: hongchen.def,
        view: hongchen.view,
        remainingDays: days - i - 1,
        pools: [...pools],
        cultivation,
        npcName: hongchen.npcName,
      };
      return { state: withPending(meetNpcs(current, world.npcs), pending), pending };
    }

    if (current.day - gapFrom < world.eventMinGapDays) continue;
    if (!rng.chance('event', world.eventChancePerDay)) continue;

    const def = selectEvent(current, world.events, pools, rng);
    if (!def) continue;

    const placeName = world.map.nodes[current.location]?.name ?? current.location;
    const pending: PendingEvent = {
      def,
      view: presentEvent(current, def, placeName),
      remainingDays: days - i - 1,
      pools: [...pools],
      cultivation,
      npcName: null,
    };
    return { state: withPending(meetNpcs(current, world.npcs), pending), pending };
  }

  return { state: withPending(meetNpcs(current, world.npcs), null), pending: null };
}

export type ActionFailure = 'unknown-action' | 'not-available-here' | 'not-enough-qili';

export interface BackgroundResult {
  state: GameState;
  pending: PendingEvent | null;
}

/**
 * 背景时钟推进：先把不足一日的余数累积起来，只把完整修仙日交给逐日模拟。
 * 在线与离线都走这里，区别只在传入的修仙日数由谁换算。
 */
export function advanceBackground(state: GameState, world: World, days: number): BackgroundResult {
  const { wholeDays, carry } = accumulateDays(state.timeCarry, days);
  const base: GameState = { ...state, timeCarry: carry };
  if (wholeDays <= 0) return { state: base, pending: null };

  const rng = new Rng(state.rng);
  const node = world.map.nodes[base.location];
  const result = advance(base, world, wholeDays, node ? [...node.eventPools] : [], 0, rng);

  return { state: { ...result.state, rng: rng.snapshot() }, pending: result.pending };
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
  const start: GameState = {
    ...state,
    attrs: { ...state.attrs, qili: state.attrs.qili - action.qili },
  };

  const result = advance(
    start,
    world,
    action.days,
    [...node.eventPools, ...action.eventPools],
    action.cultivation,
    rng,
  );

  return { ok: true, state: { ...result.state, rng: rng.snapshot() }, pending: result.pending };
}

export interface ResolveResult {
  state: GameState;
  pending: PendingEvent | null;
  deltas: EffectDelta[];
}

/** 结算事件选项，并在必要时继续推进剩余天数（可能再次触发事件） */
export function resolvePending(
  state: GameState,
  world: World,
  pending: PendingEvent,
  choiceIndex: number,
): ResolveResult {
  const rng = new Rng(state.rng);
  const resolved = resolveChoice(state, pending.def, choiceIndex, rng);

  let current = resolved.state;
  let nextPending: PendingEvent | null = null;

  if (pending.remainingDays > 0) {
    const result = advance(
      current,
      world,
      pending.remainingDays,
      pending.pools,
      pending.cultivation,
      rng,
    );
    current = result.state;
    nextPending = result.pending;
  }

  return {
    state: withPending({ ...current, rng: rng.snapshot() }, nextPending),
    pending: nextPending,
    deltas: resolved.deltas,
  };
}

export type TravelResult =
  | { ok: true; state: GameState; path: string[]; pending: PendingEvent | null }
  | { ok: false; reason: TravelFailure };

/** 把待决事件写入状态，供存档使用 */
export function withPending(state: GameState, pending: PendingEvent | null): GameState {
  return {
    ...state,
    pendingEvent: pending
      ? {
          eventId: pending.def.id,
          remainingDays: pending.remainingDays,
          pools: pending.pools,
          cultivation: pending.cultivation,
          npcName: pending.npcName,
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

  const placeName = world.map.nodes[state.location]?.name ?? state.location;
  return {
    def,
    view: presentEvent(state, def, placeName, record.npcName),
    remainingDays: record.remainingDays,
    pools: record.pools,
    cultivation: record.cultivation,
    npcName: record.npcName,
  };
}

/** 旅行：按跳数消耗修仙日，途中可能触发事件 */
export function travelTo(state: GameState, world: World, destination: string): TravelResult {
  const moved = travel(state, world.map, destination);
  if (!moved.ok) return moved;

  const days = Math.max(1, (moved.path.length - 1) * TRAVEL_DAYS_PER_HOP);
  const node = world.map.nodes[destination];
  const rng = new Rng(state.rng);

  const result = advance(
    moved.state,
    world,
    days,
    node ? [...node.eventPools, 'travel'] : ['travel'],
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
