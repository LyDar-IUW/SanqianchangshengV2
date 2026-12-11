import type { ActionDef } from './action';
import type { EventDef } from './event';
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
  /** 每日触发一次事件检定的概率 */
  eventChancePerDay: number;
  /** 两次事件之间的最小间隔（修仙日），避免连续弹出互不相关的事件 */
  eventMinGapDays: number;
}
