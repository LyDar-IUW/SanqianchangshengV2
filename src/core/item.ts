import { z } from 'zod';
import { bondedBonus, nurtureCap } from './bonded-rules';
import { DANDU_MAX, danduGain, medicineTolerance } from './dandu';
import { registerItem } from './codex';
import { EffectSchema, applyEffects, type Effect, type EffectDelta } from './effects';
import type { Rng } from './rng';
import type { GameState } from './state';
import type { World } from './world';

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
export const AFFIX_SLOTS: Record<QualityId, { prefix: number; suffix: number }> = {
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

export const ItemKindSchema = z.enum([
  'material',
  'pill',
  'weapon',
  'tool',
  'manual',
  'talisman',
  'formation',
  'puppet',
  'artifact',
]);
export type ItemKind = z.infer<typeof ItemKindSchema>;

/** 工具提供的百艺能力：持有即可使用对应百艺，与身份、地点无关 */
export const ToolGrantSchema = z.enum([
  'alchemy',
  'farming',
  'forging',
  'talisman',
  'formation',
]);
export type ToolGrant = z.infer<typeof ToolGrantSchema>;

export const ModifierSchema = z.object({
  target: z.enum(['cultivation', 'breakthrough', 'recovery', 'yield']),
  value: z.number(),
});

export type Modifier = z.infer<typeof ModifierSchema>;

export const MarkDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  modifiers: z.array(ModifierSchema),
});

export type MarkDef = z.infer<typeof MarkDefSchema>;

/** 阵盘布下的阵法：持续天数与常驻修正（只在所在地点、且未到期时生效） */
export const FormationDefSchema = z.object({
  days: z.number().int().min(1),
  modifiers: z.array(ModifierSchema).min(1),
});
export type FormationDef = z.infer<typeof FormationDefSchema>;

const PuppetUpkeepSchema = z.object({
  lingshi: z.number().int().min(0).optional(),
  items: z
    .array(z.object({ itemId: z.string().min(1), count: z.number().int().min(1) }))
    .optional(),
});

/** 傀儡派驻配置：可派驻节点、工作周期、驻留上限、供养、产出与是否依赖阵法（C-016） */
export const PuppetDefSchema = z.object({
  allowedNodes: z.array(z.string().min(1)).min(1),
  cycleDays: z.number().int().min(1).max(60),
  maxDays: z.number().int().min(1).max(365),
  requiresFormation: z.boolean().optional(),
  upkeep: PuppetUpkeepSchema.optional(),
  outputs: z
    .array(z.object({ itemId: z.string().min(1), count: z.number().int().min(1) }))
    .min(1),
});
export type PuppetDef = z.infer<typeof PuppetDefSchema>;

/** 冲突中的检定（与事件检定同一套属性，避免 core/item 与 core/event 循环依赖） */
export const ConflictCheckSchema = z.object({
  attr: z.enum(['xianli', 'fali', 'qili', 'xinjing']),
  dc: z.number().int().min(1).max(100),
});

/** 对敌伤害：有检定时按成败取，无检定时取 success */
export const ConflictDamageSchema = z.object({
  success: z.number().int().min(0).optional(),
  failure: z.number().int().min(0).optional(),
});

/**
 * 冲突策略动作（C-018）：功法主动与符箓 / 阵法 / 傀儡的 conflictAction 共用同一形状。
 * 缺省 cooldown 1；至少要有 enemyDamage / effects / success / failure / skipEnemy 之一（validate 检查）。
 */
export const ConflictActionSchema = z.object({
  label: z.string().min(1),
  description: z.string().min(1),
  cooldown: z.number().int().min(0).max(5).optional(),
  check: ConflictCheckSchema.optional(),
  enemyDamage: ConflictDamageSchema.optional(),
  effects: z.array(EffectSchema).optional(),
  success: z.array(EffectSchema).optional(),
  failure: z.array(EffectSchema).optional(),
  skipEnemy: z.boolean().optional(),
});
export type ConflictAction = z.infer<typeof ConflictActionSchema>;

