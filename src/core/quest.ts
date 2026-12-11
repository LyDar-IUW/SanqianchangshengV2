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
  type: z.enum(['reach', 'event', 'flag', 'realm']),
  label: z.string().min(1),
  count: z.number().int().min(1),
  node: z.string().optional(),
  event: z.string().optional(),
  flag: z.string().optional(),
  realm: z.number().int().min(0).optional(),
});

export const QuestDefSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
  cond: z.string().optional(),
  tasks: z.array(QuestTaskSchema).min(1),
  rewards: z.array(EffectSchema),
});

export type QuestTask = z.infer<typeof QuestTaskSchema>;
export type QuestDef = z.infer<typeof QuestDefSchema>;

export type QuestSignal =
  | { kind: 'travel'; node: string }
  | { kind: 'event'; eventId: string }
  | { kind: 'none' };

export interface SyncResult {
  state: GameState;
  completed: QuestDef[];
  rewards: EffectDelta[];
}

function progressOf(task: QuestTask, current: number, state: GameState, signal: QuestSignal): number {
  switch (task.type) {
    case 'reach':
      return signal.kind === 'travel' && signal.node === task.node ? task.count : current;
    case 'event':
      return signal.kind === 'event' && signal.eventId === task.event
        ? Math.min(task.count, current + 1)
        : current;
    case 'flag':
      return Math.min(task.count, state.flags[task.flag ?? ''] ?? 0);
    case 'realm':
      return state.realm >= (task.realm ?? 0) ? task.count : current;
  }
}

/**
 * 同步任务：接受条件已满足的新任务、按信号推进进度、结算完成的任务并发放奖励。
 * 返回新状态，不修改传入的状态。
 */
export function syncQuests(
  state: GameState,
  defs: readonly QuestDef[],
  signal: QuestSignal,
  world?: World,
): SyncResult {
  const quests = { ...state.quests };

  for (const def of defs) {
    if (quests[def.id]) continue;
    if (def.cond && !evaluate(def.cond, stateContext(state))) continue;
    quests[def.id] = { status: 'active', progress: {} };
  }

  const completed: QuestDef[] = [];
  for (const def of defs) {
    const record = quests[def.id];
    if (!record || record.status !== 'active') continue;

    const progress: Record<string, number> = { ...record.progress };
    for (const task of def.tasks) {
      progress[task.id] = progressOf(task, progress[task.id] ?? 0, state, signal);
    }

    const done = def.tasks.every((task) => (progress[task.id] ?? 0) >= task.count);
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

export interface QuestView {
  id: string;
  title: string;
  summary: string;
  tasks: { label: string; done: boolean; text: string }[];
}

export function questView(def: QuestDef, progress: Record<string, number> | undefined): QuestView {
  return {
    id: def.id,
    title: def.title,
    summary: def.summary,
    tasks: def.tasks.map((task) => {
      const value = Math.min(task.count, progress?.[task.id] ?? 0);
      return {
        label: task.label,
        done: value >= task.count,
        text: task.count > 1 ? `${value}/${task.count}` : '',
      };
    }),
  };
}
