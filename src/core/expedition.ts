import { z } from 'zod';
import { stateContext, initialConflict, isEventAvailable, presentEvent, selectEvent } from './event';
import { evaluate } from './expr';
import { grantItems } from './item';
import { Rng } from './rng';
import type { GameState } from './state';
import type { PendingEvent } from './sim';
import type { World } from './world';

/** 远航秘境环境词缀枚举（C-022，存档 v24）：内容只写文案与权重，规则由 core 按 id 实现 */
export const EXPEDITION_AFFIX_IDS = ['lowQi', 'yinSha', 'beastTide', 'richTide'] as const;

export const ExpeditionAffixIdSchema = z.enum(EXPEDITION_AFFIX_IDS);
export type ExpeditionAffixId = z.infer<typeof ExpeditionAffixIdSchema>;

/**
 * 词缀核心规则数值表（内容 JSON 只写 name/text/weight，不改这里）：
 * - lowQi 灵气逆流：collectModifiers 修炼 -25% / 突破 +8%（闭关受阻而参悟通明）；
 * - yinSha 阴煞侵神：collectModifiers 恢复 -20%，每完成 1 个岔路心魔 +2；
 * - beastTide 兽潮：collectModifiers 修炼 -10%，完成岔路额外 +1 件掉落但受仙力冲击（上限 4%，至少 1 点）；
 * - richTide 灵潮：collectModifiers 百艺产出 +25%，完成岔路基础掉落由 1 件变为 2 件。
 */
export const EXPEDITION_AFFIX_RULES: Record<
  ExpeditionAffixId,
  { baseDrops: number; bonusDrops: number; xinmoOnNode: number; xianliLossRatioOnNode: number }
> = {
  lowQi: { baseDrops: 1, bonusDrops: 0, xinmoOnNode: 0, xianliLossRatioOnNode: 0 },
  yinSha: { baseDrops: 1, bonusDrops: 0, xinmoOnNode: 2, xianliLossRatioOnNode: 0 },
  beastTide: { baseDrops: 1, bonusDrops: 1, xinmoOnNode: 0, xianliLossRatioOnNode: 0.04 },
  richTide: { baseDrops: 2, bonusDrops: 0, xinmoOnNode: 0, xianliLossRatioOnNode: 0 },
};

/** 秘境岔路正常完成奖励倍数（深入高层时掉落质量通过 rollQuality 境界与层加成提升） */
export const EXPEDITION_FAIL_XIANLI_RATIO = 0.15;
export const EXPEDITION_FAIL_RETURN_XIANLI_RATIO = 0.2;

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
  /** 正在探索（已弹出事件卡）的岔路 key；无则 null（可选以兼容 Wave 0 初版结构） */
  activeNode: z.string().nullable().optional(),
  stash: z.array(
    z.object({
      defId: z.string().min(1),
      count: z.number().int().min(1),
    }),
  ),
});

export type ExpeditionRun = z.infer<typeof ExpeditionRunSchema>;

export interface ExpeditionActionResult {
  ok: boolean;
  state: GameState;
  pending?: PendingEvent | null;
  notices?: string[];
  reason?: string;
}

export interface ExpeditionNodeView {
  index: number;
  key: string;
  pool: string;
  done: boolean;
  enabled: boolean;
  reason?: string;
}

export interface ExpeditionView {
  active: boolean;
  name: string;
  desc: string;
  layer: number;
  maxLayers: number;
  affixId: ExpeditionAffixId | null;
  affixName: string | null;
  affixText: string | null;
  nodes: ExpeditionNodeView[];
  stash: { defId: string; name: string; count: number }[];
  canEnter: boolean;
  enterReason?: string;
  canExtract: boolean;
  canDescend: boolean;
  bossAvailable: boolean;
}

function findDef(world: World, id: string): ExpeditionDef | undefined {
  return (world.expeditions ?? []).find((candidate) => candidate.id === id);
}

function pickAffix(def: ExpeditionDef, rng: Rng): ExpeditionAffixId {
  const weights = def.affixes.map((affix) => affix.weight ?? 1);
  const index = rng.weighted('expedition', weights);
  return def.affixes[index]?.id ?? 'lowQi';
}

