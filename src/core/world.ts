import type { ActionDef } from './action';
import type { ArtDef, CropDef, RecipeDef } from './art';
import type { EventDef } from './event';
import type { AffixDef, ItemDef, MarkDef } from './item';
import type { MapGraph, RegionDef, SubmapDef } from './map';
import type { NpcDef } from './npc';
import type { QuestDef } from './quest';
import type { TechniqueDef } from './technique';
import type { DaotuDef } from './daotu';
import type { DialogueDef } from './dialogue';
import type { HelpFile } from './help';
import type { HookDef } from './hook';
import type { GoalDef, LegacyUpgradeDef } from './meta';
import type { LocalLoopFile } from './local-loop';
import type { ClueDef } from './clues';
import type { ExpeditionDef } from './expedition';

export interface World {
  pathId: string;
  pathName: string;
  realmId: string;
  realmName: string;
  /** 地图样式 id；缺省时与地图 id 相同 */
  styleId: string;
  startNode: string;
  /** 开局属性：仙力与法力已按上限比例折算成绝对值 */
  initial: { xianli: number; fali: number; lingshi: number };
  map: MapGraph;
  /** 区域清单；节点通过 region 字段归属 */
  regions: RegionDef[];
  /** 秘境子图 */
  submaps: SubmapDef[];
  actions: Record<string, ActionDef>;
  events: EventDef[];
  quests: QuestDef[];
  npcs: NpcDef[];
  arts: ArtDef[];
  items: Record<string, ItemDef>;
  affixes: AffixDef[];
  marks: MarkDef[];
  techniques: TechniqueDef[];
  daotu: DaotuDef[];
  /** 对话卡：按 NPC 组织，复用事件引擎 */
  dialogues: DialogueDef[];
  /** 章末钩子：任务完成时强制弹出的无选项叙事卡 */
  hooks: HookDef[];
  /** 轮回传承升级表（C-019；无 reincarnation.json 时为空） */
  legacyUpgrades: LegacyUpgradeDef[];
  /** 成就 / 里程碑 / 图鉴目标 / 长线目标（C-019） */
  goals: GoalDef[];
  /** 轮回说明条目（C-019，展示于目标面板） */
  cycleNotes: string[];
  /** 本地沙盒循环（C-020）：地方阵营 / 委托 / 事件循环；无 loops/<mapId>.json 时为空表 */
  loops: LocalLoopFile;
  /** 帮助 / 百科与首次提示（C-021）：六图共享；无 help.json 时为空表 */
  help: HelpFile;
  /** 地图潮位配置（C-022，地图顶层可选 tide）；未配置的地图恒按 tide=0 */
  tide?: { periodDays: number };
  /** 本图传闻线索（C-022，可选 clues.json 中 pathId 匹配本图的条目；无文件时为空数组） */
  clues?: ClueDef[];
  /** 本图远航秘境（C-022，可选 expeditions.json 中 pathId 匹配本图的条目；无文件时为空数组） */
  expeditions?: ExpeditionDef[];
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
