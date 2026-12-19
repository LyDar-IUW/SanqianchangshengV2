import { z } from 'zod';
import { artLevel } from './art';
import { REALM_COUNT, xiuweiNeed } from './balance';
import { breakthroughOdds } from './breakthrough';
import { codexProgress } from './codex';
import { applyEffects, EffectSchema, type EffectDelta } from './effects';
import { questTaskGuidance } from './guidance';
import { grantItems, ModifierSchema } from './item';
import { questTasks } from './quest';
import { Rng } from './rng';
import type { GameState } from './state';
import type { World } from './world';

/** 目标分组：成就 / 里程碑 / 图鉴目标 / 长线目标（C-019） */
export const GOAL_KINDS = ['achievement', 'milestone', 'codex', 'goal'] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];

export const GOAL_KIND_LABEL: Record<GoalKind, string> = {
  milestone: '里程碑',
  achievement: '成就',
  codex: '图鉴目标',
  goal: '长线目标',
};

/**
 * 目标条件（世界无关，六图共享）：
 * legacy = 轮回 meta（C-019）；进度一律按「当前值 / 目标值」展示与结算。
 */
export const GoalTargetSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('realm'), value: z.number().int().min(0).max(REALM_COUNT - 1) }),
  z.object({ type: z.literal('maxRealm'), value: z.number().int().min(0).max(REALM_COUNT - 1) }),
  z.object({ type: z.literal('day'), value: z.number().int().min(1) }),
  z.object({ type: z.literal('life'), value: z.number().int().min(1) }),
  z.object({
    type: z.literal('codex'),
    category: z.enum(['items', 'affixes', 'nodes', 'events']),
    count: z.number().int().min(1),
  }),
  z.object({ type: z.literal('art'), artId: z.string().min(1), level: z.number().int().min(2).max(20) }),
  z.object({ type: z.literal('mark'), markId: z.string().min(1) }),
  z.object({ type: z.literal('techniques'), value: z.number().int().min(1) }),
  z.object({ type: z.literal('events'), value: z.number().int().min(1) }),
]);
export type GoalTarget = z.infer<typeof GoalTargetSchema>;

export const GoalDefSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  kind: z.enum(GOAL_KINDS),
  target: GoalTargetSchema,
  /** 达成时奖励的道韵（缺省 0） */
  legacy: z.number().int().min(0).optional(),
  /** 达成时的其他奖励（沿用 Effect 白名单） */
  effects: z.array(EffectSchema).optional(),
});
export type GoalDef = z.infer<typeof GoalDefSchema>;

export const LegacyUpgradeDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  maxRank: z.number().int().min(1).max(10),
  /** 每阶消耗道韵；长度必须等于 maxRank（validate 校验） */
  cost: z.array(z.number().int().min(0)).min(1),
  /** 每阶叠加的修正 */
  modifiers: z.array(ModifierSchema),
  /** 每 1 阶在转世时额外提供的新世初始灵石（缺省 0） */
  startLingshi: z.number().int().min(0).optional(),
});
export type LegacyUpgradeDef = z.infer<typeof LegacyUpgradeDefSchema>;

export const ReincarnationFileSchema = z.object({
  legacy: z.array(LegacyUpgradeDefSchema).default([]),
  goals: z.array(GoalDefSchema).default([]),
  notes: z.array(z.string().min(1)).default([]),
});
export type ReincarnationFile = z.infer<typeof ReincarnationFileSchema>;

/** 转世可得道韵：基础 1 + 大境数 + 每 500 日 + 每完成 5 个任务 */
export function legacyGain(state: GameState): number {
  const doneQuests = Object.values(state.quests).filter((record) => record.status === 'done').length;
  return 1 + Math.floor(state.realm / 4) + Math.floor(state.day / 500) + Math.floor(doneQuests / 5);
}

/** 转世新世的初始灵石加成：Σ（传承阶数 × startLingshi） */
export function legacyStartLingshi(state: GameState, world: World): number {
  let bonus = 0;
  for (const upgrade of world.legacyUpgrades ?? []) {
    const rank = state.legacyRanks[upgrade.id] ?? 0;
    if (rank <= 0) continue;
    bonus += rank * (upgrade.startLingshi ?? 0);
  }
  return bonus;
}

