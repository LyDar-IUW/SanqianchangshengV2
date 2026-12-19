import { registerItem } from './codex';
import {
  QUALITY_IDS,
  createInstance,
  findItem,
  removeItem,
  type ItemInstance,
  type PuppetDef,
} from './item';
import type { GameState, PuppetRecord } from './state';
import type { World } from './world';

/** 全局最多同时派驻几只傀儡（同节点另限 1 只） */
export const MAX_PUPPETS = 2;

export type DispatchPuppetFailure =
  | 'not-found'
  | 'not-puppet'
  | 'invalid-puppet'
  | 'wrong-node'
  | 'node-occupied'
  | 'limit-reached';

export type DispatchPuppetResult =
  | { ok: true; state: GameState; record: PuppetRecord }
  | { ok: false; reason: DispatchPuppetFailure };

/** 派驻傀儡：要求玩家站在 allowedNodes 内；全局 <= 2、同节点 1；不耗资源、无失败率 */
export function dispatchPuppet(state: GameState, world: World, uid: string): DispatchPuppetResult {
  const item = findItem(state, uid);
  if (!item) return { ok: false, reason: 'not-found' };

  const def = world.items[item.defId];
  if (!def || def.kind !== 'puppet') return { ok: false, reason: 'not-puppet' };
  if (!def.puppet) return { ok: false, reason: 'invalid-puppet' };
  if (!def.puppet.allowedNodes.includes(state.location)) {
    return { ok: false, reason: 'wrong-node' };
  }
  if (state.puppets[state.location]) return { ok: false, reason: 'node-occupied' };
  if (Object.keys(state.puppets).length >= MAX_PUPPETS) {
    return { ok: false, reason: 'limit-reached' };
  }

  const record: PuppetRecord = {
    item,
    sinceDay: state.day,
    workedDays: 0,
    cycleProgress: 0,
    buffer: {},
  };
  const removed = removeItem(state, uid);
  return {
    ok: true,
    state: { ...removed, puppets: { ...removed.puppets, [state.location]: record } },
    record,
  };
}

export type RecallPuppetResult =
  | {
      ok: true;
      state: GameState;
      item: ItemInstance;
      outputs: { itemId: string; count: number }[];
    }
  | { ok: false; reason: 'not-found' };

/** 召回傀儡：任意地点可召回；原样返还傀儡实例，缓冲产出按下品无词条发放 */
export function recallPuppet(state: GameState, world: World, nodeId: string): RecallPuppetResult {
  const record = state.puppets[nodeId];
  if (!record) return { ok: false, reason: 'not-found' };

  const puppets = { ...state.puppets };
  delete puppets[nodeId];
  let next: GameState = {
    ...state,
    puppets,
    inventory: [...state.inventory, record.item],
  };

  const outputs: { itemId: string; count: number }[] = [];
  for (const itemId of Object.keys(record.buffer).sort()) {
    const count = record.buffer[itemId] ?? 0;
    if (count <= 0) continue;
    if (!world.items[itemId]) continue;
    outputs.push({ itemId, count });
    for (let i = 0; i < count; i++) {
      const created = createInstance(next, itemId, 'lower', []);
      next = registerItem(created.state, created.item);
    }
  }

  return { ok: true, state: next, item: record.item, outputs };
}

export type PuppetStatus = 'working' | 'halted' | 'missing-formation' | 'starved';

function canAffordUpkeep(state: GameState, upkeep: PuppetDef['upkeep']): boolean {
  if (!upkeep) return true;
  if ((upkeep.lingshi ?? 0) > state.attrs.lingshi) return false;
  const counts = new Map<string, number>();
  for (const entry of state.inventory) {
    counts.set(entry.defId, (counts.get(entry.defId) ?? 0) + 1);
  }
  for (const need of upkeep.items ?? []) {
    if ((counts.get(need.itemId) ?? 0) < need.count) return false;
  }
  return true;
}

function consumeInventory(state: GameState, itemId: string, count: number): GameState {
  const sorted = [...state.inventory].sort(
    (a, b) => QUALITY_IDS.indexOf(a.quality) - QUALITY_IDS.indexOf(b.quality),
  );
  const removeUids = new Set<string>();
  let remaining = count;
  for (const entry of sorted) {
    if (remaining <= 0) break;
    if (entry.defId !== itemId) continue;
    removeUids.add(entry.uid);
    remaining -= 1;
  }
  return { ...state, inventory: state.inventory.filter((entry) => !removeUids.has(entry.uid)) };
}

function payUpkeep(state: GameState, upkeep: PuppetDef['upkeep']): GameState {
  if (!upkeep) return state;
  let next = state;
  const lingshi = upkeep.lingshi ?? 0;
  if (lingshi > 0) {
    next = { ...next, attrs: { ...next.attrs, lingshi: next.attrs.lingshi - lingshi } };
  }
  for (const need of upkeep.items ?? []) {
    next = consumeInventory(next, need.itemId, need.count);
  }
  return next;
}

function hasActiveFormation(state: GameState, nodeId: string): boolean {
  const formation = state.formations[nodeId];
  return Boolean(formation && formation.expiresDay > state.day);
}

/** 当前派驻状态：满期 / 缺阵 / 给养不足（周期开始时）/ 值守中 */
export function puppetStatus(state: GameState, world: World, nodeId: string): PuppetStatus | null {
  const record = state.puppets[nodeId];
  if (!record) return null;
  const def = world.items[record.item.defId];
  if (!def?.puppet) return null;
  if (record.workedDays >= def.puppet.maxDays) return 'halted';
  if (def.puppet.requiresFormation && !hasActiveFormation(state, nodeId)) {
    return 'missing-formation';
  }
  if (record.cycleProgress === 0 && !canAffordUpkeep(state, def.puppet.upkeep)) {
    return 'starved';
  }
  return 'working';
}

/**
 * 逐日傀儡结算：由 advance 每日调用（在线行动与离线补算共用，保证结果一致）。
 * 顺序：满期停工 → 缺阵停工 → 周期开始扣供养（不足则停工）→ 工作一天 → 完整周期末产出进缓冲。
 * 无随机事件、不消耗 RNG。
 */
export function settlePuppetsDay(state: GameState, world: World): GameState {
  const nodeIds = Object.keys(state.puppets);
  if (nodeIds.length === 0) return state;

  let next = state;
  const puppets: Record<string, PuppetRecord> = { ...state.puppets };
  let changed = false;

  for (const nodeId of [...nodeIds].sort()) {
    const record = puppets[nodeId];
    if (!record) continue;
    const def = world.items[record.item.defId];
    if (!def?.puppet) continue;
    const config = def.puppet;

    if (record.workedDays >= config.maxDays) continue;
    if (config.requiresFormation && !hasActiveFormation(next, nodeId)) {
      continue;
    }

    if (record.cycleProgress === 0) {
      if (!canAffordUpkeep(next, config.upkeep)) continue;
      next = payUpkeep(next, config.upkeep);
    }

    const workedDays = record.workedDays + 1;
    let cycleProgress = record.cycleProgress + 1;
    let buffer = record.buffer;
    if (cycleProgress >= config.cycleDays) {
      buffer = { ...buffer };
      for (const output of config.outputs) {
        buffer[output.itemId] = (buffer[output.itemId] ?? 0) + output.count;
      }
      cycleProgress = 0;
    }

    puppets[nodeId] = { ...record, workedDays, cycleProgress, buffer };
    changed = true;
  }

  if (!changed) return state;
  return { ...next, puppets };
}
