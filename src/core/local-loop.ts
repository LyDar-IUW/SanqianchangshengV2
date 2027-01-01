import { z } from 'zod';
import { EffectSchema, applyEffects, type EffectDelta } from './effects';
import { isEventAvailable, stateContext } from './event';
import { evaluate } from './expr';
import { grantItems } from './item';
import { QuestTaskSchema, taskProgress, type QuestSignal, type QuestTask } from './quest';
import { Rng } from './rng';
import type { CommissionRecord, GameState } from './state';
import type { World } from './world';

/** 地方阵营阶位（C-020）：value 为达到该阶所需声望，首阶必须为 0 且严格递增 */
export const FactionTierSchema = z.object({
  name: z.string().min(1),
  value: z.number().int().min(0),
});
export type FactionTierDef = z.infer<typeof FactionTierSchema>;

export const FactionDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  tiers: z.array(FactionTierSchema).min(1),
});
export type FactionDef = z.infer<typeof FactionDefSchema>;

/** 地方委托（C-020）：可重复接取的任务；步骤复用 QuestTask，完成自动交付 */
export const CommissionDefSchema = z.object({
  id: z.string().min(1),
  faction: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  /** 接取地点：必须在当前地点才能接取 */
  node: z.string().min(1).optional(),
  /** 发布人：须已结识且健在 */
  npc: z.string().min(1).optional(),
  cond: z.string().min(1).optional(),
  minRenown: z.number().int().min(0).optional(),
  tasks: z.array(QuestTaskSchema).min(1),
  rewards: z.array(EffectSchema).default([]),
  renown: z.number().int().min(0).optional(),
  /** 完成后多少日可再接；缺省 0（立即刷新） */
  cooldownDays: z.number().int().min(0).optional(),
  /** 一次性委托：完成即永久完成 */
  once: z.boolean().optional(),
});
export type CommissionDef = z.infer<typeof CommissionDefSchema>;

/** 地方事件循环（C-020）：执行匹配的地点行动时强制触发引用事件 */
export const LoopIncidentSchema = z.object({
  id: z.string().min(1),
  faction: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  /** 指向本图事件表的现有事件 id */
  eventId: z.string().min(1),
  node: z.string().min(1).optional(),
  action: z.string().min(1).optional(),
  npc: z.string().min(1).optional(),
  minRenown: z.number().int().min(0).optional(),
  cond: z.string().min(1).optional(),
  renown: z.number().int().min(0).optional(),
  rewards: z.array(EffectSchema).default([]),
  cooldownDays: z.number().int().min(0).optional(),
  once: z.boolean().optional(),
});
export type LoopIncidentDef = z.infer<typeof LoopIncidentSchema>;

export const LocalLoopFileSchema = z.object({
  factions: z.array(FactionDefSchema).default([]),
  commissions: z.array(CommissionDefSchema).default([]),
  incidents: z.array(LoopIncidentSchema).default([]),
});
export type LocalLoopFile = z.infer<typeof LocalLoopFileSchema>;

/** 当前声望所处阶位：取满足 value ≤ renown 的最高阶 */
export function factionTier(def: FactionDef, renown: number): FactionTierDef {
  let current: FactionTierDef = def.tiers[0] ?? { name: '', value: 0 };
  for (const tier of def.tiers) {
    if (renown >= tier.value) current = tier;
  }
  return current;
}

/** 下一阶；已满阶返回 null */
export function nextFactionTier(def: FactionDef, renown: number): FactionTierDef | null {
  for (const tier of def.tiers) {
    if (tier.value > renown) return tier;
  }
  return null;
}

/** 增加（或减少）阵营声望；下限 0 */
export function addRenown(state: GameState, factionId: string, amount: number): GameState {
  if (amount === 0) return state;
  const before = state.localRenown[factionId] ?? 0;
  const after = Math.max(0, before + amount);
  if (after === before) return state;
  return { ...state, localRenown: { ...state.localRenown, [factionId]: after } };
}

export type CommissionStatus = 'available' | 'active' | 'cooldown' | 'done' | 'locked';
export type CommissionBlock = 'cond' | 'renown' | 'npc' | 'location';

export interface CommissionView {
  def: CommissionDef;
  status: CommissionStatus;
  /** status === 'locked' 时的不可接原因 */
  block: CommissionBlock | null;
  progress: Record<string, number>;
  /** 冷却中可再接的日期 */
  readyDay: number | null;
  completedCount: number;
}

