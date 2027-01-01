import { z } from 'zod';
import { EventChoiceSchema, isEventAvailable, presentEvent, resolveChoice, type EventDef, type EventResolution, type EventView } from './event';
import type { Rng } from './rng';
import type { GameState } from './state';
import type { World } from './world';

/**
 * 对话卡：结构与事件一致，只是用 npc 取代 pools。
 * 复用事件引擎的检定、效果、去重（once / 冷却）与判定可见性，不另造叙事引擎。
 */
export const DialogueDefSchema = z.object({
  id: z.string().min(1),
  npc: z.string().min(1),
  title: z.string().min(1),
  text: z.string().min(1),
  weight: z.number().positive().default(10),
  once: z.boolean().optional(),
  cond: z.string().optional(),
  choices: z.array(EventChoiceSchema).min(1),
});

export type DialogueDef = z.infer<typeof DialogueDefSchema>;

/** 适配成事件定义：引擎按 `talk:<npcId>` 建池 */
export function asEvent(def: DialogueDef): EventDef {
  return {
    id: def.id,
    kind: 'event',
    title: def.title,
    pools: [`talk:${def.npc}`],
    weight: def.weight,
    ...(def.cond === undefined ? {} : { cond: def.cond }),
    ...(def.once === undefined ? {} : { once: def.once }),
    text: def.text,
    choices: def.choices,
  };
}

/** 该 NPC 当前可说的对话（条件满足且未被 once 用掉） */
export function availableDialogues(state: GameState, world: World, npcId: string): DialogueDef[] {
  return world.dialogues.filter(
    (def) => def.npc === npcId && isEventAvailable(state, asEvent(def), world.tide?.periodDays),
  );
}

export function pickDialogue(
  state: GameState,
  world: World,
  npcId: string,
  rng: Rng,
): DialogueDef | null {
  const list = availableDialogues(state, world, npcId);
  if (list.length === 0) return null;

  const index = rng.weighted('dialogue', list.map((def) => def.weight));
  return list[index] ?? null;
}

/**
 * 兜底寒暄：该人物当前没有可用对话卡时（条件未满足、once 已用尽或本来就没有对话）仍能当面说话。
 * 不写入世界对话表、不参与抽取，只保证 talk 类任务不会因对话耗尽而卡死。
 */
export function fallbackDialogue(npcId: string, npcName: string): DialogueDef {
  return {
    id: `dlg_fallback_${npcId}`,
    npc: npcId,
    title: npcName,
    text: `{npc}只点了点头，没有再多说什么。`,
    weight: 1,
    choices: [{ label: '告辞' }],
  };
}

export function presentDialogue(
  state: GameState,
  def: DialogueDef,
  npcName: string,
  placeName: string,
  world?: World,
): EventView {
  return presentEvent(state, asEvent(def), placeName, npcName, null, world);
}

export function resolveDialogue(
  state: GameState,
  def: DialogueDef,
  choiceIndex: number,
  rng: Rng,
  world: World,
): EventResolution {
  return resolveChoice(state, asEvent(def), choiceIndex, rng, world);
}
