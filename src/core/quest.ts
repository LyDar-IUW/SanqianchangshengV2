import { z } from 'zod';
import { EffectSchema, applyEffects, type EffectContext, type EffectDelta } from './effects';
import { stateContext } from './event';
import { evaluate } from './expr';
import { grantItems } from './item';
import { Rng } from './rng';
import type { GameState } from './state';
import type { World } from './world';

export const QuestTaskSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['reach', 'event', 'flag', 'realm', 'craft', 'talk', 'collect']),
  label: z.string().min(1),
  count: z.number().int().min(1),
  node: z.string().optional(),
  event: z.string().optional(),
  flag: z.string().optional(),
  realm: z.number().int().min(0).optional(),
  /** craft / collect 的物品 id；craft 指炼制产出的物品 */
  item: z.string().optional(),
  /** talk 指向的人物 id */
  npc: z.string().optional(),
});

export const QuestObjectiveSchema = z.object({
  id: z.string().min(1),
  /** 环内小结标题；缺省时只显示步骤 */
  title: z.string().optional(),
  tasks: z.array(QuestTaskSchema).min(1),
});

export const QuestDefSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    summary: z.string().min(1),
    cond: z.string().optional(),
    /** 第几章（从 1 起）；主线用于分章展示 */
    chapter: z.number().int().min(1).optional(),
    /** 章内第几环（1–3） */
    ring: z.number().int().min(1).max(3).optional(),
    /** 无 objectives 时的任务步骤 */
    tasks: z.array(QuestTaskSchema).min(1).optional(),
    /** 有 objectives 时忽略顶层 tasks */
    objectives: z.array(QuestObjectiveSchema).min(1).optional(),
    /** 完成后自动解锁的下一任务 id */
    next: z.string().min(1).optional(),
    /** 完成时强制弹出的章末钩子 id（见 hooks） */
    hook: z.string().min(1).optional(),
    rewards: z.array(EffectSchema),
  })
  .refine((def) => def.tasks !== undefined || def.objectives !== undefined, {
    message: '任务必须提供 tasks 或 objectives',
  });

export type QuestTask = z.infer<typeof QuestTaskSchema>;
export type QuestObjective = z.infer<typeof QuestObjectiveSchema>;
export type QuestDef = z.infer<typeof QuestDefSchema>;

/** 有 objectives 时按环分组，否则视为单组，供视图与校验共用 */
export function questObjectives(def: QuestDef): QuestObjective[] {
  if (def.objectives) return def.objectives;
  return [{ id: def.id, tasks: def.tasks ?? [] }];
}

/** 展平后的任务步骤：不论写在 objectives 还是顶层 tasks，进度都按步骤 id 记 */
export function questTasks(def: QuestDef): QuestTask[] {
  return questObjectives(def).flatMap((objective) => objective.tasks);
}

export type QuestSignal =
  | { kind: 'travel'; node: string }
  | { kind: 'event'; eventId: string }
  | { kind: 'craft'; item: string }
  | { kind: 'talk'; npc: string }
  | { kind: 'none' };

export interface SyncResult {
  state: GameState;
  completed: QuestDef[];
  rewards: EffectDelta[];
}

/** 单步进度推进（任务与地方委托 C-020 共用） */
export function taskProgress(task: QuestTask, current: number, state: GameState, signal: QuestSignal): number {
  switch (task.type) {
    case 'reach':
      /** 已身处目标地点同样算抵达（避免「在墟市炼丹 → 下一环到墟市看行情」要求原地离开再回来） */
      if (state.location === task.node) return task.count;
      return signal.kind === 'travel' && signal.node === task.node ? task.count : current;
    case 'event':
      return signal.kind === 'event' && signal.eventId === task.event
        ? Math.min(task.count, current + 1)
        : current;
    case 'craft':
      return signal.kind === 'craft' && signal.item === task.item
        ? Math.min(task.count, current + 1)
        : current;
    case 'talk':
      return signal.kind === 'talk' && signal.npc === task.npc
        ? Math.min(task.count, current + 1)
        : current;
    case 'collect': {
      /** 收集看当前持有量；进度只增不减，避免卖材料把任务打回 */
      const owned = state.inventory.filter((item) => item.defId === task.item).length;
      return Math.max(current, Math.min(task.count, owned));
    }
    case 'flag':
      return Math.min(task.count, state.flags[task.flag ?? ''] ?? 0);
    case 'realm':
      return state.realm >= (task.realm ?? 0) ? task.count : current;
  }
}

