import { registerEvent } from './codex';
import { findConflictKitOption } from './conflict-kit';
import {
  applyEffects,
  type Effect,
  type EffectContext,
  type EffectDelta,
} from './effects';
import {
  checkModifier,
  stateContext,
  type Check,
  type CheckOutcome,
  type ConflictState,
  type EventDef,
  type Threat,
} from './event';
import { evaluate } from './expr';
import { grantItems, removeItem } from './item';
import type { Rng } from './rng';
import type { GameState } from './state';
import type { World } from './world';

export type ConflictOutcome = 'continue' | 'win' | 'retreat' | 'timeout' | 'down';

/** 单回合结算摘要，用于界面反馈与任务信号判断 */
export interface ConflictResolution {
  outcome: ConflictOutcome;
  round: number;
  rounds: number;
  enemyName: string;
  enemyHp: number;
  enemyMaxHp: number;
  /** 本回合实际打掉敌方多少气血 */
  damage: number;
  /** 本回合实际出手的敌方意图；玩家撤退 / 跳过敌方回合时为 null */
  intentLabel: string | null;
  intentThreat: Threat | null;
  next: ConflictState | null;
}

export interface ConflictRoundResult {
  state: GameState;
  deltas: EffectDelta[];
  check: CheckOutcome | null;
  conflict: ConflictResolution;
}

/** 单回合内可执行的动作：事件选项与构筑联动选项共用同一套结算 */
interface ConflictActionInput {
  label: string;
  /** 冷却键：choice:<index> / tech:<id> / item:<defId> */
  key: string;
  /** 使用后的冷却回合数（0 = 无冷却） */
  cooldown: number;
  /** once 选项下标；仅事件自带选项可能有 */
  onceIndex?: number | undefined;
  retreat?: boolean | undefined;
  skipEnemy?: boolean | undefined;
  check?: Check | undefined;
  cost?: readonly Effect[] | undefined;
  effects?: readonly Effect[] | undefined;
  success?: readonly Effect[] | undefined;
  failure?: readonly Effect[] | undefined;
  enemyDamage?: { success?: number | undefined; failure?: number | undefined } | undefined;
  /** 结算前对状态做的额外变换（如消耗一张符箓） */
  consume?: ((state: GameState) => GameState) | undefined;
}

function applyList(
  current: GameState,
  effects: readonly Effect[] | undefined,
  rng: Rng,
  context: EffectContext,
  deltas: EffectDelta[],
): GameState {
  if (!effects || effects.length === 0) return current;
  const outcome = applyEffects(current, effects, rng, context);
  deltas.push(...outcome.deltas);
  return outcome.state;
}

function resolveTurn(
  state: GameState,
  def: EventDef,
  conflict: ConflictState,
  input: ConflictActionInput,
  rng: Rng,
  world?: World,
): ConflictRoundResult {
  const enemy = def.enemy;
  if (!enemy) throw new Error(`事件 ${def.id} 不是多回合冲突`);

  const rounds = def.rounds ?? 3;
  const context: EffectContext = world
    ? { grantItem: (current, defId, count, roll) => grantItems(current, world, defId, count, roll) }
    : {};

  let next = state;
  const deltas: EffectDelta[] = [];

  next = applyList(next, input.cost, rng, context, deltas);
  if (input.consume) next = input.consume(next);

  let check: CheckOutcome | null = null;
  if (input.check) {
    const roll = rng.int('conflict', 1, 100);
    const modifier = checkModifier(next, input.check.attr);
    const success = roll + modifier >= input.check.dc;
    check = { attr: input.check.attr, roll, modifier, dc: input.check.dc, success };
    next = applyList(next, success ? input.success : input.failure, rng, context, deltas);
  } else {
    next = applyList(next, input.effects, rng, context, deltas);
  }

  let enemyHp = conflict.enemyHp;
  let damage = 0;
  if (input.enemyDamage) {
    const raw = check
      ? check.success
        ? (input.enemyDamage.success ?? 0)
        : (input.enemyDamage.failure ?? 0)
      : (input.enemyDamage.success ?? 0);
    damage = Math.max(0, Math.min(enemyHp, Math.floor(raw)));
    enemyHp -= damage;
  }

  const used = input.onceIndex !== undefined ? [...conflict.used, input.onceIndex] : [...conflict.used];
  const intentIndex = conflict.intentIndex % enemy.intents.length;
  const intent = enemy.intents[intentIndex];
  if (!intent) throw new Error(`冲突 ${def.id} 缺少敌方意图`);

  const finish = (
    outcome: Exclude<ConflictOutcome, 'continue'>,
    acted: { label: string; threat: Threat } | null,
  ): ConflictRoundResult => {
    const logged = { ...next, eventLog: { ...next.eventLog, [def.id]: next.day } };
    return {
      state: registerEvent(logged, def.id),
      deltas,
      check,
      conflict: {
        outcome,
        round: conflict.round,
        rounds,
        enemyName: enemy.name,
        enemyHp,
        enemyMaxHp: enemy.hp,
        damage,
        intentLabel: acted?.label ?? null,
        intentThreat: acted?.threat ?? null,
        next: null,
      },
    };
  };

  /** 敌方气血归零：立即结算胜利效果 */
  if (enemyHp <= 0) {
    next = applyList(next, def.victory, rng, context, deltas);
    return finish('win', null);
  }

  /** 主动撤退：结算本选项后离场，敌人本回合不行动 */
  if (input.retreat) {
    return finish('retreat', null);
  }

  let acted: { label: string; threat: Threat } | null = null;
  if (!input.skipEnemy) {
    next = applyList(next, intent.effects, rng, context, deltas);
    acted = { label: intent.label, threat: intent.threat };
  }

  /** 仙力耗尽：冲突立即终止，后续由死亡判定接管（不推进剩余天数） */
  if (next.attrs.xianli <= 0) {
    return finish('down', acted);
  }

  /** 回合用尽：结算超时效果并结束 */
  if (conflict.round >= rounds) {
    next = applyList(next, def.timeout, rng, context, deltas);
    return finish('timeout', acted);
  }

  /** 冷却记录（C-018）：可再次使用的回合号 = 当前回合 + 冷却 + 1；过期键顺手清理 */
  const nextRound = conflict.round + 1;
  const cooldowns: Record<string, number> = {};
  for (const [key, readyRound] of Object.entries(conflict.cooldowns ?? {})) {
    if (readyRound > nextRound) cooldowns[key] = readyRound;
  }
  if (input.cooldown > 0) cooldowns[input.key] = conflict.round + input.cooldown + 1;

  const nextConflict: ConflictState = {
    round: nextRound,
    enemyHp,
    intentIndex: input.skipEnemy ? intentIndex : (intentIndex + 1) % enemy.intents.length,
    used,
    cooldowns,
  };

  return {
    state: registerEvent(next, def.id),
    deltas,
    check,
    conflict: {
      outcome: 'continue',
      round: conflict.round,
      rounds,
      enemyName: enemy.name,
      enemyHp,
      enemyMaxHp: enemy.hp,
      damage,
      intentLabel: acted?.label ?? null,
      intentThreat: acted?.threat ?? null,
      next: nextConflict,
    },
  };
}

