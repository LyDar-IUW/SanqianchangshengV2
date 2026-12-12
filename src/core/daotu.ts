import { z } from 'zod';
import { ModifierSchema } from './item';

export const DaotuDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  /** 与法宝、印记、功法共用同一套修正器通道 */
  modifiers: z.array(ModifierSchema),
});

export type DaotuDef = z.infer<typeof DaotuDefSchema>;

export const DEFAULT_DAOTU_ID = 'lianqi';
