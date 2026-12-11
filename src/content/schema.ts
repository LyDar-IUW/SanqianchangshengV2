import { z } from 'zod';
import { ArtDefSchema, CropDefSchema, RecipeDefSchema } from '../core/art';
import { EventDefSchema } from '../core/event';
import { AffixDefSchema, ItemDefSchema, MarkDefSchema } from '../core/item';
import { LANDFORM_KINDS } from '../core/map';
import { NpcDefSchema } from '../core/npc';
import { QuestDefSchema } from '../core/quest';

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
});

export const MapFileSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  startNode: z.string().min(1),
  nodes: z.array(NodeDefSchema).min(1),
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

export type MapFile = z.infer<typeof MapFileSchema>;