export type LegacyFailure = 'unknown-legacy' | 'max-rank' | 'not-enough-legacy';
export type LegacyResult =
  | { ok: true; state: GameState; rank: number; cost: number }
  | { ok: false; reason: LegacyFailure };

/** 用道韵提升一阶传承；成功立即生效（修正进 collectModifiers，初始灵石在下次转世生效） */
export function buyLegacyRank(state: GameState, world: World, id: string): LegacyResult {
  const def = (world.legacyUpgrades ?? []).find((candidate) => candidate.id === id);
  if (!def) return { ok: false, reason: 'unknown-legacy' };

  const rank = state.legacyRanks[id] ?? 0;
  if (rank >= def.maxRank) return { ok: false, reason: 'max-rank' };

  const cost = def.cost[rank] ?? 0;
  if (state.legacy < cost) return { ok: false, reason: 'not-enough-legacy' };

  return {
    ok: true,
    state: {
      ...state,
      legacy: state.legacy - cost,
      legacyRanks: { ...state.legacyRanks, [id]: rank + 1 },
    },
    rank: rank + 1,
    cost,
  };
}

export interface TargetProgress {
  current: number;
  target: number;
  done: boolean;
}

/** 单个目标的进度：current / target / 是否达成（只读 state 与 world） */
export function targetProgress(target: GoalTarget, state: GameState, world: World): TargetProgress {
  switch (target.type) {
    case 'realm':
      return { current: state.realm, target: target.value, done: state.realm >= target.value };
    case 'maxRealm': {
      const best = Math.max(state.realm, ...state.pastLives.map((life) => life.realm));
      return { current: best, target: target.value, done: best >= target.value };
    }
    case 'day':
      return { current: state.day, target: target.value, done: state.day >= target.value };
    case 'life':
      return { current: state.life, target: target.value, done: state.life >= target.value };
    case 'codex': {
      const progress = codexProgress(state, world);
      const entry = progress[target.category];
      return { current: entry.found, target: target.count, done: entry.found >= target.count };
    }
    case 'art': {
      const level = artLevel(state, target.artId);
      return { current: level, target: target.level, done: level >= target.level };
    }
    case 'mark': {
      const owned = state.marks.includes(target.markId) ? 1 : 0;
      return { current: owned, target: 1, done: owned >= 1 };
    }
    case 'techniques':
      return {
        current: state.techniques.length,
        target: target.value,
        done: state.techniques.length >= target.value,
      };
    case 'events': {
      const past = state.pastLives.reduce((sum, life) => sum + life.events, 0);
      const current = Object.keys(state.eventLog).length + past;
      return { current, target: target.value, done: current >= target.value };
    }
  }
}

export interface GoalStatus {
  def: GoalDef;
  /** 展示用进度（已夹在 0…target 内） */
  current: number;
  target: number;
  /** 已达成（已解锁或当前已满足条件） */
  done: boolean;
  /** 解锁日；尚未解锁为 null */
  unlockedDay: number | null;
}

export function goalStatuses(state: GameState, world: World): GoalStatus[] {
  return (world.goals ?? []).map((def) => {
    const progress = targetProgress(def.target, state, world);
    const unlockedDay = state.achievements[def.id] ?? null;
    return {
      def,
      current: Math.min(progress.current, progress.target),
      target: progress.target,
      done: unlockedDay !== null || progress.done,
      unlockedDay,
    };
  });
}

export interface AchievementOutcome {
  state: GameState;
  unlocked: GoalDef[];
  deltas: EffectDelta[];
}

/**
 * 结算达成目标：发放道韵与 effects（物品走 grantItems），记录解锁日。
 * 一次结算内可连锁解锁（奖励物品可推进图鉴目标），按 world.goals 顺序循环至稳定。
 */
