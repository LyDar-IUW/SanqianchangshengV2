import { z } from 'zod';
import { registerItem } from './codex';
import { gainNurture, BOND_NURTURE } from './bonded';
import { DANDU_MAX } from './dandu';
import { daotuTraits } from './daotu';
import {
  QUALITY_IDS,
  collectModifiers,
  createInstance,
  ownedFacilities,
  rollAffixes,
  rollQuality,
  type ItemInstance,
} from './item';
import { advance } from './sim';
import { Rng } from './rng';
import type { GameState } from './state';
import type { World } from './world';

export const ArtDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  maxLevel: z.number().int().min(1),
});

export const RecipeDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  artId: z.string().min(1),
  output: z.string().min(1),
  inputs: z.array(z.object({ itemId: z.string().min(1), count: z.number().int().min(1) })).min(1),
  days: z.number().int().min(1),
  qili: z.number().min(0),
  baseSuccess: z.number().min(0).max(1),
});

export const CropDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  artId: z.string().min(1),
  output: z.string().min(1),
  growDays: z.number().int().min(1),
  yield: z.number().int().min(1),
});

export type ArtDef = z.infer<typeof ArtDefSchema>;
export type RecipeDef = z.infer<typeof RecipeDefSchema>;
export type CropDef = z.infer<typeof CropDefSchema>;

export const PLOT_COUNT = 3;
/** 播种消耗的气力：灵植不是无投入的定时产出 */
const PLANT_QILI = 2;

/** 火候：文火求稳、中火持平、武火追品质但伤身 */
export type Heat = 'wen' | 'zhong' | 'wu';

export const HEAT_EFFECT: Record<Heat, { label: string; success: number; quality: number; dandu: number }> = {
  wen: { label: '文火', success: 0.08, quality: -0.06, dandu: 0 },
  zhong: { label: '中火', success: 0, quality: 0, dandu: 0 },
  wu: { label: '武火', success: -0.08, quality: 0.12, dandu: 2 },
};

/**
 * 工艺成功率（炼丹 / 炼器等共用；界面用它明示不同火候的差别）。
 * 道途专属成功率只作用于对应百艺：craftSuccess → 炼丹，forgeSuccess → 炼器；
 * 通用的 yield 修正对所有工艺生效。
 */
export function craftChance(
  state: GameState,
  world: World,
  recipe: RecipeDef,
  heat: Heat = 'zhong',
): number {
  const level = artLevel(state, recipe.artId);
  const modifiers = collectModifiers(state, world);
  const traits = daotuTraits(state, world);
  const craftSuccess =
    recipe.artId === 'alchemy'
      ? (traits.craftSuccess ?? 0)
      : recipe.artId === 'forging'
        ? (traits.forgeSuccess ?? 0)
        : 0;
  const raw =
    recipe.baseSuccess +
    (level - 1) * 0.04 +
    modifiers.yield +
    HEAT_EFFECT[heat].success +
    craftSuccess;
  return Math.min(0.95, Math.max(0.05, raw));
}

export function artLevel(state: GameState, artId: string): number {
  return state.arts[artId]?.level ?? 1;
}

export function gainArtExp(state: GameState, artId: string, exp: number, maxLevel: number): GameState {
  const current = state.arts[artId] ?? { level: 1, exp: 0 };
  let level = current.level;
  let total = current.exp + exp;

  while (level < maxLevel && total >= level * 20) {
    total -= level * 20;
    level += 1;
  }

  return { ...state, arts: { ...state.arts, [artId]: { level, exp: total } } };
}

/** 百艺等级越高，越容易炼出高品；品质上限受境界约束 */
function qualityBonus(level: number): number {
  return (level - 1) * 0.03;
}

function consumeInputs(state: GameState, inputs: readonly { itemId: string; count: number }[]): GameState {
  let next = state;

  for (const input of inputs) {
    const sorted = [...next.inventory].sort(
      (a, b) => QUALITY_IDS.indexOf(a.quality) - QUALITY_IDS.indexOf(b.quality),
    );
    const removeUids = new Set<string>();
    let remaining = input.count;

    for (const item of sorted) {
      if (remaining <= 0) break;
      if (item.defId !== input.itemId) continue;
      removeUids.add(item.uid);
      remaining -= 1;
    }

    next = { ...next, inventory: next.inventory.filter((item) => !removeUids.has(item.uid)) };
  }

  return next;
}

export type CraftFailure =
  | 'unknown-recipe'
  | 'missing-facility'
  | 'missing-material'
  | 'not-enough-qili';

export type CraftResult =
  | { ok: true; state: GameState; success: boolean; item: ItemInstance | null }
  | { ok: false; reason: CraftFailure };

/** 当前可用的百艺能力：地点的设施，加上身上工具提供的（与界面门槛一致，引擎层兜底） */
function availableFacilities(state: GameState, world: World): Set<string> {
  const facilities = new Set<string>(world.map.nodes[state.location]?.facilities ?? []);
  for (const granted of ownedFacilities(state, world)) facilities.add(granted);
  return facilities;
}

