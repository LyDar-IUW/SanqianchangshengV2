import { z } from 'zod';
import { earlyRealmDamageScale } from './balance';
import { registerEvent } from './codex';
import { buildConflictKitOptions, type ConflictKitOption } from './conflict-kit';
import {
  EffectSchema,
  applyEffects,
  type EffectContext,
  type EffectDelta,
  type Effect,
} from './effects';
import { evaluate, type ExprContext } from './expr';
import { grantItems } from './item';
import type { Rng } from './rng';
import type { GameState } from './state';
import { tideInfo } from './tide';
import type { World } from './world';

export const CheckSchema = z.object({
  attr: z.enum(['xianli', 'fali', 'qili', 'xinjing']),
  dc: z.number().int().min(1).max(100),
});

export type Check = z.infer<typeof CheckSchema>;

/** 风险 / 威胁等级：用于冲突事前预警与界面标签 */
export const ThreatSchema = z.enum(['low', 'mid', 'high']);
export type Threat = z.infer<typeof ThreatSchema>;

/** 敌方意图：按数组顺序循环；threat 是事前预警等级，effects 在玩家出手后结算 */
export const EnemyIntentSchema = z.object({
  label: z.string().min(1),
  text: z.string().min(1),
  threat: ThreatSchema.default('mid'),
  effects: z.array(EffectSchema).default([]),
});

export const EnemySchema = z.object({
  name: z.string().min(1),
  hp: z.number().int().min(1).max(99),
  intents: z.array(EnemyIntentSchema).min(1),
});

export type EnemyIntent = z.infer<typeof EnemyIntentSchema>;
export type Enemy = z.infer<typeof EnemySchema>;

/** 多回合冲突中对敌方造成的伤害：有检定时按成败取，无检定时取 success */
export const EnemyDamageSchema = z.object({
  success: z.number().int().min(0).optional(),
  failure: z.number().int().min(0).optional(),
});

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
  /** 风险提示（低 / 中 / 高），任何事件都可用，供 UI 事前预警 */
  risk: ThreatSchema.optional(),
  /** 多回合冲突：选择后立即结束冲突（结算本选项后敌人不再行动） */
  retreat: z.boolean().optional(),
  /** 多回合冲突：整场冲突只能使用一次 */
  once: z.boolean().optional(),
  /** 多回合冲突：本回合跳过敌方意图结算 */
  skipEnemy: z.boolean().optional(),
  /** 多回合冲突：本回合对敌方造成的伤害 */
  enemyDamage: EnemyDamageSchema.optional(),
  /** 多回合冲突：使用后 N 回合内不可再选（0–5；缺省无冷却）（C-018） */
  cooldown: z.number().int().min(0).max(5).optional(),
  /** 选项口吻标签（1–6 字，UI 显示在选项旁；C-022） */
  tone: z.string().min(1).max(6).optional(),
  /** 多幕链：结算后衔接的事件 id（目标须 chainOnly: true；C-022，运行时随 Task 3 交付） */
  next: z.string().min(1).optional(),
  /** 多幕链：仅检定失败时优先跳转的事件 id（缺省回退 next；须配 check；C-022） */
  failureNext: z.string().min(1).optional(),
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
  /** 多回合冲突的敌方；缺省时保持原有单次检定冲突 */
  enemy: EnemySchema.optional(),
  /** 多回合冲突的最大回合数（1–5）；缺省 3 */
  rounds: z.number().int().min(1).max(5).optional(),
  /** 敌方气血归零时结算的胜利效果 */
  victory: z.array(EffectSchema).optional(),
  /** 回合用尽且未分胜负时结算的效果 */
  timeout: z.array(EffectSchema).optional(),
  /** 多幕链中间幕标记：true 时只由选项 next / failureNext 跳转，不进随机池、不被任务目标拉取（C-022） */
  chainOnly: z.boolean().optional(),
});

export type EventChoice = z.infer<typeof EventChoiceSchema>;
export type EventDef = z.infer<typeof EventDefSchema>;

export const DEFAULT_CONFLICT_ROUNDS = 3;

/** 多回合冲突的运行时状态（随待决事件写入存档） */
export interface ConflictState {
  /** 当前回合，从 1 起 */
  round: number;
  /** 敌方剩余气血 */
  enemyHp: number;
  /** 当前将执行的意图下标 */
  intentIndex: number;
  /** 已使用过的 once 选项下标 */
  used: number[];
  /** 冷却记录（C-018）：键 → 可再次使用的回合号；缺省视作空 */
  cooldowns?: Record<string, number>;
}

/** 多回合冲突的初始状态；非敌方冲突返回 null */
export function initialConflict(def: EventDef): ConflictState | null {
  if (!def.enemy) return null;
  return { round: 1, enemyHp: def.enemy.hp, intentIndex: 0, used: [], cooldowns: {} };
}