export function evaluateAchievements(state: GameState, world: World): AchievementOutcome {
  const goals = world.goals ?? [];
  if (goals.length === 0) return { state, unlocked: [], deltas: [] };

  let next = state;
  const unlocked: GoalDef[] = [];
  const deltas: EffectDelta[] = [];
  const rng = new Rng(state.rng);
  let rngUsed = false;
  let pass = 0;
  let changed = true;

  while (changed && pass <= goals.length) {
    changed = false;
    pass += 1;
    for (const def of goals) {
      if (next.achievements[def.id] !== undefined) continue;
      if (!targetProgress(def.target, next, world).done) continue;

      next = {
        ...next,
        achievements: { ...next.achievements, [def.id]: next.day },
        legacy: next.legacy + (def.legacy ?? 0),
      };

      if (def.effects && def.effects.length > 0) {
        rngUsed = true;
        const outcome = applyEffects(next, def.effects, rng, {
          grantItem: (current, defId, count, roll) => grantItems(current, world, defId, count, roll),
        });
        next = outcome.state;
        deltas.push(...outcome.deltas);
      }

      unlocked.push(def);
      changed = true;
    }
  }

  return { state: rngUsed ? { ...next, rng: rng.snapshot() } : next, unlocked, deltas };
}

export type NextStepKind = 'breakthrough' | 'quest' | 'resource' | 'goal' | 'cultivation';

export interface NextStep {
  kind: NextStepKind;
  text: string;
  /** 可定位的地点 id；没有则 null */
  nodeId: string | null;
}

/**
 * 目标面板的「下一步建议」：突破 → 当前任务步骤（含资源缺口）→ 最接近的目标 → 修炼。
 * 只读 state / world，不依赖界面。
 */
export function nextSteps(state: GameState, world: World): NextStep[] {
  const steps: NextStep[] = [];
  const odds = breakthroughOdds(state, world);
  if (odds.eligible) {
    steps.push({
      kind: 'breakthrough',
      text: `修为圆满，可尝试突破（成功率约 ${Math.round(odds.chance * 100)}%）`,
      nodeId: null,
    });
  }

  /** 首个活动任务的第一个未完成步骤 */
  let questStepAdded = false;
  for (const def of world.quests) {
    const record = state.quests[def.id];
    if (record?.status !== 'active') continue;
    for (const task of questTasks(def)) {
      if ((record.progress[task.id] ?? 0) >= task.count) continue;

      const guidance = questTaskGuidance(task, world, state);
      const head = `任务「${def.title}」：${guidance?.text ?? task.label}`;
      let kind: NextStepKind = 'quest';
      let suffix = '';

      if (task.type === 'collect' && task.item) {
        const owned = state.inventory.filter((item) => item.defId === task.item).length;
        const missing = Math.max(0, task.count - owned);
        if (missing > 0) {
          kind = 'resource';
          const itemName = world.items[task.item]?.name ?? task.item;
          suffix = `（现有 ${owned}，尚缺 ${missing} ${itemName}）`;
        }
      } else if (task.type === 'craft' && task.item) {
        const recipe = world.recipes.find((candidate) => candidate.output === task.item);
        if (recipe) {
          const missing = recipe.inputs
            .map((input) => {
              const owned = state.inventory.filter((item) => item.defId === input.itemId).length;
              return { name: world.items[input.itemId]?.name ?? input.itemId, lack: input.count - owned };
            })
            .filter((entry) => entry.lack > 0);
          if (missing.length > 0) {
            kind = 'resource';
            suffix = `（缺 ${missing.map((entry) => `${entry.name}×${entry.lack}`).join('、')}）`;
          }
        }
      }

      steps.push({ kind, text: `${head}${suffix}`, nodeId: guidance?.nodeId ?? null });
      questStepAdded = true;
      break;
    }
    if (questStepAdded) break;
  }

  /** 尚未达成目标里进度比最高的一项 */
  if (steps.length < 3) {
    const pending = goalStatuses(state, world).filter((status) => status.unlockedDay === null);
    if (pending.length > 0) {
      const sorted = [...pending].sort(
        (a, b) => b.current / Math.max(1, b.target) - a.current / Math.max(1, a.target),
      );
      const top = sorted[0];
      if (top) {
        steps.push({
          kind: 'goal',
          text: `目标「${top.def.title}」：${Math.floor(top.current)}/${top.target}`,
          nodeId: null,
        });
      }
    }
  }

  if (!steps.some((step) => step.kind !== 'goal')) {
    steps.push({
      kind: 'cultivation',
      text: `修为 ${Math.floor(state.xiuwei)}/${Math.floor(xiuweiNeed(state.realm))}，可在闭关中继续修炼`,
      nodeId: null,
    });
  }

  return steps.slice(0, 3);
}
