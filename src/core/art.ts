import { z } from 'zod';
import { registerItem } from './codex';
import { advance } from './sim';
import {
  QUALITY_IDS,
  createInstance,
  qualityCap,
  rollAffixes,
  type ItemInstance,
  type QualityId,
} from './item';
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
function rollQuality(level: number, realm: number, rng: Rng): QualityId {
  const capIndex = QUALITY_IDS.indexOf(qualityCap(realm));
  const roll = rng.next('item') + (level - 1) * 0.03;

  let index = 0;
  if (roll > 0.95) index = 4;
  else if (roll > 0.85) index = 3;
  else if (roll > 0.65) index = 2;
  else if (roll > 0.4) index = 1;

  return QUALITY_IDS[Math.min(index, capIndex)] ?? 'lower';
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

export type CraftFailure = 'unknown-recipe' | 'missing-material' | 'not-enough-qili';

export type CraftResult =
  | { ok: true; state: GameState; success: boolean; item: ItemInstance | null }
  | { ok: false; reason: CraftFailure };

/** 炼丹：消耗材料与气力、推进修仙日，按百艺等级决定成功率与成丹品质 */
export function craft(state: GameState, world: World, recipeId: string): CraftResult {
  const recipe = world.recipes.find((candidate) => candidate.id === recipeId);
  if (!recipe) return { ok: false, reason: 'unknown-recipe' };

  const counts = new Map<string, number>();
  for (const item of state.inventory) counts.set(item.defId, (counts.get(item.defId) ?? 0) + 1);
  for (const input of recipe.inputs) {
    if ((counts.get(input.itemId) ?? 0) < input.count) return { ok: false, reason: 'missing-material' };
  }
  if (state.attrs.qili < recipe.qili) return { ok: false, reason: 'not-enough-qili' };

  const rng = new Rng(state.rng);
  const art = world.arts.find((candidate) => candidate.id === recipe.artId);
  const level = artLevel(state, recipe.artId);

  let next = consumeInputs(
    { ...state, attrs: { ...state.attrs, qili: state.attrs.qili - recipe.qili } },
    recipe.inputs,
  );
  next = advance(next, world, recipe.days, [], 0, rng, { eventChance: 0 }).state;

  const success = rng.chance('craft', Math.min(0.95, recipe.baseSuccess + (level - 1) * 0.04));

  let item: ItemInstance | null = null;
  if (success) {
    const def = world.items[recipe.output];
    const quality = rollQuality(level, next.realm, rng);
    const affixes = def ? rollAffixes(def.kind, quality, world.affixes, rng) : [];
    const created = createInstance(next, recipe.output, quality, affixes);
    next = registerItem(created.state, created.item);
    item = created.item;
  }

  next = gainArtExp(next, recipe.artId, success ? 12 : 6, art?.maxLevel ?? 10);
  return { ok: true, state: { ...next, rng: rng.snapshot() }, success, item };
}

export type FarmFailure =
  | 'unknown-crop'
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
  const plot = state.plots[plotIndex];
  if (!plot || plot.cropId === null) return { ok: false, reason: 'empty-plot' };
  if (state.day < plot.readyDay) return { ok: false, reason: 'not-mature' };

  const crop = world.crops.find((candidate) => candidate.id === plot.cropId);
  if (!crop) return { ok: false, reason: 'unknown-crop' };

  const rng = new Rng(state.rng);
  const art = world.arts.find((candidate) => candidate.id === crop.artId);
  const level = artLevel(state, crop.artId);
  const count = crop.yield + Math.floor((level - 1) / 2);

  let next = state;
  const items: ItemInstance[] = [];
  const def = world.items[crop.output];

  for (let i = 0; i < count; i++) {
    const quality = rollQuality(level, next.realm, rng);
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
