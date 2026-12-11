import { z } from 'zod';
import type { Rng } from './rng';
import type { GameState } from './state';

export const EffectSchema = z.object({
  target: z.string().min(1),
  op: z.enum(['add', 'sub', 'set', 'mul']),
  value: z.union([z.number(), z.object({ min: z.number(), max: z.number() })]),
  chance: z.number().min(0).max(1).optional(),
  order: z.number().int().optional(),
  onFail: z.enum(['skip', 'abort']).optional(),
});

export type Effect = z.infer<typeof EffectSchema>;

export interface EffectDelta {
  target: string;
  before: number;
  after: number;
}

export interface EffectOutcome {
  state: GameState;
  deltas: EffectDelta[];
  skipped: string[];
}

const ATTR_BOUNDS: Record<string, { key: 'xianli' | 'fali' | 'qili' | 'lingshi' | 'xinjing' | 'xinmo'; min: number; max: (state: GameState) => number }> = {
  'g.attrs.xianli': { key: 'xianli', min: 0, max: (s) => s.attrs.xianliMax },
  'g.attrs.fali': { key: 'fali', min: 0, max: (s) => s.attrs.faliMax },
  'g.attrs.qili': { key: 'qili', min: 0, max: (s) => s.attrs.qiliMax },
  'g.attrs.lingshi': { key: 'lingshi', min: 0, max: () => Number.POSITIVE_INFINITY },
  'g.attrs.xinjing': { key: 'xinjing', min: 0, max: () => 100 },
  'g.attrs.xinmo': { key: 'xinmo', min: 0, max: () => 100 },
};

function resolveAmount(value: Effect['value'], rng: Rng): number {
  if (typeof value === 'number') return value;
  return rng.int('event', value.min, value.max);
}

function applyOne(state: GameState, effect: Effect, amount: number): EffectDelta | null {
  if (effect.target === 'g.day') {
    const before = state.day;
    state.day = Math.max(0, before + amount);
    return { target: effect.target, before, after: state.day };
  }

  if (effect.target === 'g.xiuwei') {
    const before = state.xiuwei;
    state.xiuwei = Math.max(0, before + amount);
    return { target: effect.target, before, after: state.xiuwei };
  }

  if (effect.target.startsWith('flag.')) {
    const name = effect.target.slice(5);
    const before = state.flags[name] ?? 0;
    const after = effect.op === 'set' ? amount : before + amount;
    state.flags[name] = after;
    return { target: effect.target, before, after };
  }

  const bound = ATTR_BOUNDS[effect.target];
  if (!bound) return null;

  const before = state.attrs[bound.key];
  let next: number;
  switch (effect.op) {
    case 'add':
      next = before + amount;
      break;
    case 'sub':
      next = before - amount;
      break;
    case 'mul':
      next = before * amount;
      break;
    case 'set':
      next = amount;
      break;
  }
  const after = Math.min(bound.max(state), Math.max(bound.min, next));
  state.attrs[bound.key] = after;
  return { target: effect.target, before, after };
}

/**
 * 按结构化效果修改状态。返回新状态与实际发生的数值变化，不修改传入的状态。
 * 目标不存在时按 onFail 处理：skip 跳过该条，abort 中止后续效果。
 */
export function applyEffects(state: GameState, effects: readonly Effect[], rng: Rng): EffectOutcome {
  const next: GameState = {
    ...state,
    attrs: { ...state.attrs },
    flags: { ...state.flags },
    nodes: { ...state.nodes },
  };

  const ordered = [...effects].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const deltas: EffectDelta[] = [];
  const skipped: string[] = [];

  for (const effect of ordered) {
    if (effect.chance !== undefined && !rng.chance('event', effect.chance)) continue;

    const delta = applyOne(next, effect, resolveAmount(effect.value, rng));
    if (delta) {
      deltas.push(delta);
      continue;
    }

    skipped.push(effect.target);
    if (effect.onFail === 'abort') break;
  }

  return { state: next, deltas, skipped };
}