export type LethalLevel = 'none' | 'possible' | 'certain';

/** 估算一组效果对仙力造成的损失区间（已计入境界衰减与 scale: max） */
export function xianliLossRange(
  state: GameState,
  effects: readonly Effect[] | undefined,
): { min: number; max: number } {
  let min = 0;
  let max = 0;
  for (const effect of effects ?? []) {
    if (effect.target !== 'g.attrs.xianli' || effect.op !== 'sub') continue;
    const low = typeof effect.value === 'number' ? effect.value : effect.value.min;
    const high = typeof effect.value === 'number' ? effect.value : effect.value.max;
    const scale = effect.scale === 'max' ? state.attrs.xianliMax : 1;
    const realm = earlyRealmDamageScale(state.realm);
    max += high * scale * realm;
    if ((effect.chance ?? 1) >= 1) min += low * scale * realm;
  }
  return { min, max };
}

export function rangeLethal(
  state: GameState,
  range: { min: number; max: number },
): LethalLevel {
  if (range.max <= 0) return 'none';
  const xianli = state.attrs.xianli;
  if (range.max < xianli) return 'none';
  return range.min >= xianli ? 'certain' : 'possible';
}

/** 事前预警：这批效果是否可能 / 必然把仙力打到 0（即致死） */
export function lethalLevel(
  state: GameState,
  effects: readonly Effect[] | undefined,
): LethalLevel {
  return rangeLethal(state, xianliLossRange(state, effects));
}

interface LethalBranch {
  cost?: readonly Effect[] | undefined;
  check?: unknown;
  effects?: readonly Effect[] | undefined;
  success?: readonly Effect[] | undefined;
  failure?: readonly Effect[] | undefined;
}

/** 策略选项的最坏分支：代价 + 检定成功 / 失败分支中较危险的一支 */
function choiceLethal(state: GameState, choice: LethalBranch): LethalLevel {
  const cost = xianliLossRange(state, choice.cost);
  const branches = choice.check
    ? [xianliLossRange(state, choice.success), xianliLossRange(state, choice.failure)]
    : [xianliLossRange(state, choice.effects)];
  let min = Number.POSITIVE_INFINITY;
  let max = 0;
  for (const branch of branches) {
    min = Math.min(min, cost.min + branch.min);
    max = Math.max(max, cost.max + branch.max);
  }
  return rangeLethal(state, { min: Number.isFinite(min) ? min : cost.min, max });
}

const ATTR_KEYS = ['xianli', 'fali', 'qili', 'lingshi', 'xinjing', 'xinmo'] as const;
type AttrKey = (typeof ATTR_KEYS)[number];

export function stateContext(state: GameState, tidePeriodDays?: number): ExprContext {
  const tideValue = tideInfo(state, { tide: tidePeriodDays !== undefined ? { periodDays: tidePeriodDays } : undefined })?.value ?? 0;
  return {
    get(path) {
      if (path === 'tide') return tideValue;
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
      /** 地方声望（C-020）：renown.<factionId>，缺省 0 */
      if (path.startsWith('renown.')) return state.localRenown?.[path.slice(7)] ?? 0;

      return null;
    },
  };
}

export function isEventAvailable(state: GameState, def: EventDef, tidePeriodDays?: number): boolean {
  const last = state.eventLog[def.id];
  if (def.once && last !== undefined) return false;
  if (def.cooldown !== undefined && last !== undefined && state.day - last < def.cooldown) return false;
  if (def.cond && !evaluate(def.cond, stateContext(state, tidePeriodDays))) return false;
  return true;
}

