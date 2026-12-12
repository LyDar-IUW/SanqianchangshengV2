import { z } from 'zod';
import { registerEvent } from './codex';
import {
  EffectSchema,
  applyEffects,
  type EffectContext,
  type EffectDelta,
} from './effects';
import { evaluate, type ExprContext } from './expr';
import { grantItems } from './item';
import type { Rng } from './rng';
import type { GameState } from './state';
import type { World } from './world';

export const CheckSchema = z.object({
  attr: z.enum(['xianli', 'fali', 'qili', 'xinjing']),
  dc: z.number().int().min(1).max(100),
});

export type Check = z.infer<typeof CheckSchema>;

export const EventChoiceSchema = z.object({
  label: z.string().min(1),
  cond: z.string().optional(),
  /** 检定：掷百面骰加属性修正，与难度比较 */
  check: CheckSchema.optional(),
  /** 无论成败都要支付的代价 */
  cost: z.array(EffectSchema).optional(),
  /** 无检定时直接生效的效果 */
  effects: z.array(EffectSchema).optional(),
  success: z.array(EffectSchema).optional(),
  failure: z.array(EffectSchema).optional(),
});

export const EventDefSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['event', 'conflict']).default('event'),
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
      if (path.startsWith('art.')) return state.arts[path.slice(4)]?.level ?? 1;
      /** 主线与区域解锁用：任务是否已完成、地点是否已抵达 */
      if (path.startsWith('quest.')) return state.quests[path.slice(6)]?.status === 'done' ? 1 : null;
      if (path.startsWith('node.')) return state.nodes[path.slice(5)] !== undefined ? 1 : null;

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

/** 属性修正：该属性当前值占上限的比例，换算为 0–40 */
export function checkModifier(state: GameState, attr: Check['attr']): number {
  const attrs = state.attrs;
  const ratio =
    attr === 'xianli'
      ? attrs.xianli / attrs.xianliMax
      : attr === 'fali'
        ? attrs.fali / attrs.faliMax
        : attr === 'qili'
          ? attrs.qili / attrs.qiliMax
          : attrs.xinjing / 100;

  return Math.round(Math.max(0, Math.min(1, ratio)) * 40);
}

/** 检定成功率：掷骰 1–100 均匀分布，修正后需达到难度 */
export function checkChance(state: GameState, check: Check): number {
  const need = Math.max(1, check.dc - checkModifier(state, check.attr));
  return Math.max(0, Math.min(1, (101 - need) / 100));
}

export interface EventView {
  id: string;
  kind: 'event' | 'conflict';
  title: string;
  text: string;
  choices: {
    index: number;
    label: string;
    check: { attr: Check['attr']; dc: number; modifier: number; chance: number } | null;
  }[];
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
    kind: def.kind,
    title: def.title,
    text: def.text.replaceAll('{place}', placeName).replaceAll('{npc}', npcName ?? '故人'),
    choices: def.choices
      .map((choice, index) => ({
        index,
        label: choice.label,
        enabled: !choice.cond || evaluate(choice.cond, context),
        check: choice.check
          ? {
              attr: choice.check.attr,
              dc: choice.check.dc,
              modifier: checkModifier(state, choice.check.attr),
              chance: checkChance(state, choice.check),
            }
          : null,
      }))
      .filter((choice) => choice.enabled)
      .map(({ index, label, check }) => ({ index, label, check })),
  };
}

export interface CheckOutcome {
  attr: Check['attr'];
  roll: number;
  modifier: number;
  dc: number;
  success: boolean;
}

export interface EventResolution {
  state: GameState;
  deltas: EffectDelta[];
  check: CheckOutcome | null;
}

export function resolveChoice(
  state: GameState,
  def: EventDef,
  choiceIndex: number,
  rng: Rng,
  world?: World,
): EventResolution {
  const choice = def.choices[choiceIndex];
  if (!choice) throw new Error(`事件 ${def.id} 不存在选项 ${choiceIndex}`);
  if (choice.cond && !evaluate(choice.cond, stateContext(state))) {
    throw new Error(`事件 ${def.id} 的选项 ${choiceIndex} 当前不可选`);
  }

  const context: EffectContext = world
    ? { grantItem: (current, defId, count, roll) => grantItems(current, world, defId, count, roll) }
    : {};

  let next = state;
  const deltas: EffectDelta[] = [];

  if (choice.cost && choice.cost.length > 0) {
    const paid = applyEffects(next, choice.cost, rng, context);
    next = paid.state;
    deltas.push(...paid.deltas);
  }

  let check: CheckOutcome | null = null;

  if (choice.check) {
    const roll = rng.int('conflict', 1, 100);
    const modifier = checkModifier(next, choice.check.attr);
    const success = roll + modifier >= choice.check.dc;
    check = { attr: choice.check.attr, roll, modifier, dc: choice.check.dc, success };

    const branch = success ? (choice.success ?? []) : (choice.failure ?? []);
    const outcome = applyEffects(next, branch, rng, context);
    next = outcome.state;
    deltas.push(...outcome.deltas);
  } else if (choice.effects) {
    const outcome = applyEffects(next, choice.effects, rng, context);
    next = outcome.state;
    deltas.push(...outcome.deltas);
  }

  return {
    state: registerEvent(
      { ...next, eventLog: { ...next.eventLog, [def.id]: next.day } },
      def.id,
    ),
    deltas,
    check,
  };
}
