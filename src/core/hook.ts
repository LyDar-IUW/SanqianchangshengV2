import { z } from 'zod';
import type { EventDef, EventView } from './event';

/**
 * 章末钩子：一段没有选项的收束叙事。
 * 任务完成时由引擎强制弹出一次，玩家点「继续」关掉；不进入事件池，也不参与事件检定。
 */
export const HookDefSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  text: z.string().min(1),
});

export type HookDef = z.infer<typeof HookDefSchema>;

/** 把钩子折成事件卡：选项为空，界面只显示「继续」 */
export function presentHook(hook: HookDef): { def: EventDef; view: EventView } {
  return {
    def: {
      id: hook.id,
      kind: 'event',
      title: hook.title,
      pools: [],
      weight: 1,
      text: hook.text,
      choices: [],
    },
    view: {
      id: hook.id,
      kind: 'event',
      title: hook.title,
      text: hook.text,
      choices: [],
    },
  };
}
