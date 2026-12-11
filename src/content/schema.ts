import { z } from 'zod';

export const NodeDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  tags: z.array(z.string()),
  links: z.array(z.string()),
  danger: z.number().int().min(0),
  actions: z.array(z.string()),
  eventPools: z.array(z.string()),
});

export const MapFileSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  startNode: z.string().min(1),
  nodes: z.array(NodeDefSchema).min(1),
});

export type MapFile = z.infer<typeof MapFileSchema>;