/**
 * 多回合冲突：执行一个事件自带策略，结算检定 / 效果 / 对敌伤害，
 * 再按敌方当前意图结算敌方行动（除非撤退或 skipEnemy），最后推进回合并返回摘要。
 */
export function resolveConflictChoice(
  state: GameState,
  def: EventDef,
  conflict: ConflictState,
  choiceIndex: number,
  rng: Rng,
  world?: World,
): ConflictRoundResult {
  const choice = def.choices[choiceIndex];
  if (!choice) throw new Error(`事件 ${def.id} 不存在选项 ${choiceIndex}`);
  if (choice.cond && !evaluate(choice.cond, stateContext(state, world?.tide?.periodDays))) {
    throw new Error(`事件 ${def.id} 的选项 ${choiceIndex} 当前不可选`);
  }
  if (choice.once && conflict.used.includes(choiceIndex)) {
    throw new Error(`事件 ${def.id} 的选项 ${choiceIndex} 本场冲突已用过`);
  }
  const key = `choice:${choiceIndex}`;
  const cooldown = choice.cooldown ?? 0;
  if (cooldown > 0 && (conflict.cooldowns?.[key] ?? 0) > conflict.round) {
    throw new Error(`事件 ${def.id} 的选项 ${choiceIndex} 尚在冷却`);
  }

  return resolveTurn(
    state,
    def,
    conflict,
    {
      label: choice.label,
      key,
      cooldown,
      onceIndex: choice.once ? choiceIndex : undefined,
      retreat: choice.retreat,
      skipEnemy: choice.skipEnemy,
      check: choice.check,
      cost: choice.cost,
      effects: choice.effects,
      success: choice.success,
      failure: choice.failure,
      enemyDamage: choice.enemyDamage,
    },
    rng,
    world,
  );
}

/**
 * 多回合冲突：执行一个由构筑自动提供的联动选项（已学主动功法 / 冲突符箓 / 阵法 / 傀儡）。
 * 符箓消耗一张（优先下品实例）；阵法与傀儡不消耗，按冷却恢复。
 */
export function resolveConflictKitChoice(
  state: GameState,
  def: EventDef,
  conflict: ConflictState,
  actionIndex: number,
  rng: Rng,
  world: World,
): ConflictRoundResult {
  if (!def.enemy) throw new Error(`事件 ${def.id} 不是多回合冲突`);
  const option = findConflictKitOption(state, world, conflict, actionIndex);
  if (!option) throw new Error(`冲突 ${def.id} 的联动选项 ${actionIndex} 当前不可用`);

  const talismanUid = option.source === 'talisman' ? option.uid : undefined;
  return resolveTurn(
    state,
    def,
    conflict,
    {
      label: option.label,
      key: option.key,
      cooldown: option.source === 'talisman' ? 0 : option.cooldown,
      skipEnemy: option.skipEnemy,
      check: option.check,
      effects: option.effects,
      success: option.success,
      failure: option.failure,
      enemyDamage: option.enemyDamage,
      consume: talismanUid ? (current) => removeItem(current, talismanUid) : undefined,
    },
    rng,
    world,
  );
}
