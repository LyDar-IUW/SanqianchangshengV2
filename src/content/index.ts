import type { ActionDef } from '../core/action';
import type { ArtDef, CropDef, RecipeDef } from '../core/art';
import type { EventDef } from '../core/event';
import type { AffixDef, ItemDef } from '../core/item';
import { buildMap } from '../core/map';
import type { NpcDef } from '../core/npc';
import type { QuestDef } from '../core/quest';
import type { World } from '../core/world';
import actionsFile from './actions.json';
import affixesFile from './affixes.json';
import artsFile from './arts.json';
import conflictsFile from './conflicts.json';
import cropsFile from './crops.json';
import eventsFile from './events.json';
import itemsFile from './items.json';
import mapFile from './map/lingshan.json';
import marksFile from './marks.json';
import npcsFile from './npcs.json';
import questsFile from './quests.json';
import realmsFile from './realms.json';
import recipesFile from './recipes.json';
import {
  ActionsFileSchema,
  AffixesFileSchema,
  ArtsFileSchema,
  ConflictsFileSchema,
  CropsFileSchema,
  EventsFileSchema,
  ItemsFileSchema,
  MapFileSchema,
  MarksFileSchema,
  NpcsFileSchema,
  QuestsFileSchema,
  RealmsFileSchema,
  RecipesFileSchema,
} from './schema';

const EVENT_CHANCE_PER_DAY = 0.06;
const BACKGROUND_EVENT_CHANCE_PER_DAY = 0.012;
const BACKGROUND_EVENT_GAP_DAYS = 150;
const EVENT_MIN_GAP_DAYS = 15;

const realms = RealmsFileSchema.parse(realmsFile);

export function realmName(realmIndex: number): string {
  const big = realms.bigRealms[Math.floor(realmIndex / 4)] ?? '';
  const small = realms.smallRealms[realmIndex % 4] ?? '';
  return `${big}${small}`;
}

function indexById<T extends { id: string }>(list: readonly T[], label: string): Record<string, T> {
  const result: Record<string, T> = {};
  for (const entry of list) {
    if (result[entry.id]) throw new Error(`${label} id 重复：${entry.id}`);
    result[entry.id] = entry;
  }
  return result;
}

export function loadWorld(): World {
  const map = MapFileSchema.parse(mapFile);
  const actions = ActionsFileSchema.parse(actionsFile);
  const events = EventsFileSchema.parse(eventsFile);
  const conflicts = ConflictsFileSchema.parse(conflictsFile);
  const quests = QuestsFileSchema.parse(questsFile);
  const npcs = NpcsFileSchema.parse(npcsFile);
  const arts = ArtsFileSchema.parse(artsFile);
  const items = ItemsFileSchema.parse(itemsFile);
  const affixes = AffixesFileSchema.parse(affixesFile);
  const recipes = RecipesFileSchema.parse(recipesFile);
  const crops = CropsFileSchema.parse(cropsFile);
  const marks = MarksFileSchema.parse(marksFile);

  return {
    realmId: map.id,
    realmName: map.name,
    startNode: map.startNode,
    map: buildMap(map.nodes),
    actions: indexById(actions.actions, '行动'),
    events: [...events.events, ...conflicts.conflicts],
    quests: quests.quests,
    npcs: npcs.npcs,
    arts: arts.arts,
    items: indexById(items.items, '物品'),
    affixes: affixes.affixes,
    marks: marks.marks,
    recipes: recipes.recipes,
    crops: crops.crops,
    eventChancePerDay: EVENT_CHANCE_PER_DAY,
    backgroundEventChancePerDay: BACKGROUND_EVENT_CHANCE_PER_DAY,
    backgroundEventGapDays: BACKGROUND_EVENT_GAP_DAYS,
    eventMinGapDays: EVENT_MIN_GAP_DAYS,
  };
}