/**
 * 同步任务：接受条件已满足的新任务、按信号推进进度、结算完成的任务并发放奖励。
 * 任务链按 `next` 串起来：只有全部前驱任务都已完成，后继任务才会被接受。
 * 返回新状态，不修改传入的状态。
 */
export function syncQuests(
  state: GameState,
  defs: readonly QuestDef[],
  signal: QuestSignal,
  world?: World,
): SyncResult {
  const quests = { ...state.quests };

  /** 后继 → 前驱：`next` 是唯一的链式解锁依据 */
  const predecessors = new Map<string, string[]>();
  for (const def of defs) {
    if (!def.next) continue;
    const list = predecessors.get(def.next) ?? [];
    list.push(def.id);
    predecessors.set(def.next, list);
  }

  for (const def of defs) {
    if (quests[def.id]) continue;
    const prevs = predecessors.get(def.id);
    if (prevs?.some((id) => quests[id]?.status !== 'done')) continue;
    if (def.cond && !evaluate(def.cond, stateContext(state, world?.tide?.periodDays))) continue;
    quests[def.id] = { status: 'active', progress: {} };
  }

  const completed: QuestDef[] = [];
  for (const def of defs) {
    const record = quests[def.id];
    if (!record || record.status !== 'active') continue;

    const progress: Record<string, number> = { ...record.progress };
    for (const task of questTasks(def)) {
      progress[task.id] = taskProgress(task, progress[task.id] ?? 0, state, signal);
    }

    const tasks = questTasks(def);
    const done = tasks.length > 0 && tasks.every((task) => (progress[task.id] ?? 0) >= task.count);
    quests[def.id] = { status: done ? 'done' : 'active', progress };
    if (done) completed.push(def);
  }

  const rng = new Rng(state.rng);
  let next: GameState = { ...state, quests };
  const rewards: EffectDelta[] = [];
  const context: EffectContext = world
    ? { grantItem: (current, defId, count, roll) => grantItems(current, world, defId, count, roll) }
    : {};

  for (const def of completed) {
    const outcome = applyEffects(next, def.rewards, rng, context);
    next = outcome.state;
    rewards.push(...outcome.deltas);
  }

  return { state: { ...next, rng: rng.snapshot() }, completed, rewards };
}

export interface QuestViewTask {
  label: string;
  done: boolean;
  text: string;
}

export interface QuestViewObjective {
  id: string;
  /** 环内小结标题；没有标题时界面只列出步骤 */
  title: string;
  tasks: QuestViewTask[];
}

export interface QuestView {
  id: string;
  title: string;
  summary: string;
  /** 分章信息；非主线任务为 null */
  chapter: number | null;
  ring: number | null;
  /** 展平后的步骤，兼容只看 tasks 的旧界面 */
  tasks: QuestViewTask[];
  /** 按 objectives 分组的步骤；无 objectives 时只有一组 */
  objectives: QuestViewObjective[];
}

export function questView(def: QuestDef, progress: Record<string, number> | undefined): QuestView {
  const tasksOf = (tasks: readonly QuestTask[]): QuestViewTask[] =>
    tasks.map((task) => {
      const value = Math.min(task.count, progress?.[task.id] ?? 0);
      return {
        label: task.label,
        done: value >= task.count,
        text: task.count > 1 ? `${value}/${task.count}` : '',
      };
    });

  const objectives = questObjectives(def).map((objective) => ({
    id: objective.id,
    title: objective.title ?? '',
    tasks: tasksOf(objective.tasks),
  }));

  return {
    id: def.id,
    title: def.title,
    summary: def.summary,
    chapter: def.chapter ?? null,
    ring: def.ring ?? null,
    tasks: objectives.flatMap((objective) => objective.tasks),
    objectives,
  };
}
