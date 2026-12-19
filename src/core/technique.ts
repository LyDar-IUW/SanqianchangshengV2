import { z } from 'zod';
import { daotuTraits } from './daotu';
import { ConflictActionSchema, findItem, removeItem, ModifierSchema } from './item';
import { Rng } from './rng';
import { advance } from './sim';
import type { GameState } from './state';
import type { World } from './world';

/** 同时参悟的功法上限，与设定文档"仙法最多 4 门"一致 */
export const TECHNIQUE_SLOTS = 4;

/** 当前道途的同时修习功法上限；Infinity 表示无上限（traits.techniqueCap） */
export function techniqueSlotCap(state: GameState, world: World): number {
  const cap = daotuTraits(state, world).techniqueCap;
  if (cap === 'unlimited') return Infinity;
  return cap ?? TECHNIQUE_SLOTS;
}

/** 研读一本功法书消耗的修仙日与气力 */
const LEARN_DAYS = 30;
const LEARN_QILI = 4;

export const TechniqueDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  /** 与法宝、印记共用同一套修正器通道 */
  modifiers: z.array(ModifierSchema).min(1),
  /** 主动招式（C-018）：在多回合冲突中作为自动追加的策略选项；缺省为纯被动 */
  active: ConflictActionSchema.optional(),
});

export type TechniqueDef = z.infer<typeof TechniqueDefSchema>;

export type LearnFailure =
  | 'not-found'
  | 'not-a-manual'
  | 'already-learned'
  | 'no-slot'
  | 'not-enough-qili';

export type LearnResult =
  | { ok: true; state: GameState; technique: TechniqueDef }
  | { ok: false; reason: LearnFailure };

/**
 * 研读功法书：消耗书、气力与三十日，学会其中记载的功法。
 * 与身份无关——只要手里有书就能参悟，书可以买、可以从事件里得到。
 */
export function learnTechnique(state: GameState, world: World, uid: string): LearnResult {
  const item = findItem(state, uid);
  if (!item) return { ok: false, reason: 'not-found' };

  const techniqueId = world.items[item.defId]?.technique;
  if (!techniqueId) return { ok: false, reason: 'not-a-manual' };

  const technique = world.techniques.find((candidate) => candidate.id === techniqueId);
  if (!technique) return { ok: false, reason: 'not-a-manual' };
  if (state.techniques.includes(techniqueId)) return { ok: false, reason: 'already-learned' };
  if (state.techniques.length >= techniqueSlotCap(state, world)) return { ok: false, reason: 'no-slot' };
  if (state.attrs.qili < LEARN_QILI) return { ok: false, reason: 'not-enough-qili' };

  const rng = new Rng(state.rng);
  const spent = removeItem(
    { ...state, attrs: { ...state.attrs, qili: state.attrs.qili - LEARN_QILI } },
    uid,
  );
  const advanced = advance(spent, world, LEARN_DAYS, [], 0, rng, { eventChance: 0 }).state;

  return {
    ok: true,
    technique,
    state: {
      ...advanced,
      techniques: [...advanced.techniques, techniqueId],
      rng: rng.snapshot(),
    },
  };
}
