import { findItem, removeItem, type ItemDef } from './item';
import type { FormationRecord, GameState } from './state';
import type { World } from './world';

export type DeployFormationFailure = 'not-found' | 'not-formation' | 'invalid-formation';

export interface DeployFormationSuccess {
  ok: true;
  state: GameState;
  record: FormationRecord;
  def: ItemDef;
  /** 被替换掉的旧阵法（如有） */
  replaced: FormationRecord | null;
}

export type DeployFormationResult =
  | DeployFormationSuccess
  | { ok: false; reason: DeployFormationFailure };

/**
 * 在当前地点布置阵盘：消耗阵盘，阵法从当日起持续 formation.days 天，
 * 只对所在地点生效；同一地点只能保留一座，后布置的覆盖旧的。
 */
export function deployFormation(state: GameState, world: World, uid: string): DeployFormationResult {
  const item = findItem(state, uid);
  if (!item) return { ok: false, reason: 'not-found' };

  const def = world.items[item.defId];
  if (!def || def.kind !== 'formation' || !def.formation) {
    return { ok: false, reason: 'not-formation' };
  }
  if (def.formation.days < 1 || def.formation.modifiers.length === 0) {
    return { ok: false, reason: 'invalid-formation' };
  }

  const record: FormationRecord = {
    defId: item.defId,
    expiresDay: state.day + def.formation.days,
  };
  const replaced = state.formations[state.location] ?? null;
  const removed = removeItem(state, uid);

  return {
    ok: true,
    state: {
      ...removed,
      formations: { ...removed.formations, [state.location]: record },
    },
    record,
    def,
    replaced,
  };
}

export interface ActiveFormation {
  def: ItemDef;
  record: FormationRecord;
  remainingDays: number;
}

/** 当前地点仍在生效的阵法；没有或已到期返回 null */
export function activeFormation(state: GameState, world: World): ActiveFormation | null {
  const record = state.formations[state.location];
  if (!record || record.expiresDay <= state.day) return null;

  const def = world.items[record.defId];
  if (!def?.formation) return null;

  return { def, record, remainingDays: record.expiresDay - state.day };
}