function buildLayerNodes(def: ExpeditionDef, layer: number, rng: Rng) {
  const layerDef = def.layers.find((item) => item.layer === layer) ?? def.layers[0]!;
  const count = Math.min(4, Math.max(3, layerDef.nodeCount));
  const nodes: ExpeditionRun['nodes'] = [];
  for (let i = 0; i < count; i += 1) {
    const poolIndex = rng.int('expedition', 0, layerDef.pools.length - 1);
    nodes.push({
      key: `n${i}`,
      pool: layerDef.pools[poolIndex] ?? layerDef.pools[0]!,
      done: false,
    });
  }
  return nodes;
}

function entryBlockReason(state: GameState, world: World, def: ExpeditionDef): string | undefined {
  if (state.expedition) return '已在远航秘境中';
  if (state.pendingEvent) return '请先处理当前事件';
  if (state.submapId) return '请先在主图入口节点开启';
  if (state.location !== def.entryNode) return '需身处秘境入口地点';
  if (def.cond && !evaluate(def.cond, stateContext(state, world.tide?.periodDays))) return '开启条件未满足';
  if (state.attrs.qili < def.entryCost.qili) return '气力不足';
  return undefined;
}

/** 可进入远航秘境的原因查询（供节点菜单 / 面板禁用提示） */
export function expeditionEntryStatus(state: GameState, world: World, expeditionId: string): { canEnter: boolean; reason?: string } {
  const def = findDef(world, expeditionId);
  if (!def) return { canEnter: false, reason: '未知秘境' };
  const reason = entryBlockReason(state, world, def);
  return reason ? { canEnter: false, reason } : { canEnter: true };
}

function makePending(def: Parameters<typeof presentEvent>[1], state: GameState, world: World, pool: string): PendingEvent {
  const placeName = world.map.nodes[state.location]?.name ?? state.location;
  const conflict = initialConflict(def);
  return {
    def,
    view: presentEvent(state, def, placeName, null, conflict, world),
    remainingDays: 0,
    pools: [pool],
    cultivation: 0,
    eventChance: 0,
    minGap: 0,
    npcName: null,
    conflict,
  };
}

/** 进入远航秘境：校验入口节点/cond/气力/无待决卡，扣气力并直接推进 entryCost.days 日（不触发随机事件），抽第 1 层词缀与岔路 */
export function enterExpedition(state: GameState, world: World, expeditionId: string): ExpeditionActionResult {
  const def = findDef(world, expeditionId);
  if (!def) return { ok: false, state, reason: 'unknown-expedition' };
  const block = entryBlockReason(state, world, def);
  if (block) return { ok: false, state, reason: block };

  const rng = new Rng(state.rng);
  const affixId = pickAffix(def, rng);
  const base: GameState = {
    ...state,
    day: state.day + def.entryCost.days,
    attrs: { ...state.attrs, qili: Math.max(0, state.attrs.qili - def.entryCost.qili) },
  };
  const run: ExpeditionRun = {
    id: def.id,
    entryNode: def.entryNode,
    layer: 1,
    maxLayers: def.maxLayers,
    affixId,
    nodes: buildLayerNodes(def, 1, rng),
    activeNode: null,
    stash: [],
  };
  const affix = def.affixes.find((item) => item.id === affixId);
  return {
    ok: true,
    state: { ...base, expedition: run, rng: rng.snapshot() },
    pending: null,
    notices: [`驶入${def.name}第 1 层，环境词缀：${affix?.name ?? affixId}`],
  };
}

/**
 * 探索当前层某个岔路（nodeIndex 对应 expedition.nodes 下标，与 UI 回调 index 对齐）：
 * 只从该岔路分配到的层内专属 pool 抽事件（不挂 explore/travel），通过 state.pendingEvent 事件卡呈现；
 * 岔路完成标记与 stash 入袋由 core 在 resolvePending 事件结算收尾时自动完成。
 */