/** 委托当前视图：接取前置 / 进行中 / 冷却 / 一次性完成 */
export function commissionView(state: GameState, world: World, def: CommissionDef): CommissionView {
  const record = state.commissions[def.id];
  const completedCount = record?.completedCount ?? 0;

  if (record?.status === 'active') {
    return { def, status: 'active', block: null, progress: record.progress, readyDay: null, completedCount };
  }
  if (record?.status === 'done') {
    return { def, status: 'done', block: null, progress: {}, readyDay: null, completedCount };
  }
  if (record?.status === 'cooldown' && state.day < (record.readyDay ?? 0)) {
    return {
      def,
      status: 'cooldown',
      block: null,
      progress: {},
      readyDay: record.readyDay ?? 0,
      completedCount,
    };
  }

  if (def.cond && !evaluate(def.cond, stateContext(state, world.tide?.periodDays))) {
    return { def, status: 'locked', block: 'cond', progress: {}, readyDay: null, completedCount };
  }
  const renown = state.localRenown[def.faction] ?? 0;
  if (renown < (def.minRenown ?? 0)) {
    return { def, status: 'locked', block: 'renown', progress: {}, readyDay: null, completedCount };
  }
  if (def.npc) {
    const npcRecord = state.npcs[def.npc];
    const npcDef = world.npcs.find((npc) => npc.id === def.npc);
    if (!npcDef || !npcRecord || npcRecord.alive === false) {
      return { def, status: 'locked', block: 'npc', progress: {}, readyDay: null, completedCount };
    }
  }
  if (def.node && state.location !== def.node) {
    return { def, status: 'locked', block: 'location', progress: {}, readyDay: null, completedCount };
  }
  return { def, status: 'available', block: null, progress: {}, readyDay: null, completedCount };
}

export type CommissionFailure = 'unknown-commission' | 'active' | 'done' | 'cooldown' | CommissionBlock;
export type AcceptCommissionResult =
  | { ok: true; state: GameState }
  | { ok: false; reason: CommissionFailure };

/** 接取地方委托：只改记录；进度由随后的 syncCommissions 推进 */
export function acceptCommission(state: GameState, world: World, id: string): AcceptCommissionResult {
  const def = (world.loops?.commissions ?? []).find((candidate) => candidate.id === id);
  if (!def) return { ok: false, reason: 'unknown-commission' };

  const view = commissionView(state, world, def);
  if (view.status === 'active') return { ok: false, reason: 'active' };
  if (view.status === 'done') return { ok: false, reason: 'done' };
  if (view.status === 'cooldown') return { ok: false, reason: 'cooldown' };
  if (view.status === 'locked') return { ok: false, reason: view.block ?? 'cond' };

  const previous = state.commissions[id];
  const record: CommissionRecord = {
    status: 'active',
    progress: {},
    acceptedDay: state.day,
    completedCount: previous?.completedCount ?? 0,
  };
  return { ok: true, state: { ...state, commissions: { ...state.commissions, [id]: record } } };
}

export interface CommissionSyncResult {
  state: GameState;
  completed: CommissionDef[];
  rewards: EffectDelta[];
}

/**
 * 同步地方委托：推进 active 委托的步骤进度；全部完成时自动交付（奖励 + 声望），
 * 一次性委托记为 done，可重复委托进入 cooldown 并在到期后可再接。
 * 与任务共用 QuestSignal，使用状态里的实时值（地点 / 背包 / 旗标等）。
 */
export function syncCommissions(state: GameState, world: World, signal: QuestSignal): CommissionSyncResult {
  const defs = world.loops?.commissions ?? [];
  if (defs.length === 0) return { state, completed: [], rewards: [] };

  let next = state;
  const commissions: Record<string, CommissionRecord> = { ...state.commissions };
  const completed: CommissionDef[] = [];
  const rewards: EffectDelta[] = [];
  const rng = new Rng(state.rng);
  let rngUsed = false;

  for (const def of defs) {
    const record = commissions[def.id];
    if (!record || record.status !== 'active') continue;

    const progress: Record<string, number> = { ...record.progress };
    for (const task of def.tasks) {
      progress[task.id] = taskProgress(task, progress[task.id] ?? 0, next, signal);
    }
    const done = def.tasks.length > 0 && def.tasks.every((task) => (progress[task.id] ?? 0) >= task.count);

    if (!done) {
      const changed = def.tasks.some((task) => (progress[task.id] ?? 0) !== (record.progress[task.id] ?? 0));
      if (changed) {
        commissions[def.id] = { ...record, progress };
        next = { ...next, commissions };
      }
      continue;
    }

    const completedCount = record.completedCount + 1;
    commissions[def.id] = def.once
      ? { status: 'done', progress: {}, acceptedDay: record.acceptedDay, completedCount }
      : {
          status: 'cooldown',
          progress: {},
          acceptedDay: record.acceptedDay,
          readyDay: next.day + (def.cooldownDays ?? 0),
          completedCount,
        };
    next = { ...next, commissions };

    if ((def.renown ?? 0) > 0) next = addRenown(next, def.faction, def.renown ?? 0);
    if (def.rewards.length > 0) {
      const outcome = applyEffects(next, def.rewards, rng, {
        grantItem: (current, defId, count, roll) => grantItems(current, world, defId, count, roll),
      });
      next = outcome.state;
      rewards.push(...outcome.deltas);
      rngUsed = true;
    }
    completed.push(def);
  }

  if (next === state) return { state, completed: [], rewards: [] };
  return { state: rngUsed ? { ...next, rng: rng.snapshot() } : next, completed, rewards };
}

