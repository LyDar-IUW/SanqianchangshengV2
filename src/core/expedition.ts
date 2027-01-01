import { z } from 'zod';

/** 远航秘境环境词缀枚举（C-022，存档 v24）：内容只写文案与权重，规则由 core 按 id 实现 */
export const EXPEDITION_AFFIX_IDS = ['lowQi', 'yinSha', 'beastTide', 'richTide'] as const;

export const ExpeditionAffixIdSchema = z.enum(EXPEDITION_AFFIX_IDS);
export type ExpeditionAffixId = z.infer<typeof ExpeditionAffixIdSchema>;

export const ExpeditionAffixDefSchema = z.object({
  id: ExpeditionAffixIdSchema,
  name: z.string().min(1),
  text: z.string().min(1),
  /** 抽取权重：整数 ≥1，缺省按 1 处理 */
  weight: z.number().int().min(1).optional(),
});

export const ExpeditionLayerDefSchema = z.object({
  layer: z.number().int().min(1),
  /** 每层岔路节点数：3–4 个 */
  nodeCount: z.number().int().min(3).max(4),
  /** 本层岔路探索的事件池 */
  pools: z.array(z.string().min(1)).min(1),
  /** 每完成一个岔路节点额外抽 1 件物品的奖励池（物品 id 列表） */
  rewardPool: z.array(z.string().min(1)).min(1),
});

export const ExpeditionDefSchema = z
  .object({
    id: z.string().min(1),
    pathId: z.string().min(1),
    name: z.string().min(1),
    desc: z.string().min(1).max(50),
    /** 开放入口的主图节点 id */
    entryNode: z.string().min(1),
    cond: z.string().optional(),
    entryCost: z.object({
      days: z.number().int().min(0),
      qili: z.number().min(0),
    }),
    maxLayers: z.number().int().min(1).max(3),
    layers: z.array(ExpeditionLayerDefSchema).min(1).max(3),
    affixes: z.array(ExpeditionAffixDefSchema).min(1),
    /** 可选：最后一层守关多回合冲突事件 id */
    bossEventId: z.string().min(1).optional(),
  })
  .superRefine((def, ctx) => {
    if (def.maxLayers !== def.layers.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['layers'],
        message: `maxLayers（${def.maxLayers}）须等于 layers.length（${def.layers.length}）`,
      });
    }
    def.layers.forEach((layer, index) => {
      if (layer.layer !== index + 1) {
        ctx.addIssue({
          code: 'custom',
          path: ['layers', index, 'layer'],
          message: `层序号须按 1..maxLayers 顺序填写（第 ${index + 1} 项写了 ${layer.layer}）`,
        });
      }
    });
  });

export type ExpeditionDef = z.infer<typeof ExpeditionDefSchema>;
export type ExpeditionLayerDef = z.infer<typeof ExpeditionLayerDefSchema>;

/** 存档内的远航秘境进行态（C-022，存档 v24；轮回清空且丢弃 stash） */
export const ExpeditionRunNodeSchema = z.object({
  /** 岔路节点标识（本层内唯一） */
  key: z.string().min(1),
  /** 该岔路探索时抽取的事件池 */
  pool: z.string().min(1),
  /** 是否已完成探索 */
  done: z.boolean(),
});

export const ExpeditionRunSchema = z.object({
  id: z.string().min(1),
  entryNode: z.string().min(1),
  layer: z.number().int().min(1),
  maxLayers: z.number().int().min(1).max(3),
  /** 当前层生效的环境词缀 */
  affixId: ExpeditionAffixIdSchema,
  nodes: z.array(ExpeditionRunNodeSchema).min(1).max(4),
  stash: z.array(
    z.object({
      defId: z.string().min(1),
      count: z.number().int().min(1),
    }),
  ),
});

export type ExpeditionRun = z.infer<typeof ExpeditionRunSchema>;
