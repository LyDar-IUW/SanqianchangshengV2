import { z } from 'zod';
import { DAYS_PER_YEAR } from './clock';
import type { GameState } from './state';

export const NpcDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  role: z.string().min(1),
  realm: z.number().int().min(0).max(39),
  /** 寿元（修仙年） */
  lifespan: z.number().int().min(1),
  node: z.string().min(1),
  relation: z.number().int().min(-100).max(100),
  note: z.string().min(1),
});

export type NpcDef = z.infer<typeof NpcDefSchema>;

/** 在当前地点与常驻人物相遇：首次相遇记入故人录，之后更新最后相见 */
export function meetNpcs(state: GameState, defs: readonly NpcDef[]): GameState {
  const here = defs.filter((def) => def.node === state.location);
  if (here.length === 0) return state;

  const npcs = { ...state.npcs };
  for (const def of here) {
    const record = npcs[def.id];
    npcs[def.id] = {
      relation: record?.relation ?? def.relation,
      lastSeenDay: state.day,
      alive: record?.alive ?? true,
      deathDay: record?.deathDay ?? null,
    };
  }

  return { ...state, npcs };
}

/** 按寿元判定人物生死；寿元以修仙年计，游戏内时间超过寿元即视为坐化 */
export function ageNpcs(state: GameState, defs: readonly NpcDef[]): GameState {
  const npcs = { ...state.npcs };
  let changed = false;

  for (const def of defs) {
    const record = npcs[def.id];
    if (!record || !record.alive) continue;

    const deathDay = def.lifespan * DAYS_PER_YEAR;
    if (state.day <= deathDay) continue;

    npcs[def.id] = { ...record, alive: false, deathDay };
    changed = true;
  }

  return changed ? { ...state, npcs } : state;
}

/** 关系分级：内部仍存数值，展示与判定用分级 */
export type RelationTier = '陌生' | '相识' | '故交' | '生死之交';

export function relationTier(relation: number): RelationTier {
  if (relation >= 80) return '生死之交';
  if (relation >= 50) return '故交';
  if (relation >= 20) return '相识';
  return '陌生';
}

export interface NpcView {
  id: string;
  name: string;
  role: string;
  realm: number;
  lifespan: number;
  relation: number;
  alive: boolean;
  lastSeenDay: number;
  note: string;
}

export function npcView(def: NpcDef, record: GameState['npcs'][string] | undefined): NpcView | null {
  if (!record) return null;
  return {
    id: def.id,
    name: def.name,
    role: def.role,
    realm: def.realm,
    lifespan: def.lifespan,
    relation: record.relation,
    alive: record.alive,
    lastSeenDay: record.lastSeenDay,
    note: def.note,
  };
}
