import type { ActionDef } from './action';
import type { EventDef } from './event';
import type { MapGraph } from './map';

export interface World {
  realmId: string;
  realmName: string;
  startNode: string;
  map: MapGraph;
  actions: Record<string, ActionDef>;
  events: EventDef[];
  /** 每日触发一次事件检定的概率 */
  eventChancePerDay: number;
}