export const ItemDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: ItemKindSchema,
  description: z.string().min(1),
  /** 使用后的效果（丹药、符箓） */
  useEffects: z.array(EffectSchema),
  /** 装备后的修正（仙器、法宝） */
  equipModifiers: z.array(ModifierSchema),
  /** 工具提供的百艺能力（丹炉等）；缺省表示只是普通物品 */
  grants: ToolGrantSchema.optional(),
  /** 功法书所记载的功法 id；研读后学会 */
  technique: z.string().min(1).optional(),
  /** 阵盘布阵效果；仅 kind = "formation" 可写 */
  formation: FormationDefSchema.optional(),
  /** 傀儡派驻配置；仅 kind = "puppet" 可写 */
  puppet: PuppetDefSchema.optional(),
  /** 冲突策略动作（C-018）；仅 talisman / formation / puppet 可写 */
  conflictAction: ConflictActionSchema.optional(),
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
  recovery: number;
  yield: number;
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
  const weapon = state.equipment.weapon === uid ? null : state.equipment.weapon;
  const artifact = state.equipment.artifact === uid ? null : state.equipment.artifact;
  const equipment =
    weapon === state.equipment.weapon && artifact === state.equipment.artifact
      ? state.equipment
      : { weapon, artifact };
  /** 本命法器被卖出 / 移除后绑定自动解除（C-017） */
  const bonded = state.bonded && state.bonded.uid === uid ? null : state.bonded;
  return {
    ...state,
    inventory: state.inventory.filter((item) => item.uid !== uid),
    equipment,
    bonded,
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

/** 汇总装备、词条与大道印记带来的修正；丹药用完即消失，不参与修正 */
export function collectModifiers(state: GameState, world: World): Modifiers {
  const total: Modifiers = { cultivation: 0, breakthrough: 0, recovery: 0, yield: 0 };

  const add = (modifiers: readonly Modifier[]): void => {
    for (const modifier of modifiers) total[modifier.target] += modifier.value;
  };

  for (const markId of state.marks) {
    const mark = world.marks.find((candidate) => candidate.id === markId);
    if (mark) add(mark.modifiers);
  }

  const daotu = world.daotu.find((candidate) => candidate.id === state.daotuId);
  if (daotu) add(daotu.modifiers);

  /** 本命法器：仅当前道途带 bondedArtifact 且绑定实例仍在行囊时提供可成长修正（C-017） */
  if (daotu?.traits?.bondedArtifact && state.bonded) {
    const bondedItem = state.inventory.find((item) => item.uid === state.bonded?.uid);
    if (bondedItem && world.items[bondedItem.defId]?.kind === 'weapon') {
      const bonus = bondedBonus(Math.min(state.bonded.nurture, nurtureCap(state.realm)));
      total.cultivation += bonus.cultivation;
      total.breakthrough += bonus.breakthrough;
    }
  }

  for (const techniqueId of state.techniques) {
    const technique = world.techniques.find((candidate) => candidate.id === techniqueId);
    if (technique) add(technique.modifiers);
  }

  /** 所在地点已布置且未到期的阵法提供常驻修正 */
  const formation = state.formations[state.location];
  if (formation && formation.expiresDay > state.day) {
    const formationDef = world.items[formation.defId];
    if (formationDef?.formation) add(formationDef.formation.modifiers);
  }

  /** 兵器与法宝两个槽位都计入装备修正与词条修正（C-018） */
  const addEquipped = (uid: string | null): void => {
    const equipped = uid ? findItem(state, uid) : undefined;
    if (!equipped) return;

    const def = world.items[equipped.defId];
    if (def) add(def.equipModifiers);

    for (const picked of equipped.affixes) {
      const affix = world.affixes.find((candidate) => candidate.id === picked.id);
      const tier = affix?.tiers.find((candidate) => candidate.tier === picked.tier);
      if (tier) add(tier.modifiers);
    }
  };

  addEquipped(state.equipment.weapon);
  addEquipped(state.equipment.artifact);

  /** 轮回传承：每阶叠加修正，跨世永久生效（C-019） */
  for (const upgrade of world.legacyUpgrades ?? []) {
    const rank = state.legacyRanks[upgrade.id] ?? 0;
    if (rank <= 0) continue;
    for (const modifier of upgrade.modifiers) {
      total[modifier.target] += modifier.value * rank;
    }
  }

  /** 远航秘境当前层环境词缀修正（C-022）：数值规则只由 core 枚举决定，见 EXPEDITION_AFFIX_RULES */
  if (state.expedition) {
    switch (state.expedition.affixId) {
      case 'lowQi':
        total.cultivation -= 0.25;
        total.breakthrough += 0.08;
        break;
      case 'yinSha':
        total.recovery -= 0.2;
        break;
      case 'beastTide':
        total.cultivation -= 0.1;
        break;
      case 'richTide':
        total.yield += 0.25;
        break;
    }
  }

  return total;
}

export type ItemFailure = 'not-found' | 'not-usable' | 'not-equippable';
export type ItemResult =
  | { ok: true; state: GameState; deltas: EffectDelta[] }
  | { ok: false; reason: ItemFailure };

/** 按境界上限与加成抽取品质；百艺等级等加成越高越容易出高品 */
export function rollQuality(realm: number, rng: Rng, bonus = 0): QualityId {
  const capIndex = QUALITY_IDS.indexOf(qualityCap(realm));
  const roll = rng.next('item') + bonus;

  let index = 0;
  if (roll > 0.95) index = 4;
  else if (roll > 0.85) index = 3;
  else if (roll > 0.65) index = 2;
  else if (roll > 0.4) index = 1;

  return QUALITY_IDS[Math.min(index, capIndex)] ?? 'lower';
}

/** 发放物品：按境界抽取品质与词条，并登记图鉴 */
export function grantItems(
  state: GameState,
  world: World,
  defId: string,
  count: number,
  rng: Rng,
): GameState {
  const def = world.items[defId];
  if (!def) return state;

  let next = state;
  for (let i = 0; i < count; i++) {
    const quality = rollQuality(state.realm, rng);
    const affixes = rollAffixes(def.kind, quality, world.affixes, rng);
    const created = createInstance(next, defId, quality, affixes);
    next = registerItem(created.state, created.item);
  }

  return next;
}

export function useItem(
  state: GameState,
  world: World,
  uid: string,
  rng: Rng,
): ItemResult {
  const item = findItem(state, uid);
  if (!item) return { ok: false, reason: 'not-found' };

  const def = world.items[item.defId];
  if (!def || (def.kind !== 'pill' && def.kind !== 'talisman')) {
    return { ok: false, reason: 'not-usable' };
  }

  const qualityIndex = QUALITY_IDS.indexOf(item.quality);
  const qualityScale = qualityIndex + 1;

  /** 符箓：按品质放大效果，用后即焚，不积丹毒、不触发药性递减 */
  if (def.kind === 'talisman') {
    const effects: Effect[] = def.useEffects.map((effect) =>
      typeof effect.value === 'number'
        ? { ...effect, value: effect.value * qualityScale }
        : { ...effect, value: { min: effect.value.min * qualityScale, max: effect.value.max * qualityScale } },
    );
    const outcome = applyEffects(state, effects, rng);
    return { ok: true, state: removeItem(outcome.state, uid), deltas: outcome.deltas };
  }

  const daotu = world.daotu.find((candidate) => candidate.id === state.daotuId);

  /** 药性：短期内连服同一种丹药，效果按次数递减；道途可缓解 */
  const streak = state.pillStreak.defId === item.defId ? state.pillStreak.count : 0;
  const scale = qualityScale * medicineTolerance(streak, daotu?.traits?.toleranceRelief ?? 0);

  const effects: Effect[] = def.useEffects.map((effect) =>
    typeof effect.value === 'number'
      ? { ...effect, value: effect.value * scale }
      : { ...effect, value: { min: effect.value.min * scale, max: effect.value.max * scale } },
  );

  const outcome = applyEffects(state, effects, rng);

  const gained = danduGain(qualityIndex, state.daotuId, daotu?.traits?.danduFactor);
  const dandu = Math.min(DANDU_MAX, outcome.state.dandu + gained);
  const next: GameState = {
    ...outcome.state,
    dandu,
    pillStreak: { defId: item.defId, count: streak + 1 },
  };

  const deltas: EffectDelta[] = [...outcome.deltas];
  if (dandu !== outcome.state.dandu) {
    deltas.push({ target: 'g.dandu', before: outcome.state.dandu, after: dandu });
  }

  return { ok: true, state: removeItem(next, uid), deltas };
}

export interface InventoryGroup {
  key: string;
  defId: string;
  quality: QualityId;
  count: number;
  items: ItemInstance[];
}

/**
 * 行囊合并展示分组（纯函数）：无词条丹药/符箓按「物品+品质」合并（同品质药效一致），
 * 无词条材料按物品 id 合并；带词条物品与装备/工具/功法等实例各自独立成行，顺序保持首次出现顺序。
 */
export function groupInventory(
  items: readonly ItemInstance[],
  defs: Record<string, ItemDef>,
): InventoryGroup[] {
  const result: InventoryGroup[] = [];
  const indexByKey = new Map<string, number>();
  for (const item of items) {
    const def = defs[item.defId];
    const stackable = item.affixes.length === 0 && (def?.kind === 'pill' || def?.kind === 'talisman');
    const material = item.affixes.length === 0 && def?.kind === 'material';
    const key = stackable
      ? `use:${item.defId}:${item.quality}`
      : material
        ? `mat:${item.defId}`
        : `uid:${item.uid}`;
    const existingIndex = indexByKey.get(key);
    if (existingIndex !== undefined) {
      const group = result[existingIndex]!;
      group.items.push(item);
      group.count += 1;
    } else {
      indexByKey.set(key, result.length);
      result.push({ key, defId: item.defId, quality: item.quality, count: 1, items: [item] });
    }
  }
  return result;
}

export interface BatchUseResult {
  state: GameState;
  usedCount: number;
  failedCount: number;
}

/** 批量使用丹药/符箓（纯函数）：按给定实例 uid 逐件走 useItem 正式通道（各自扣库存、算品质、积丹毒与药性递减） */
export function useItemsBatch(
  state: GameState,
  world: World,
  uids: readonly string[],
  rng: Rng,
): BatchUseResult {
  let current = state;
  let usedCount = 0;
  let failedCount = 0;
  for (const uid of uids) {
    const result = useItem(current, world, uid, rng);
    if (result.ok) {
      current = result.state;
      usedCount += 1;
    } else {
      failedCount += 1;
    }
  }
  return { state: current, usedCount, failedCount };
}

export function equipItem(state: GameState, items: Record<string, ItemDef>, uid: string): ItemResult {
  const item = findItem(state, uid);
  if (!item) return { ok: false, reason: 'not-found' };

  const def = items[item.defId];
  /** 仙器占兵器槽，法宝占法宝槽（C-018）；其余 kind 不可装备 */
  const slot = def?.kind === 'weapon' ? 'weapon' : def?.kind === 'artifact' ? 'artifact' : null;
  if (!slot) return { ok: false, reason: 'not-equippable' };

  return { ok: true, state: { ...state, equipment: { ...state.equipment, [slot]: uid } }, deltas: [] };
}

/**
 * 玩家持有的工具所提供的百艺能力。
 * 百艺门槛是"有没有工具"，而不是"是什么身份"，所以这里只看行囊。
 */
export function ownedFacilities(state: GameState, world: World): Set<string> {
  const granted = new Set<string>();
  for (const item of state.inventory) {
    const grant = world.items[item.defId]?.grants;
    if (grant) granted.add(grant);
  }
  return granted;
}
