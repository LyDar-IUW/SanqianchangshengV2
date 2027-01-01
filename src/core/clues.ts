import { z } from 'zod';

/** 传闻线索定义（C-022，存档 v24）：内容写在可选文件 src/content/clues.json */
export const ClueDefSchema = z.object({
  id: z.string().regex(/^clue_/, '线索 id 须以 clue_ 开头'),
  pathId: z.string().min(1),
  title: z.string().min(1).max(12),
  text: z.string().min(1).max(60),
  /** 可选：线索浮现条件表达式，缺省恒真 */
  cond: z.string().optional(),
  /** 本图存在的节点 id */
  targetNode: z.string().min(1),
  /** 堪舆耗时（修仙日）：整数 1–10 */
  costDays: z.number().int().min(1).max(10),
  /** 堪舆耗气力：整数 0–10 */
  costQili: z.number().int().min(0).max(10),
  /** 探索度只升不降：known=已闻名 / deep=深度探明 */
  grantExplore: z.enum(['known', 'deep']),
  /** 可选：堪舆完成后写 state.flags[setFlag] = 1 */
  setFlag: z.string().min(1).optional(),
});

export type ClueDef = z.infer<typeof ClueDefSchema>;
