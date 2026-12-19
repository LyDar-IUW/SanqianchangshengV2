import { z } from 'zod';
import { ModifierSchema } from './item';
import type { GameState } from './state';
import type { World } from './world';

/**
 * 道途的专属机制扩展点。
 * 数值加成继续走 `modifiers`；这里只放"必须改引擎行为"的开关，
 * 避免所有差异都被压成同一条修正器。
 */
/** 修习 / 仙法槽上限：数字直接作为上限（1–20），"unlimited" 解除上限 */
const DaotuCapSchema = z.union([z.literal('unlimited'), z.number().int().min(1).max(20)]);

export const DaotuTraitsSchema = z.object({
  /** 服丹累积丹毒的倍率；缺省时按旧表（炼丹 0.5，其余 1） */
  danduFactor: z.number().min(0).max(4).optional(),
  /** 炼丹成功率加成（0.05 = +5%），叠加在百艺等级与火候之后 */
  craftSuccess: z.number().min(-0.5).max(0.5).optional(),
  /** 药性递减的缓解：每层衰减按 (0.75 + relief) 次幂计算，上限 0.2 */
  toleranceRelief: z.number().min(0).max(0.2).optional(),
  /** 炼器成功率加成；只作用于 artId === "forging" 的配方（C-017） */
  forgeSuccess: z.number().min(-0.5).max(0.5).optional(),
  /** 重铸灵石与气力折扣（0–0.5）；天数不变（C-017） */
  reforgeDiscount: z.number().min(0).max(0.5).optional(),
  /** 同时修习功法上限；缺省按 TECHNIQUE_SLOTS（4 门），"unlimited" 解除上限（C-017） */
  techniqueCap: DaotuCapSchema.optional(),
  /** 预留：仙法 / 法术槽上限（后续仙法系统启用；当前只入库校验） */
  spellCap: DaotuCapSchema.optional(),
  /** 预留：跨世保留功法 / 领悟（C-019 生效；当前只入库校验） */
  crossLifeInsight: z.boolean().optional(),
  /** 开启本命法器通道（C-017，存档 19 冻结 bonded 字段） */
  bondedArtifact: z.boolean().optional(),
});

export type DaotuTraits = z.infer<typeof DaotuTraitsSchema>;

export const DaotuDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  /** 与法宝、印记、功法共用同一套修正器通道 */
  modifiers: z.array(ModifierSchema),
  /** 专属机制开关；缺省表示没有额外机制 */
  traits: DaotuTraitsSchema.optional(),
});

export type DaotuDef = z.infer<typeof DaotuDefSchema>;

export const DEFAULT_DAOTU_ID = 'lianqi';

/** 按 id 查道途定义；找不到返回 undefined，不硬编码任何道途 id */
export function daotuById(world: World, id: string): DaotuDef | undefined {
  return world.daotu.find((candidate) => candidate.id === id);
}

export function daotuOf(state: GameState, world: World): DaotuDef | undefined {
  return daotuById(world, state.daotuId);
}

/** 当前道途的 traits；未定义或找不到时返回空对象，调用方按缺省值回落 */
export function daotuTraits(state: GameState, world: World): DaotuTraits {
  return daotuOf(state, world)?.traits ?? {};
}

/** 改修代价：损耗三成仙力上限的仙力、十点心境与当前修为 */
export const DAOTU_SWITCH_COST = { xianliRatio: 0.3, xinjing: 10 } as const;

export type DaotuSwitchFailure =
  | 'unknown-daotu'
  | 'same-daotu'
  | 'not-initial-realm'
  | 'already-switched';

/**
 * 改修条件：大境初期（realm 能被 4 整除）且本大境还没改过。
 * 与"身份与百艺无关"一致——道途是修炼方向，不是权限。
 */
export function canSwitchDaotu(
  state: GameState,
  world: World,
  targetId: string,
): DaotuSwitchFailure | null {
  if (!daotuById(world, targetId)) return 'unknown-daotu';
  if (targetId === state.daotuId) return 'same-daotu';
  if (state.realm % 4 !== 0) return 'not-initial-realm';
  if (state.daotuSwitchRealm === state.realm) return 'already-switched';
  return null;
}

export type DaotuSwitchResult =
  | { ok: true; state: GameState }
  | { ok: false; reason: DaotuSwitchFailure };

/** 改修：切换道途并支付代价，记录本大境已用掉一次机会 */
export function switchDaotu(state: GameState, world: World, targetId: string): DaotuSwitchResult {
  const reason = canSwitchDaotu(state, world, targetId);
  if (reason) return { ok: false, reason };

  const xianli = Math.max(1, state.attrs.xianli - state.attrs.xianliMax * DAOTU_SWITCH_COST.xianliRatio);

  return {
    ok: true,
    state: {
      ...state,
      daotuId: targetId,
      daotuSwitchRealm: state.realm,
      xiuwei: 0,
      attrs: {
        ...state.attrs,
        xianli: Math.min(state.attrs.xianli, xianli),
        xinjing: Math.max(0, state.attrs.xinjing - DAOTU_SWITCH_COST.xinjing),
      },
    },
  };
}
