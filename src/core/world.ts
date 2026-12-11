import type { ActionDef } from './action';
import type { ArtDef, CropDef, RecipeDef } from './art';
import type { EventDef } from './event';
import type { AffixDef, ItemDef, MarkDef } from './item';
import type { MapGraph } from './map';
import type { NpcDef } from './npc';
import type { QuestDef } from './quest';

export interface World {
  realmId: string;
  realmName: string;
  startNode: string;
  map: MapGraph;
  actions: Record<string, ActionDef>;
  events: EventDef[];
  quests: QuestDef[];
  npcs: NpcDef[];
  arts: ArtDef[];
  items: Record<string, ItemDef>;
  affixes: AffixDef[];
  marks: MarkDef[];
  recipes: RecipeDef[];
  crops: CropDef[];
  /** 每日触发一次事件检定的概率（主动行动） */
  eventChancePerDay: number;
  /** 背景时钟每日触发事件的概率；在线挂机时事件应远少于主动行动 */
  backgroundEventChancePerDay: number;
  /** 背景时钟两次事件的最小间隔（修仙日，按 1× 计）；实际间隔随倍速放大，保持真实时间频率恒定 */
  backgroundEventGapDays: number;
  /** 两次事件之间的最小间隔（修仙日），避免连续弹出互不相关的事件 */
  eventMinGapDays: number;
}
