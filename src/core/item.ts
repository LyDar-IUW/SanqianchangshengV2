import { z } from 'zod';
import { EffectSchema, applyEffects, type Effect, type EffectDelta } from './effects';
import type { Rng } from './rng';
import type { GameState } from './state';

export const QUALITY_IDS = ['lower', 'middle', 'upper', 'supreme', 'immortal'] as const;
export type QualityId = (typeof QUALITY_IDS)[number];

export const QUALITY_LABEL: Record<QualityId, string> = {
  lower: '下品',
  middle: '中品',
  upper: '上品',
  supreme: '极品',
  immortal: '仙品',
};

/** 品质决定词条槽位上限（前缀 / 后缀）；冲突规则用「同组互斥 + 槽位上限」 */
const AFFIX_SLOTS: Record<QualityId, { prefix: number; suffix: number }> = {
  lower: { prefix: 0, suffix: 0 },
  middle: { prefix: 1, suffix: 0 },
  upper: { prefix: 1, suffix: 1 },
  supreme: { prefix: 2, suffix: 1 },
  immortal: { prefix: 2, suffix: 2 },
};

/** 品质上限随境界开放：初期拿不到上品仙器 */
export function qualityCap(realmIndex: number): QualityId {
  if (realmIndex >= 28) return 'immortal';
  if (realmIndex >= 16) return 'supreme';
  if (realmIndex >= 8) return 'upper';
  if (realmIndex >= 4) return 'middle';
  return 'lower';
}

export const ItemKindSchema = z.enum(['material', 'pill', 'weapon']);
export type ItemKind = z.infer<typeof ItemKindSchema>;

export const ModifierSchema = z.object({
  target: z.enum(['cultivation', 'breakthrough']),
  value: z.number(),
});

export type Modifier = z.infer<typeof ModifierSchema>;

export const ItemDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: ItemKindSchema,
  description: z.string().min(1),
  /** 使用后的效果（丹药） */
  useEffects: z.array(EffectSchema),
  /** 装备后的修正（仙器） */
  equipModifiers: z.array(ModifierSchema),
});

export type ItemDef = z.infer<typeof ItemDefSchema>;

export const AffixTierSchema = z.object({
  tier: z.number().int().min(1),
  weight: z.number().positive(),
  modifiers: z.array(ModifierSchema),
});

export const AffixDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  slot: z.enum(['prefix', 'suffix']),
  only: z.array(ItemKindSchema).min(1),
  group: z.string().min(1),
  tiers: z.array(AffixTierSchema).min(1),
});

export type AffixDef = z.infer<typeof AffixDefSchema>;

export const ItemInstanceSchema = z.object({
  uid: z.string().min(1),
  defId: z.string().min(1),
  quality: z.enum(QUALITY_IDS),
  affixes: z.array(z.object({ id: z.string().min(1), tier: z.number().int().min(1) })),
});

export type ItemInstance = z.infer<typeof ItemInstanceSchema>;

export interface Modifiers {
  cultivation: number;
  breakthrough: number;
}

/** 按品质槽位抽取词条：同组互斥，前缀与后缀各自不超过槽位上限 */
export function rollAffixes(
  kind: ItemKind,
  quality: QualityId,
  affixes: readonly AffixDef[],
  rng: Rng,
): { id: string; tier: number }[] {
  const slots = AFFIX_SLOTS[quality];
  const picked: { id: string; tier: number }[] = [];
  const usedGroups = new Set<string>();

  for (const slot of ['prefix', 'suffix'] as const) {
    const limit = slots[slot];
    for (let i = 0; i < limit; i++) {
      const candidates = affixes.filter(
        (affix) => affix.slot === slot && affix.only.includes(kind) && !usedGroups.has(affix.group),
      );
      if (candidates.length === 0) break;

      const affix = candidates[rng.weighted('item', candidates.map((candidate) => 1))];
      if (!affix) break;

      const tier = affix.tiers[rng.weighted('item', affix.tiers.map((candidate) => candidate.weight))];
      if (!tier) break;

      usedGroups.add(affix.group);
      picked.push({ id: affix.id, tier: tier.tier });
    }
  }

  return picked;
}

export function findItem(state: GameState, uid: string): ItemInstance | undefined {
  return state.inventory.find((item) => item.uid === uid);
}

export function addItem(state: GameState, item: ItemInstance): GameState {
  return {
    ...state,
    inventory: [...state.inventory, item],
    nextUid: state.nextUid + 1,
  };
}

export function removeItem(state: GameState, uid: string): GameState {
  const equipment = state.equipment.weapon === uid ? { weapon: null } : state.equipment;
  return {
    ...state,
    inventory: state.inventory.filter((item) => item.uid !== uid),
    equipment,
  };
}

export function createInstance(
  state: GameState,
  defId: string,
  quality: QualityId,
  affixes: { id: string; tier: number }[],
): { state: GameState; item: ItemInstance } {
  const item: ItemInstance = { uid: `i${state.nextUid}`, defId, quality, affixes };
  return { state: addItem(state, item), item };
}

/** 汇总装备与词条带来的修正；丹药用完即消失，不参与修正 */
export function collectModifiers(
  state: GameState,
  items: Record<string, ItemDef>,
  affixes: readonly AffixDef[],
): Modifiers {
  const total: Modifiers = { cultivation: 0, breakthrough: 0 };

  const uid = state.equipment.weapon;
  const equipped = uid ? findItem(state, uid) : undefined;
  if (!equipped) return total;

  const def = items[equipped.defId];
  if (def) {
    for (const modifier of def.equipModifiers) total[modifier.target] += modifier.value;
  }

  for (const picked of equipped.affixes) {
    const affix = affixes.find((candidate) => candidate.id === picked.id);
    const tier = affix?.tiers.find((candidate) => candidate.tier === picked.tier);
    if (!tier) continue;
    for (const modifier of tier.modifiers) total[modifier.target] += modifier.value;
  }

  return total;
}

export type ItemFailure = 'not-found' | 'not-usable' | 'not-equippable';

export type ItemResult =
  | { ok: true; state: GameState; deltas: EffectDelta[] }
  | { ok: false; reason: ItemFailure };

export function useItem(
  state: GameState,
  items: Record<string, ItemDef>,
  uid: string,
  rng: Rng,
): ItemResult {
  const item = findItem(state, uid);
  if (!item) return { ok: false, reason: 'not-found' };

  const def = items[item.defId];
  if (!def || def.kind !== 'pill') return { ok: false, reason: 'not-usable' };

  const qualityScale = QUALITY_IDS.indexOf(item.quality) + 1;
  const effects: Effect[] = def.useEffects.map((effect) =>
    typeof effect.value === 'number'
      ? { ...effect, value: effect.value * qualityScale }
      : { ...effect, value: { min: effect.value.min * qualityScale, max: effect.value.max * qualityScale } },
  );

  const outcome = applyEffects(state, effects, rng);
  return { ok: true, state: removeItem(outcome.state, uid), deltas: outcome.deltas };
}

export function equipItem(state: GameState, items: Record<string, ItemDef>, uid: string): ItemResult {
  const item = findItem(state, uid);
  if (!item) return { ok: false, reason: 'not-found' };

  const def = items[item.defId];
  if (!def || def.kind !== 'weapon') return { ok: false, reason: 'not-equippable' };

  return { ok: true, state: { ...state, equipment: { weapon: uid } }, deltas: [] };
}