/** 炼丹：消耗材料与气力、推进修仙日，按百艺等级与火候决定成功率与成丹品质 */
export function craft(state: GameState, world: World, recipeId: string, heat: Heat = 'zhong'): CraftResult {
  const recipe = world.recipes.find((candidate) => candidate.id === recipeId);
  if (!recipe) return { ok: false, reason: 'unknown-recipe' };
  if (!availableFacilities(state, world).has(recipe.artId)) {
    return { ok: false, reason: 'missing-facility' };
  }

  const counts = new Map<string, number>();
  for (const item of state.inventory) counts.set(item.defId, (counts.get(item.defId) ?? 0) + 1);
  for (const input of recipe.inputs) {
    if ((counts.get(input.itemId) ?? 0) < input.count) return { ok: false, reason: 'missing-material' };
  }
  if (state.attrs.qili < recipe.qili) return { ok: false, reason: 'not-enough-qili' };

  const rng = new Rng(state.rng);
  const art = world.arts.find((candidate) => candidate.id === recipe.artId);
  const level = artLevel(state, recipe.artId);
  const modifiers = collectModifiers(state, world);

  let next = consumeInputs(
    { ...state, attrs: { ...state.attrs, qili: state.attrs.qili - recipe.qili } },
    recipe.inputs,
  );
  next = advance(next, world, recipe.days, [], 0, rng, { eventChance: 0 }).state;

  const success = rng.chance('craft', craftChance(state, world, recipe, heat));

  let item: ItemInstance | null = null;
  if (success) {
    const def = world.items[recipe.output];
    const quality = rollQuality(next.realm, rng, Math.max(0, qualityBonus(level) + HEAT_EFFECT[heat].quality));
    const affixes = def ? rollAffixes(def.kind, quality, world.affixes, rng) : [];
    const created = createInstance(next, recipe.output, quality, affixes);
    next = registerItem(created.state, created.item);
    item = created.item;
  }

  next = gainArtExp(next, recipe.artId, success ? 12 : 6, art?.maxLevel ?? 10);
  /** 炼器成功可为器魂道途的本命法器积累蕴养（C-017） */
  if (success && recipe.artId === 'forging') {
    next = gainNurture(next, world, BOND_NURTURE.forge);
  }
  /** 武火急炼会反噬自身积丹毒；只有炼丹有丹毒，炼器等工艺不积丹毒 */
  if (recipe.artId === 'alchemy' && HEAT_EFFECT[heat].dandu > 0) {
    next = { ...next, dandu: Math.min(DANDU_MAX, next.dandu + HEAT_EFFECT[heat].dandu) };
  }
  return { ok: true, state: { ...next, rng: rng.snapshot() }, success, item };
}

export type FarmFailure =
  | 'unknown-crop'
  | 'missing-facility'
  | 'no-empty-plot'
  | 'empty-plot'
  | 'not-mature'
  | 'not-enough-qili';

export type FarmResult =
  | { ok: true; state: GameState; items: ItemInstance[] }
  | { ok: false; reason: FarmFailure };

/** 灵植：在空地播种，成熟后收获；播种消耗气力，百艺等级提高产量 */
export function plant(state: GameState, world: World, cropId: string): FarmResult {
  const crop = world.crops.find((candidate) => candidate.id === cropId);
  if (!crop) return { ok: false, reason: 'unknown-crop' };
  if (!availableFacilities(state, world).has(crop.artId)) {
    return { ok: false, reason: 'missing-facility' };
  }
  if (state.attrs.qili < PLANT_QILI) return { ok: false, reason: 'not-enough-qili' };

  const index = state.plots.findIndex((plot) => plot.cropId === null);
  if (index < 0) return { ok: false, reason: 'no-empty-plot' };

  const plots = [...state.plots];
  plots[index] = { cropId: crop.id, readyDay: state.day + crop.growDays };

  return {
    ok: true,
    state: { ...state, plots, attrs: { ...state.attrs, qili: state.attrs.qili - PLANT_QILI } },
    items: [],
  };
}

export function harvest(state: GameState, world: World, plotIndex: number): FarmResult {
  if (!availableFacilities(state, world).has('farming')) {
    return { ok: false, reason: 'missing-facility' };
  }
  const plot = state.plots[plotIndex];
  if (!plot || plot.cropId === null) return { ok: false, reason: 'empty-plot' };
  if (state.day < plot.readyDay) return { ok: false, reason: 'not-mature' };

  const crop = world.crops.find((candidate) => candidate.id === plot.cropId);
  if (!crop) return { ok: false, reason: 'unknown-crop' };

  const rng = new Rng(state.rng);
  const art = world.arts.find((candidate) => candidate.id === crop.artId);
  const level = artLevel(state, crop.artId);
  const modifiers = collectModifiers(state, world);
  const count = crop.yield + Math.floor((level - 1) / 2 + crop.yield * modifiers.yield);

  let next = state;
  const items: ItemInstance[] = [];
  const def = world.items[crop.output];

  for (let i = 0; i < count; i++) {
    const quality = rollQuality(next.realm, rng, qualityBonus(level));
    const affixes = def ? rollAffixes(def.kind, quality, world.affixes, rng) : [];
    const created = createInstance(next, crop.output, quality, affixes);
    next = registerItem(created.state, created.item);
    items.push(created.item);
  }

  const plots = [...next.plots];
  plots[plotIndex] = { cropId: null, readyDay: 0 };
  next = gainArtExp({ ...next, plots }, crop.artId, 8, art?.maxLevel ?? 10);

  return { ok: true, state: { ...next, rng: rng.snapshot() }, items };
}