/** 从事件池中按权重抽取一个当前可用的事件；排除 chainOnly 事件；没有可用事件时返回 null */
export function selectEvent(
  state: GameState,
  events: readonly EventDef[],
  pools: readonly string[],
  rng: Rng,
  tidePeriodDays?: number,
): EventDef | null {
  const candidates = events.filter(
    (def) =>
      def.chainOnly !== true &&
      def.pools.some((pool) => pools.includes(pool)) &&
      isEventAvailable(state, def, tidePeriodDays),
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

export interface ConflictIntentView {
  label: string;
  text: string;
  threat: Threat;
  lethal: LethalLevel;
}

/** 多回合冲突界面需要的敌方与回合信息 */
export interface ConflictView {
  enemyName: string;
  hp: number;
  maxHp: number;
  round: number;
  rounds: number;
  intent: ConflictIntentView;
  nextIntent: { label: string; threat: Threat } | null;
}

export interface EventChoiceView {
  index: number;
  label: string;
  /** 选项口吻标签（1–6 字；C-022，普通事件与 asEvent 对话统一由 view 带出） */
  tone?: string;
  check: { attr: Check['attr']; dc: number; modifier: number; chance: number } | null;
  risk: Threat | null;
  retreat: boolean;
  lethal: LethalLevel;
  enemyDamage: { success: number; failure: number } | null;
  /** 构筑联动（C-018）：来源标签「功法 / 符箓 / 阵法 / 傀儡」；事件自带选项缺省 */
  source?: string;
  /** 构筑联动：说明、剩余张数、冷却等提示文本 */
  hint?: string;
  /** 构筑联动：使用后的冷却回合数（0 表示无冷却） */
  cooldown?: number;
}

function kitHint(option: ConflictKitOption): string {
  const parts: string[] = [];
  if (option.description) parts.push(option.description);
  if (option.count !== undefined) parts.push(`余 ${option.count} 张`);
  if (option.cooldown > 0) parts.push(`冷却 ${option.cooldown} 回合`);
  return parts.join(' · ');
}

export interface EventView {
  id: string;
  kind: 'event' | 'conflict';
  title: string;
  text: string;
  choices: EventChoiceView[];
  conflict?: ConflictView | null;
}

function conflictViewOf(
  state: GameState,
  def: EventDef,
  conflict: ConflictState | null | undefined,
): ConflictView | null {
  const enemy = def.enemy;
  if (!enemy || !conflict) return null;
  const rounds = def.rounds ?? DEFAULT_CONFLICT_ROUNDS;
  const intent = enemy.intents[conflict.intentIndex % enemy.intents.length];
  if (!intent) return null;
  const next =
    enemy.intents.length > 1
      ? enemy.intents[(conflict.intentIndex + 1) % enemy.intents.length]
      : undefined;
  return {
    enemyName: enemy.name,
    hp: conflict.enemyHp,
    maxHp: enemy.hp,
    round: conflict.round,
    rounds,
    intent: {
      label: intent.label,
      text: intent.text,
      threat: intent.threat,
      lethal: lethalLevel(state, intent.effects),
    },
    nextIntent: next ? { label: next.label, threat: next.threat } : null,
  };
}

export function presentEvent(
  state: GameState,
  def: EventDef,
  placeName: string,
  npcName: string | null = null,
  conflict: ConflictState | null = null,
  world?: World,
): EventView {
  const context = stateContext(state, world?.tide?.periodDays);
  const tideLabel = tideInfo(state, { tide: world?.tide })?.label ?? '退潮';
  const conflictActive = Boolean(def.enemy && conflict);
  const round = conflict?.round ?? 1;

  const choices: EventChoiceView[] = def.choices
    .map((choice, index) => {
      const cooling =
        conflictActive &&
        choice.cooldown !== undefined &&
        (conflict?.cooldowns?.[`choice:${index}`] ?? 0) > round;
      const enabled =
        (!choice.cond || evaluate(choice.cond, context)) &&
        !(conflictActive && choice.once && conflict?.used.includes(index)) &&
        !cooling;
      return {
        index,
        label: choice.label,
        ...(choice.tone !== undefined ? { tone: choice.tone } : {}),
        enabled,
        check: choice.check
          ? {
              attr: choice.check.attr,
              dc: choice.check.dc,
              modifier: checkModifier(state, choice.check.attr),
              chance: checkChance(state, choice.check),
            }
          : null,
        risk: choice.risk ?? null,
        retreat: conflictActive && choice.retreat === true,
        lethal: choiceLethal(state, choice),
        enemyDamage:
          conflictActive && choice.enemyDamage
            ? {
                success: choice.enemyDamage.success ?? 0,
                failure: choice.enemyDamage.failure ?? 0,
              }
            : null,
      };
    })
    .filter((choice) => choice.enabled)
    .map(({ enabled: _enabled, ...rest }) => rest);

  /** 多回合冲突自动追加构筑联动选项（C-018）：已学主动功法、冲突符箓 / 阵法 / 傀儡 */
  if (conflictActive && conflict && world) {
    for (const option of buildConflictKitOptions(state, world, conflict)) {
      choices.push({
        index: option.index,
        label: option.label,
        check: option.check
          ? {
              attr: option.check.attr,
              dc: option.check.dc,
              modifier: checkModifier(state, option.check.attr),
              chance: checkChance(state, option.check),
            }
          : null,
        risk: option.check ? 'mid' : null,
        retreat: false,
        lethal: choiceLethal(state, option),
        enemyDamage: option.enemyDamage
          ? {
              success: option.enemyDamage.success ?? 0,
              failure: option.enemyDamage.failure ?? 0,
            }
          : null,
        source: option.sourceLabel,
        hint: kitHint(option),
        cooldown: option.cooldown,
      });
    }
  }

  return {
    id: def.id,
    kind: def.kind,
    title: def.title,
    text: def.text
      .replaceAll('{place}', placeName)
      .replaceAll('{npc}', npcName ?? '故人')
      .replaceAll('{tide}', tideLabel),
    choices,
    conflict: conflictViewOf(state, def, conflict),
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
  if (choice.cond && !evaluate(choice.cond, stateContext(state, world?.tide?.periodDays))) {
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
