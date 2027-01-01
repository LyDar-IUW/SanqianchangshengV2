import type { ActionDef } from '../core/action';
import type { ArtDef, CropDef, RecipeDef } from '../core/art';
import { faliMax, xianliMax } from '../core/balance';
import type { EventDef } from '../core/event';
import type { AffixDef, ItemDef, MarkDef } from '../core/item';
import { buildMap } from '../core/map';
import type { NpcDef } from '../core/npc';
import type { QuestDef } from '../core/quest';
import type { World } from '../core/world';
import { HelpFileSchema } from '../core/help';
import { LocalLoopFileSchema } from '../core/local-loop';
import { ReincarnationFileSchema } from '../core/meta';
import type { ClueDef } from '../core/clues';
import type { ExpeditionDef } from '../core/expedition';
import actionsFile from './actions.json';
import affixesFile from './affixes.json';
import artsFile from './arts.json';
import cropsFile from './crops.json';
import daotuFile from './daotu.json';
import itemsFile from './items.json';
import marksFile from './marks.json';
import pathsFile from './paths.json';
import realmsFile from './realms.json';
import recipesFile from './recipes.json';
import techniquesFile from './techniques.json';
import {
  ActionsFileSchema,
  AffixesFileSchema,
  ArtsFileSchema,
  CropsFileSchema,
  EventsFileSchema,
  ItemsFileSchema,
  MapFileSchema,
  MarksFileSchema,
  NpcsFileSchema,
  PathsFileSchema,
  QuestsFileSchema,
  RealmsFileSchema,
  RecipesFileSchema,
  TechniquesFileSchema,
  DaotuFileSchema,
  DialoguesFileSchema,
  CluesFileSchema,
  ExpeditionsFileSchema,
  type PathDef,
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

/** 内容按地图分文件：世界按仙途挑选对应的地图与该地图专属的事件、任务、人物 */
const mapFiles = import.meta.glob('./maps/*.json', { eager: true, import: 'default' });
const eventFiles = import.meta.glob('./events/*.json', { eager: true, import: 'default' });
const questFiles = import.meta.glob('./quests/*.json', { eager: true, import: 'default' });
const npcFiles = import.meta.glob('./npcs/*.json', { eager: true, import: 'default' });
const dialogueFiles = import.meta.glob('./dialogues/*.json', { eager: true, import: 'default' });
/** 轮回 meta（C-019）可选：没有该文件时传承与目标为空表 */
const reincarnationFiles = import.meta.glob('./reincarnation.json', { eager: true, import: 'default' });
/** 本地沙盒循环（C-020）按图可选：没有 loops/<mapId>.json 时三张表为空 */
const loopFiles = import.meta.glob('./loops/*.json', { eager: true, import: 'default' });
/** 帮助 / 百科与首次提示（C-021）可选：没有 help.json 时三张表为空 */
const helpFiles = import.meta.glob('./help.json', { eager: true, import: 'default' });
/** 探索线索（C-022）与远航秘境（C-022）可选：没有对应文件时为空表 */
const clueFiles = import.meta.glob('./clues.json', { eager: true, import: 'default' });
const expeditionFiles = import.meta.glob('./expeditions.json', { eager: true, import: 'default' });

function pick(files: Record<string, unknown>, key: string, label: string): unknown {
  const file = files[key];
  if (file === undefined) throw new Error(`缺少${label}：${key}`);
  return file;
}

/** 全量线索 / 远航秘境定义（跨地图合并，供 validate 做全局 id 唯一与 pathId 合法性校验） */
export const ALL_CLUES: readonly ClueDef[] = clueFiles['./clues.json']
  ? CluesFileSchema.parse(clueFiles['./clues.json']).clues
  : [];
export const ALL_EXPEDITIONS: readonly ExpeditionDef[] = expeditionFiles['./expeditions.json']
  ? ExpeditionsFileSchema.parse(expeditionFiles['./expeditions.json']).expeditions
  : [];

export const DEFAULT_PATH_ID = 'sect';

export const PATHS: readonly PathDef[] = PathsFileSchema.parse(pathsFile).paths;

export function pathDef(pathId: string): PathDef {
  const path = PATHS.find((entry) => entry.id === pathId);
  if (!path) throw new Error(`未知的仙途：${pathId}`);
  return path;
}

/**
 * 某个仙途的配套内容是否已经就位。判定依据与 loadWorld 一致：
 * 先有地图文件，再按地图自身的 id 找事件、任务、人物（世家变体等样式可复用同一张图的数据）。
 * M2 逐条补齐仙途期间，用它区分「尚未实现」与「实现有误」，避免校验器把缺图当成错误。
 */
export function hasWorldContent(pathId: string): boolean {
  const path = PATHS.find((entry) => entry.id === pathId);
  if (!path) return false;

  const mapFile = mapFiles[`./maps/${path.map}.json`];
  if (mapFile === undefined) return false;

  let mapId: string;
  try {
    mapId = MapFileSchema.parse(mapFile).id;
  } catch {
    return false;
  }

  return (
    './events/common.json' in eventFiles &&
    `./events/${mapId}.json` in eventFiles &&
    `./quests/${mapId}.json` in questFiles &&
    `./npcs/${mapId}.json` in npcFiles
  );
}

/** 载入某个仙途所在的世界；不传则载入默认仙途 */
export function loadWorld(pathId: string = DEFAULT_PATH_ID): World {
  const path = pathDef(pathId);
  const map = MapFileSchema.parse(pick(mapFiles, `./maps/${path.map}.json`, `地图 ${path.map}`));
  const actions = ActionsFileSchema.parse(actionsFile);
  const common = EventsFileSchema.parse(pick(eventFiles, './events/common.json', '通用事件'));
  const own = EventsFileSchema.parse(pick(eventFiles, `./events/${map.id}.json`, `地图 ${map.id} 的事件`));
  const quests = QuestsFileSchema.parse(pick(questFiles, `./quests/${map.id}.json`, `地图 ${map.id} 的任务`));
  const npcs = NpcsFileSchema.parse(pick(npcFiles, `./npcs/${map.id}.json`, `地图 ${map.id} 的人物`));
  const items = ItemsFileSchema.parse(itemsFile);
  const affixes = AffixesFileSchema.parse(affixesFile);
  const recipes = RecipesFileSchema.parse(recipesFile);
  const crops = CropsFileSchema.parse(cropsFile);
  const marks = MarksFileSchema.parse(marksFile);
  const techniques = TechniquesFileSchema.parse(techniquesFile);
  const daotu = DaotuFileSchema.parse(daotuFile);
  /** 对话卡按地图可选：没有该文件的界域就没有对话 */
  const dialogueFile = dialogueFiles[`./dialogues/${map.id}.json`];
  const dialogues = dialogueFile ? DialoguesFileSchema.parse(dialogueFile) : { dialogues: [] };
  const reincarnationFile = reincarnationFiles['./reincarnation.json'];
  const reincarnation = reincarnationFile
    ? ReincarnationFileSchema.parse(reincarnationFile)
    : { legacy: [], goals: [], notes: [] };
  const loopFile = loopFiles[`./loops/${map.id}.json`];
  const loops = loopFile
    ? LocalLoopFileSchema.parse(loopFile)
    : { factions: [], commissions: [], incidents: [] };
  const helpFile = helpFiles['./help.json'];
  const help = helpFile ? HelpFileSchema.parse(helpFile) : { categories: [], entries: [], tips: [] };

  return {
    pathId: path.id,
    pathName: path.name,
    realmId: map.id,
    realmName: map.name,
    styleId: map.style ?? map.id,
    startNode: map.startNode,
    initial: {
      xianli: xianliMax(0) * path.xianli,
      fali: faliMax(0) * path.fali,
      lingshi: path.lingshi,
    },
    map: buildMap(map.nodes),
    regions: map.regions ?? [],
    submaps: (map.submaps ?? []).map((submap) => ({
      id: submap.id,
      name: submap.name,
      startNode: submap.startNode,
      nodes: submap.nodes,
      graph: buildMap(submap.nodes),
    })),
    actions: indexById(actions.actions, '行动'),
    events: [...common.events, ...own.events],
    hooks: [...(common.hooks ?? []), ...(own.hooks ?? [])],
    legacyUpgrades: reincarnation.legacy,
    goals: reincarnation.goals,
    cycleNotes: reincarnation.notes,
    loops,
    help,
    ...(map.tide ? { tide: { periodDays: map.tide.periodDays } } : {}),
    clues: ALL_CLUES.filter((clue) => clue.pathId === path.id),
    expeditions: ALL_EXPEDITIONS.filter((expedition) => expedition.pathId === path.id),
    quests: quests.quests,
    npcs: npcs.npcs,
    arts: ArtsFileSchema.parse(artsFile).arts,
    items: indexById(items.items, '物品'),
    affixes: affixes.affixes,
    marks: marks.marks,
    techniques: techniques.techniques,
    daotu: daotu.daotu,
    dialogues: dialogues.dialogues,
    recipes: recipes.recipes,
    crops: crops.crops,
    eventChancePerDay: EVENT_CHANCE_PER_DAY,
    backgroundEventChancePerDay: BACKGROUND_EVENT_CHANCE_PER_DAY,
    backgroundEventGapDays: BACKGROUND_EVENT_GAP_DAYS,
    eventMinGapDays: EVENT_MIN_GAP_DAYS,
  };
}