export function exploreExpeditionNode(
  state: GameState,
  world: World,
  nodeIndex: number,
): ExpeditionActionResult {
  const run = state.expedition;
  if (!run) return { ok: false, state, reason: 'not-in-expedition' };
  const def = findDef(world, run.id);
  if (!def) return { ok: false, state, reason: 'unknown-expedition' };
  if (state.pendingEvent || run.activeNode) return { ok: false, state, reason: 'pending-event' };
  const node = Number.isInteger(nodeIndex) ? run.nodes[nodeIndex] : undefined;
  if (!node) return { ok: false, state, reason: 'unknown-node' };
  if (node.done) return { ok: false, state, reason: 'already-done' };

  const rng = new Rng(state.rng);
  const drawn = selectEvent(state, world.events, [node.pool], rng, world.tide?.periodDays);
  const nextRun: ExpeditionRun = { ...run, activeNode: node.key };

  if (!drawn) {
    /** 池内事件均已 once/冷却耗尽：直接探明该岔路并发放收获，防卡关 */
    const settled = addStashReward({ ...state, expedition: nextRun }, world, node.key, rng, 'fallback');
    return {
      ok: true,
      state: { ...settled.state, rng: rng.snapshot() },
      pending: null,
      notices: [...settled.notices, '此处机关已歇，寻得遗落之物'],
    };
  }

  const nextState: GameState = { ...state, expedition: nextRun, rng: rng.snapshot() };
  const pending = makePending(drawn, nextState, world, node.pool);
  return { ok: true, state: nextState, pending, notices: [] };
}

function addStashItem(stash: ExpeditionRun['stash'], defId: string, count: number): ExpeditionRun['stash'] {
  if (count <= 0) return stash;
  const existing = stash.find((item) => item.defId === defId);
  if (existing) {
    return stash.map((item) => (item.defId === defId ? { defId, count: item.count + count } : item));
  }
  return [...stash, { defId, count }];
}

type RewardMode = 'standard' | 'fallback' | 'none';

function addStashReward(
  state: GameState,
  world: World,
  nodeKey: string,
  rng: Rng,
  mode: RewardMode,
): { state: GameState; notices: string[] } {
  const run = state.expedition;
  if (!run) return { state, notices: [] };
  const def = findDef(world, run.id);
  const layerDef = def?.layers.find((layer) => layer.layer === run.layer);
  const rule = EXPEDITION_AFFIX_RULES[run.affixId];
  const notices: string[] = [];

  let stash = run.stash;
  if (mode !== 'none' && layerDef && layerDef.rewardPool.length > 0) {
    const drops = mode === 'fallback' ? 1 : rule.baseDrops + rule.bonusDrops;
    for (let i = 0; i < drops; i += 1) {
      const index = rng.int('expedition', 0, layerDef.rewardPool.length - 1);
      const defId = layerDef.rewardPool[index]!;
      if (!world.items[defId]) continue;
      stash = addStashItem(stash, defId, 1);
      notices.push(`收获袋 +1：${world.items[defId]?.name ?? defId}`);
    }
  } else if (mode === 'none') {
    notices.push('探查未果，岔路已记，未获额外收获');
  }

  const xianliLoss = Math.round(state.attrs.xianliMax * rule.xianliLossRatioOnNode);
  const attrs = { ...state.attrs };
  if (mode === 'standard' && rule.xinmoOnNode > 0) {
    attrs.xinmo = Math.min(100, attrs.xinmo + rule.xinmoOnNode);
    notices.push(`阴煞侵神：心魔 +${rule.xinmoOnNode}`);
  }
  if (mode === 'standard' && xianliLoss > 0) {
    attrs.xianli = Math.max(1, attrs.xianli - xianliLoss);
    notices.push(`词缀风险：损失仙力 ${xianliLoss}`);
  }

  const nodes = run.nodes.map((node) => (node.key === nodeKey ? { ...node, done: true } : node));
  return {
    state: {
      ...state,
      attrs,
      expedition: { ...run, nodes, activeNode: null, stash },
    },
    notices,
  };
}

/** 守关 Boss（可选）：在最后一层、未在战斗且已开启 bossEventId 时弹出多回合冲突卡 */
export function challengeExpeditionBoss(state: GameState, world: World): ExpeditionActionResult {
  const run = state.expedition;
  if (!run) return { ok: false, state, reason: 'not-in-expedition' };
  const def = findDef(world, run.id);
  if (!def?.bossEventId) return { ok: false, state, reason: 'no-boss' };
  if (run.layer !== run.maxLayers) return { ok: false, state, reason: 'not-last-layer' };
  if (state.pendingEvent || run.activeNode) return { ok: false, state, reason: 'pending-event' };
  const boss = world.events.find((event) => event.id === def.bossEventId && event.kind === 'conflict');
  if (!boss) return { ok: false, state, reason: 'unknown-boss' };

  const nextState: GameState = { ...state, expedition: { ...run, activeNode: '__boss__' } };
  return {
    ok: true,
    state: nextState,
    pending: makePending(boss, nextState, world, 'cm_exp_boss'),
    notices: [],
  };
}

