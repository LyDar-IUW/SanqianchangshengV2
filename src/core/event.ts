import { z } from 'zod';
import { EffectSchema, applyEffects, type EffectDelta } from './effects';
import { evaluate, type ExprContext } from './expr';
import type { Rng } from './rng';
import type { GameState } from './state';

export const EventChoiceSchema = z.object({
  label: z.string().min(1),
  cond: z.string().optional(),
  effects: z.array(EffectSchema).optional(),
});

export const EventDefSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  pools: z.array(z.string()).min(1),
  weight: z.number().positive(),
  cond: z.string().optional(),
  cooldown: z.number().int().min(0).optional(),
  once: z.boolean().optional(),
  text: z.string().min(1),
  choices: z.array(EventChoiceSchema).min(1),
});

export type EventChoice = z.infer<typeof EventChoiceSchema>;
export type EventDef = z.infer<typeof EventDefSchema>;

const ATTR_KEYS = ['xianli', 'fali', 'qili', 'lingshi', 'xinjing', 'xinmo'] as const;
type AttrKey = (typeof ATTR_KEYS)[number];

export function stateContext(state: GameState): ExprContext {
  return {
    get(path) {
      if (path === 'g.day') return state.day;
      if (path === 'g.realm') return state.realm;
      if (path === 'g.xiuwei') return state.xiuwei;
      if (path === 'g.path') return state.pathId;
      if (path === 'g.daotu') return state.daotuId;
      if (path === 'g.location') return state.location;

      if (path.startsWith('g.attrs.')) {
        const key = path.slice(8);
        return (ATTR_KEYS as readonly string[]).includes(key) ? state.attrs[key as AttrKey] : null;
      }

      if (path.startsWith('flag.')) return state.flags[path.slice(5)] ?? null;

      return null;
    },
  };
}

export function isEventAvailable(state: GameState, def: EventDef): boolean {
  const last = state.eventLog[def.id];
  if (def.once && last !== undefined) return false;
  if (def.cooldown !== undefined && last !== undefined && state.day - last < def.cooldown) return false;
  if (def.cond && !evaluate(def.cond, stateContext(state))) return false;
  return true;
}

/** 从事件池中按权重抽取一个当前可用的事件；没有可用事件时返回 null */
export function selectEvent(
  state: GameState,
  events: readonly EventDef[],
  pools: readonly string[],
  rng: Rng,
): EventDef | null {
  const candidates = events.filter(
    (def) => def.pools.some((pool) => pools.includes(pool)) && isEventAvailable(state, def),
  );
  if (candidates.length === 0) return null;

  const index = rng.weighted('event', candidates.map((def) => def.weight));
  return candidates[index] ?? null;
}

export interface EventView {
  id: string;
  title: string;
  text: string;
  choices: { index: number; label: string }[];
}

export function presentEvent(
  state: GameState,
  def: EventDef,
  placeName: string,
  npcName: string | null = null,
): EventView {
  const context = stateContext(state);

  return {
    id: def.id,
    title: def.title,
    text: def.text.replaceAll('{place}', placeName).replaceAll('{npc}', npcName ?? '故人'),
    choices: def.choices
      .map((choice, index) => ({
        index,
        label: choice.label,
        enabled: !choice.cond || evaluate(choice.cond, context),
      }))
      .filter((choice) => choice.enabled)
      .map(({ index, label }) => ({ index, label })),
  };
}

export interface EventResolution {
  state: GameState;
  deltas: EffectDelta[];
}

export function resolveChoice(
  state: GameState,
  def: EventDef,
  choiceIndex: number,
  rng: Rng,
): EventResolution {
  const choice = def.choices[choiceIndex];
  if (!choice) throw new Error(`事件 ${def.id} 不存在选项 ${choiceIndex}`);
  if (choice.cond && !evaluate(choice.cond, stateContext(state))) {
    throw new Error(`事件 ${def.id} 的选项 ${choiceIndex} 当前不可选`);
  }

  const outcome = applyEffects(state, choice.effects ?? [], rng);

  return {
    state: {
      ...outcome.state,
      eventLog: { ...outcome.state.eventLog, [def.id]: outcome.state.day },
    },
    deltas: outcome.deltas,
  };
}
