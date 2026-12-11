import type { ActionDef } from '../core/action';
import { buildMap } from '../core/map';
import type { World } from '../core/world';
import actionsFile from './actions.json';
import eventsFile from './events.json';
import mapFile from './map/lingshan.json';
import npcsFile from './npcs.json';
import questsFile from './quests.json';
import realmsFile from './realms.json';
import {
  ActionsFileSchema,
  EventsFileSchema,
  MapFileSchema,
  NpcsFileSchema,
  QuestsFileSchema,
  RealmsFileSchema,
} from './schema';

const EVENT_CHANCE_PER_DAY = 0.06;
const BACKGROUND_EVENT_CHANCE_PER_DAY = 0.012;
const EVENT_MIN_GAP_DAYS = 15;

const realms = RealmsFileSchema.parse(realmsFile);

export function realmName(realmIndex: number): string {
  const big = realms.bigRealms[Math.floor(realmIndex / 4)] ?? '';
  const small = realms.smallRealms[realmIndex % 4] ?? '';
  return `${big}${small}`;
}

export function loadWorld(): World {
  const map = MapFileSchema.parse(mapFile);
  const actions = ActionsFileSchema.parse(actionsFile);
  const events = EventsFileSchema.parse(eventsFile);
  const quests = QuestsFileSchema.parse(questsFile);
  const npcs = NpcsFileSchema.parse(npcsFile);

  const actionMap: Record<string, ActionDef> = {};
  for (const action of actions.actions) {
    if (actionMap[action.id]) throw new Error(`行动 id 重复：${action.id}`);
    actionMap[action.id] = action;
  }

  return {
    realmId: map.id,
    realmName: map.name,
    startNode: map.startNode,
    map: buildMap(map.nodes),
    actions: actionMap,
    events: events.events,
    quests: quests.quests,
    npcs: npcs.npcs,
    eventChancePerDay: EVENT_CHANCE_PER_DAY,
    backgroundEventChancePerDay: BACKGROUND_EVENT_CHANCE_PER_DAY,
    eventMinGapDays: EVENT_MIN_GAP_DAYS,
  };
}
