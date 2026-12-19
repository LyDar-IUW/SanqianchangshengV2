import { z } from 'zod';
import { earlyRealmDamageScale } from './balance';
import { DANDU_MAX } from './dandu';
import type { Rng } from './rng';
import type { GameState } from './state';

export const EffectSchema = z.object({
  target: z.string().min(1),
  op: z.enum(['add', 'sub', 'set', 'mul']),
  value: z.union([z.number(), z.object({ min: z.number(), max: z.number() })]),
  /** 取值按目标属性上限的比例解释，用于伤害类效果随境界缩放 */
  scale: z.enum(['max']).optional(),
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

export interface EffectContext {
  /** 发放物品的回调；未提供时 item.* 目标会被跳过 */
  grantItem?: (state: GameState, defId: string, count: number, rng: Rng) => GameState;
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
  const low = Math.min(value.min, value.max);
  const high = Math.max(value.min, value.max);
  /** 整数区间保持整数抽取；按上限比例的小数区间（如 0.1–0.15 配合 scale: max）必须取浮点 */
  if (Number.isInteger(low) && Number.isInteger(high)) return rng.int('event', low, high);
  return rng.range('event', low, high);
}

function applyOne(state: GameState, effect: Effect, raw: number): EffectDelta | null {
  if (effect.target === 'g.day') {
    const before = state.day;
    state.day = Math.max(0, before + raw);
    return { target: effect.target, before, after: state.day };
  }

  if (effect.target === 'g.xiuwei') {
    const before = state.xiuwei;
    state.xiuwei = Math.max(0, before + raw);
    return { target: effect.target, before, after: state.xiuwei };
  }

  if (effect.target === 'g.dandu') {
    const before = state.dandu;
    const amount = effect.scale === 'max' ? raw * DANDU_MAX : raw;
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
    const after = Math.min(DANDU_MAX, Math.max(0, next));
    state.dandu = after;
    return { target: effect.target, before, after };
  }

  if (effect.target.startsWith('flag.')) {
    const name = effect.target.slice(5);
    const before = state.flags[name] ?? 0;
    const after = effect.op === 'set' ? raw : before + raw;
    state.flags[name] = after;
    return { target: effect.target, before, after };
  }

  /** 地方声望（C-020）：renown.<factionId>，下限 0 */
  if (effect.target.startsWith('renown.')) {
    const id = effect.target.slice(7);
    const current = state.localRenown ?? {};
    const before = current[id] ?? 0;
    let next: number;
    switch (effect.op) {
      case 'add':
        next = before + raw;
        break;
      case 'sub':
        next = before - raw;
        break;
      case 'mul':
        next = before * raw;
        break;
      case 'set':
        next = raw;
        break;
    }
    const after = Math.max(0, next);
    state.localRenown = { ...current, [id]: after };
    return { target: effect.target, before, after };
  }

  const bound = ATTR_BOUNDS[effect.target];
  if (!bound) return null;

  const before = state.attrs[bound.key];
  let amount = effect.scale === 'max' ? raw * bound.max(state) : raw;
  /** 早期境界仙力偏薄：扣仙力的效果按境界衰减，避免练气期被单次重击抹掉 */
  if (bound.key === 'xianli' && effect.op === 'sub') {
    amount *= earlyRealmDamageScale(state.realm);
  }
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
export function applyEffects(
  state: GameState,
  effects: readonly Effect[],
  rng: Rng,
  context: EffectContext = {},
): EffectOutcome {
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

    const amount = resolveAmount(effect.value, rng);

    if (effect.target.startsWith('mark.')) {
      const id = effect.target.slice(5);
      if (next.marks.includes(id)) continue;
      next.marks = [...next.marks, id];
      deltas.push({ target: effect.target, before: 0, after: 1 });
      continue;
    }

    if (effect.target.startsWith('item.')) {
      const defId = effect.target.slice(5);
      const count = Math.max(1, Math.round(amount));
      if (!context.grantItem) {
        skipped.push(effect.target);
        continue;
      }
      const granted = context.grantItem(next, defId, count, rng);
      next.inventory = granted.inventory;
      next.nextUid = granted.nextUid;
      next.codex = granted.codex;
      deltas.push({ target: effect.target, before: 0, after: count });
      continue;
    }

    const delta = applyOne(next, effect, amount);
    if (delta) {
      deltas.push(delta);
      continue;
    }

    skipped.push(effect.target);
    if (effect.onFail === 'abort') break;
  }

  return { state: next, deltas, skipped };
}