export type IncidentStatus = 'ready' | 'locked' | 'cooldown' | 'done';

export interface IncidentView {
  def: LoopIncidentDef;
  status: IncidentStatus;
  block: 'renown' | 'cond' | null;
  /** 冷却中还余多少日 */
  remainingDays: number;
}

/** 地方事件视图：一次完成 / 声望或条件未足 / 冷却 / 可触发 */
export function incidentView(state: GameState, world: World, def: LoopIncidentDef): IncidentView {
  const last = state.localIncidents[def.id];
  if (def.once && last !== undefined) return { def, status: 'done', block: null, remainingDays: 0 };

  const renown = state.localRenown[def.faction] ?? 0;
  if (renown < (def.minRenown ?? 0)) return { def, status: 'locked', block: 'renown', remainingDays: 0 };
  if (def.cond && !evaluate(def.cond, stateContext(state, world.tide?.periodDays))) {
    return { def, status: 'locked', block: 'cond', remainingDays: 0 };
  }

  if (last !== undefined && (def.cooldownDays ?? 0) > 0) {
    const ready = last + (def.cooldownDays ?? 0);
    if (state.day < ready) {
      return { def, status: 'cooldown', block: null, remainingDays: Math.ceil(ready - state.day) };
    }
  }

  const eventDef = world.events.find((event) => event.id === def.eventId);
  if (!eventDef || !isEventAvailable(state, eventDef, world.tide?.periodDays)) {
    return { def, status: 'locked', block: 'cond', remainingDays: 0 };
  }
  return { def, status: 'ready', block: null, remainingDays: 0 };
}

/** 主动行动匹配的地方事件：按 incidents 顺序取第一条满足全部条件的 */
export function matchIncident(state: GameState, world: World, actionId: string): LoopIncidentDef | null {
  for (const def of world.loops?.incidents ?? []) {
    if (def.action && def.action !== actionId) continue;
    if (def.node && state.location !== def.node) continue;
    if (incidentView(state, world, def).status !== 'ready') continue;
    return def;
  }
  return null;
}

export interface IncidentStartOutcome {
  state: GameState;
  deltas: EffectDelta[];
}

/** 地方事件触发瞬间：记录触发日、立即结算声望与奖励（事件卡本身仍按普通事件结算） */
export function startIncident(
  state: GameState,
  world: World,
  def: LoopIncidentDef,
  rng: Rng,
): IncidentStartOutcome {
  let next: GameState = {
    ...state,
    localIncidents: { ...state.localIncidents, [def.id]: state.day },
  };
  const deltas: EffectDelta[] = [];

  if ((def.renown ?? 0) > 0) next = addRenown(next, def.faction, def.renown ?? 0);
  if (def.rewards.length > 0) {
    const outcome = applyEffects(next, def.rewards, rng, {
      grantItem: (current, defId, count, roll) => grantItems(current, world, defId, count, roll),
    });
    next = outcome.state;
    deltas.push(...outcome.deltas);
  }

  return { state: next, deltas };
}

/** 委托步骤视图辅助：返回步骤 + 当前进度（夹紧到 0…count），供面板与测试共用 */
export function commissionTaskLines(
  def: CommissionDef,
  progress: Record<string, number>,
): { task: QuestTask; value: number; done: boolean }[] {
  return def.tasks.map((task) => {
    const value = Math.min(task.count, Math.max(0, progress[task.id] ?? 0));
    return { task, value, done: value >= task.count };
  });
}