/** 收帆撤离：stash 物品经 grantItems 正式生成品质与词条并登记图鉴后入背包，回到入口节点 */
export function extractExpedition(state: GameState, world: World): ExpeditionActionResult {
  const run = state.expedition;
  if (!run) return { ok: false, state, reason: 'not-in-expedition' };
  if (state.pendingEvent || run.activeNode) return { ok: false, state, reason: 'pending-event' };

  const rng = new Rng(state.rng);
  let next = state;
  let countTotal = 0;
  for (const item of run.stash) {
    next = grantItems(next, world, item.defId, item.count, rng);
    countTotal += item.count;
  }
  next = {
    ...next,
    location: run.entryNode,
    expedition: null,
    rng: rng.snapshot(),
  };
  return {
    ok: true,
    state: next,
    pending: null,
    notices: [`收帆撤离，${countTotal} 件收获已收入行囊`],
  };
}

/** 深入下一层：最后一层拒绝；保留 stash、层数 +1、重抽词缀、重新生成岔路、推进 1 日 */
export function descendExpedition(state: GameState, world: World): ExpeditionActionResult {
  const run = state.expedition;
  if (!run) return { ok: false, state, reason: 'not-in-expedition' };
  const def = findDef(world, run.id);
  if (!def) return { ok: false, state, reason: 'unknown-expedition' };
  if (state.pendingEvent || run.activeNode) return { ok: false, state, reason: 'pending-event' };
  if (run.layer >= run.maxLayers || run.layer >= def.maxLayers) {
    return { ok: false, state, reason: 'last-layer' };
  }

  const nextLayer = run.layer + 1;
  const rng = new Rng(state.rng);
  const affixId = pickAffix(def, rng);
  const nextRun: ExpeditionRun = {
    id: run.id,
    entryNode: run.entryNode,
    layer: nextLayer,
    maxLayers: run.maxLayers,
    affixId,
    nodes: buildLayerNodes(def, nextLayer, rng),
    activeNode: null,
    stash: run.stash,
  };
  const affix = def.affixes.find((item) => item.id === affixId);
  return {
    ok: true,
    state: {
      ...state,
      day: state.day + 1,
      expedition: nextRun,
      rng: rng.snapshot(),
    },
    pending: null,
    notices: [`深入第 ${nextLayer} 层，环境词缀变为：${affix?.name ?? affixId}`],
  };
}

/**
 * 由 sim.resolvePending 在秘境事件卡结算收尾时调用（纯内部挂钩，UI 不直接调用）：
 * - 冲突失败（仙力耗尽被打败 / 超时）或仙力低于上限 15%：判定秘境失败，护命撤回入口节点并清空 expedition，
 *   未落袋 stash 中每项保留 floor(count/2) 抢回入背包、其余遗失，仙力保底抬至上限 20%（不无预警终结）；
 * - 普通检定失败：岔路标记完成但无额外 stash 奖励；
 * - 成功：岔路标记完成并抽入词缀对应份数的 stash 奖励，应用词缀心魔/仙力效果；
 * - 守关 Boss（activeNode === '__boss__'）：只结算 Boss 胜负（Boss 奖励走事件自身 victory 效果），失败按上述护命撤回，胜利清空 activeNode 留在原地可撤离。
 */
