import { registerEvent } from './codex';
import {
  applyEffects,
  type EffectContext,
  type EffectDelta,
} from './effects';
import {
  checkModifier,
  stateContext,
  type CheckOutcome,
  type ConflictState,
  type EventDef,
  type Threat,
} from './event';
import { evaluate } from './expr';
import { grantItems } from './item';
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

function applyList(
  current: GameState,
  effects: EventDef['choices'][number]['cost'],
  rng: Rng,
  context: EffectContext,
  deltas: EffectDelta[],
): GameState {
  if (!effects || effects.length === 0) return current;
  const outcome = applyEffects(current, effects, rng, context);
  deltas.push(...outcome.deltas);
  return outcome.state;
}

/**
 * 多回合冲突：执行一个策略，结算检定 / 效果 / 对敌伤害，
 * 再按敌方当前意图结算敌方行动（除非撤退或 skipEnemy），最后推进回合并返回摘要。
 * 胜利、撤退、回合耗尽、仙力耗尽都会结束冲突并写入 eventLog；
 * 未结束时 next 非空，由 sim 层构造下一回合的待决事件。
 */
export function resolveConflictChoice(
  state: GameState,
  def: EventDef,
  conflict: ConflictState,
  choiceIndex: number,
  rng: Rng,
  world?: World,
): ConflictRoundResult {
  const enemy = def.enemy;
  if (!enemy) throw new Error(`事件 ${def.id} 不是多回合冲突`);

  const choice = def.choices[choiceIndex];
  if (!choice) throw new Error(`事件 ${def.id} 不存在选项 ${choiceIndex}`);
  if (choice.cond && !evaluate(choice.cond, stateContext(state))) {
    throw new Error(`事件 ${def.id} 的选项 ${choiceIndex} 当前不可选`);
  }
  if (choice.once && conflict.used.includes(choiceIndex)) {
    throw new Error(`事件 ${def.id} 的选项 ${choiceIndex} 本场冲突已用过`);
  }

  const rounds = def.rounds ?? 3;
  const context: EffectContext = world
    ? { grantItem: (current, defId, count, roll) => grantItems(current, world, defId, count, roll) }
    : {};

  let next = state;
  const deltas: EffectDelta[] = [];

  next = applyList(next, choice.cost, rng, context, deltas);

  let check: CheckOutcome | null = null;
  if (choice.check) {
    const roll = rng.int('conflict', 1, 100);
    const modifier = checkModifier(next, choice.check.attr);
    const success = roll + modifier >= choice.check.dc;
    check = { attr: choice.check.attr, roll, modifier, dc: choice.check.dc, success };
    next = applyList(next, success ? choice.success : choice.failure, rng, context, deltas);
  } else {
    next = applyList(next, choice.effects, rng, context, deltas);
  }

  let enemyHp = conflict.enemyHp;
  let damage = 0;
  if (choice.enemyDamage) {
    const raw = check
      ? check.success
        ? (choice.enemyDamage.success ?? 0)
        : (choice.enemyDamage.failure ?? 0)
      : (choice.enemyDamage.success ?? 0);
    damage = Math.max(0, Math.min(enemyHp, Math.floor(raw)));
    enemyHp -= damage;
  }

  const used = choice.once ? [...conflict.used, choiceIndex] : [...conflict.used];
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
  if (choice.retreat) {
    return finish('retreat', null);
  }

  let acted: { label: string; threat: Threat } | null = null;
  if (!choice.skipEnemy) {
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

  const nextConflict: ConflictState = {
    round: conflict.round + 1,
    enemyHp,
    intentIndex: choice.skipEnemy ? intentIndex : (intentIndex + 1) % enemy.intents.length,
    used,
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
