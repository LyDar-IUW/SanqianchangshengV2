import { z } from 'zod';
import { ArtDefSchema, CropDefSchema, RecipeDefSchema } from '../core/art';
import { EventDefSchema } from '../core/event';
import { QUALITY_IDS, AffixDefSchema, ItemDefSchema, MarkDefSchema } from '../core/item';
import { LANDFORM_KINDS } from '../core/map';
import { NpcDefSchema } from '../core/npc';
import { QuestDefSchema } from '../core/quest';
import { TechniqueDefSchema } from '../core/technique';
import { DaotuDefSchema } from '../core/daotu';
import { DialogueDefSchema } from '../core/dialogue';
import { HookDefSchema } from '../core/hook';
import { ClueDefSchema } from '../core/clues';
import { ExpeditionDefSchema } from '../core/expedition';

export const ShopEntrySchema = z.object({
  itemId: z.string().min(1),
  price: z.number().int().min(1),
  quality: z.enum(QUALITY_IDS).optional(),
});

export const RegionDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  summary: z.string().min(1),
  unlock: z.string().optional(),
});

export const NodeDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  tags: z.array(z.string()),
  links: z.array(z.string()),
  danger: z.number().int().min(0),
  actions: z.array(z.string()),
  eventPools: z.array(z.string()),
  facilities: z.array(z.string()),
  landform: z.enum(LANDFORM_KINDS).optional(),
  shop: z.array(ShopEntrySchema).optional(),
  region: z.string().optional(),
  /** 节点级显隐：表达式为假时不渲染、不可点选（区域开放也不显示） */
  unlock: z.string().optional(),
  submap: z.string().optional(),
  /** 子图入口条件：表达式为假时不能进入该节点的子图 */
  submapCond: z.string().optional(),
});

/** 子图（秘境）：节点集与界域同构，事件/任务沿用所属界域 */
export const SubmapSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  startNode: z.string().min(1),
  nodes: z.array(NodeDefSchema).min(1),
});

export const MapFileSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  /** 地图样式；缺省时与地图 id 相同 */
  style: z.string().min(1).optional(),
  startNode: z.string().min(1),
  regions: z.array(RegionDefSchema).optional(),
  submaps: z.array(SubmapSchema).optional(),
  /** 潮位周期（修仙日，整数 ≥4；C-022）：day % periodDays < floor(periodDays/2) 为涨潮 */
  tide: z.object({ periodDays: z.number().int().min(4) }).optional(),
  nodes: z.array(NodeDefSchema).min(1),
});

/**
 * 仙途：决定开局身份、所在地图与初始资源。
 * 仙力与法力是开局占上限的比例：设定文档的初始值以宗门外门弟子（10）为基准折算，
 * 10 → 1，5 → 0.5，20 → 1（不超过上限）。
 */
export const PathDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  map: z.string().min(1),
  summary: z.string().min(1),
  xianli: z.number().min(0).max(1),
  fali: z.number().min(0).max(1),
  lingshi: z.number().int().min(0),
});

export const PathsFileSchema = z.object({
  paths: z.array(PathDefSchema).min(1),
});

export const ActionDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  days: z.number().int().min(0),
  qili: z.number().min(0),
  cultivation: z.number().min(0),
  eventPools: z.array(z.string()),
});

export const ActionsFileSchema = z.object({
  actions: z.array(ActionDefSchema).min(1),
});

export const EventsFileSchema = z.object({
  events: z.array(EventDefSchema).min(1),
  /** 章末钩子：可选，按地图追加 */
  hooks: z.array(HookDefSchema).optional(),
});

export const ConflictsFileSchema = z.object({
  conflicts: z.array(EventDefSchema).min(1),
});

export const RealmsFileSchema = z.object({
  bigRealms: z.array(z.string()).length(10),
  smallRealms: z.array(z.string()).length(4),
});

export const QuestsFileSchema = z.object({
  quests: z.array(QuestDefSchema).min(1),
});

export const NpcsFileSchema = z.object({
  npcs: z.array(NpcDefSchema).min(1),
});

export const ArtsFileSchema = z.object({
  arts: z.array(ArtDefSchema).min(1),
});

export const ItemsFileSchema = z.object({
  items: z.array(ItemDefSchema).min(1),
});

export const AffixesFileSchema = z.object({
  affixes: z.array(AffixDefSchema).min(1),
});

export const RecipesFileSchema = z.object({
  recipes: z.array(RecipeDefSchema).min(1),
});

export const CropsFileSchema = z.object({
  crops: z.array(CropDefSchema).min(1),
});

export const MarksFileSchema = z.object({
  marks: z.array(MarkDefSchema).min(1),
});

export const TechniquesFileSchema = z.object({
  techniques: z.array(TechniqueDefSchema).min(1),
});

export const DaotuFileSchema = z.object({
  daotu: z.array(DaotuDefSchema).min(1),
});

export const DialoguesFileSchema = z.object({
  dialogues: z.array(DialogueDefSchema).min(1),
});

export const CluesFileSchema = z.object({
  clues: z.array(ClueDefSchema),
});

export const ExpeditionsFileSchema = z.object({
  expeditions: z.array(ExpeditionDefSchema),
});

export type MapFile = z.infer<typeof MapFileSchema>;
export type PathDef = z.infer<typeof PathDefSchema>;