export function settleExpeditionEvent(
  state: GameState,
  world: World,
  info: { conflictOutcome?: string | null; checkSuccess?: boolean | null },
): { state: GameState; notices: string[]; failed: boolean } {
  const run = state.expedition;
  const activeNode = run?.activeNode;
  if (!run || !activeNode) return { state, notices: [], failed: false };

  const lowXianli = state.attrs.xianli / state.attrs.xianliMax < EXPEDITION_FAIL_XIANLI_RATIO;
  const downed = info.conflictOutcome === 'down' || info.conflictOutcome === 'timeout';

  if (activeNode === '__boss__') {
    const rng = new Rng(state.rng);
    if (downed || lowXianli) {
      const retreated = failRetreat(state, world, run, rng);
      return {
        state: { ...retreated.state, rng: rng.snapshot() },
        notices: [`守关失利，护命撤回入口并抢回 ${retreated.saved} 件收获`],
        failed: true,
      };
    }
    const won = info.conflictOutcome === 'win';
    return {
      state: { ...state, expedition: { ...run, activeNode: null } },
      notices: [won ? '守关已破，可收帆撤离' : '尚未击退守关，可休整再战或收帆撤离'],
      failed: false,
    };
  }

  if (downed || lowXianli) {
    const rng = new Rng(state.rng);
    const retreated = failRetreat(state, world, run, rng);
    return {
      state: { ...retreated.state, rng: rng.snapshot() },
      notices: [`秘境遇险，护命撤回入口并抢回 ${retreated.saved} 件收获`],
      failed: true,
    };
  }

  const rng = new Rng(state.rng);
  const success = info.checkSuccess !== false;
  const settled = addStashReward(state, world, activeNode, rng, success ? 'standard' : 'none');
  return {
    state: { ...settled.state, rng: rng.snapshot() },
    notices: settled.notices,
    failed: false,
  };
}

function failRetreat(state: GameState, world: World, run: ExpeditionRun, rng: Rng): { state: GameState; saved: number } {
  let saved = 0;
  let next = state;
  for (const item of run.stash) {
    const keep = Math.floor(item.count / 2);
    if (keep > 0) {
      next = grantItems(next, world, item.defId, keep, rng);
      saved += keep;
    }
  }
  const minXianli = state.attrs.xianliMax * EXPEDITION_FAIL_RETURN_XIANLI_RATIO;
  const xianli = Math.max(state.attrs.xianli, minXianli);
  next = {
    ...next,
    attrs: { ...next.attrs, xianli },
    location: run.entryNode,
    pendingEvent: null,
    expedition: null,
  };
  return { state: next, saved };
}

/** 面板视图模型（纯函数；文案标签取内容定义与中性编号，UI 只做渲染） */
export function expeditionView(state: GameState, world: World, expeditionId?: string): ExpeditionView | null {
  const run = state.expedition;
  if (run) {
    const def = findDef(world, run.id);
    if (!def) return null;
    const affix = def.affixes.find((item) => item.id === run.affixId);
    const busy = Boolean(state.pendingEvent || run.activeNode);
    const bossDef = def.bossEventId ? world.events.find((event) => event.id === def.bossEventId) : undefined;
    return {
      active: true,
      name: def.name,
      desc: def.desc,
      layer: run.layer,
      maxLayers: run.maxLayers,
      affixId: run.affixId,
      affixName: affix?.name ?? run.affixId,
      affixText: affix?.text ?? '',
      nodes: run.nodes.map((node, index) => {
        const enabled = !node.done && !busy;
        const reason = node.done ? '已探明' : busy ? '请先结算当前事件' : undefined;
        return {
          index,
          key: node.key,
          pool: node.pool,
          done: node.done,
          enabled,
          ...(reason ? { reason } : {}),
        };
      }),
      stash: run.stash.map((item) => ({
        defId: item.defId,
        name: world.items[item.defId]?.name ?? item.defId,
        count: item.count,
      })),
      canEnter: false,
      canExtract: !busy,
      canDescend: !busy && run.layer < run.maxLayers,
      bossAvailable:
        !busy &&
        run.layer === run.maxLayers &&
        Boolean(bossDef && isEventAvailable(state, bossDef, world.tide?.periodDays)),
    };
  }

  if (!expeditionId) return null;
  const def = findDef(world, expeditionId);
  if (!def) return null;
  const status = expeditionEntryStatus(state, world, expeditionId);
  return {
    active: false,
    name: def.name,
    desc: def.desc,
    layer: 1,
    maxLayers: def.maxLayers,
    affixId: null,
    affixName: null,
    affixText: '',
    nodes: [],
    stash: [],
    canEnter: status.canEnter,
    ...(status.reason ? { enterReason: status.reason } : {}),
    canExtract: false,
    canDescend: false,
    bossAvailable: false,
  };
}
