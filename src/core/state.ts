import { z } from 'zod';
import {
  INITIAL_LINGSHI,
  INITIAL_QILI,
  INITIAL_XINJING,
  QILI_MAX,
  REALM_COUNT,
  faliMax,
  xianliMax,
} from './balance';
import { SPEED_TIERS, type SpeedTier } from './clock';
import { ItemInstanceSchema, QUALITY_IDS } from './item';
import { ExpeditionRunSchema } from './expedition';
import type { NodeProgress } from './map';
import { SCHEMA_VERSION } from './version';

export const ExploreStateSchema = z.enum(['unknown', 'known', 'explored', 'deep']);

export const NodeProgressSchema = z.object({
  explore: ExploreStateSchema,
  visits: z.number().int().min(0),
});

export const AttributesSchema = z.object({
  xianli: z.number().min(0),
  xianliMax: z.number().positive(),
  fali: z.number().min(0),
  faliMax: z.number().positive(),
  qili: z.number().min(0),
  qiliMax: z.number().positive(),
  lingshi: z.number().min(0),
  xinjing: z.number().min(0).max(100),
  xinmo: z.number().min(0).max(100),
});

export const Sfc32StateSchema = z.object({
  a: z.number().int(),
  b: z.number().int(),
  c: z.number().int(),
  d: z.number().int(),
});

export const RngStateSchema = z.object({
  seed: z.number().int().min(0),
  streams: z.record(z.string(), Sfc32StateSchema),
});

export const PendingEventRecordSchema = z.object({
  eventId: z.string().min(1),
  remainingDays: z.number().int().min(0),
  pools: z.array(z.string()),
  cultivation: z.number().min(0),
  eventChance: z.number().min(0).max(1),
  minGap: z.number().min(0),
  npcName: z.string().nullable(),
  /** 多回合冲突的回合 / 敌方气血 / 意图下标 / 已用 once 选项（C-012，存档 v16）；冷却记录（C-018，存档 v20） */
  conflict: z
    .object({
      round: z.number().int().min(1),
      enemyHp: z.number().int().min(0),
      intentIndex: z.number().int().min(0),
      used: z.array(z.number().int().min(0)),
      /** 冷却键 → 可再次使用的回合号（C-018；旧档迁移补 {}） */
      cooldowns: z.record(z.string(), z.number().int().min(1)).optional(),
    })
    .nullable()
    .optional(),
});

export const QuestProgressSchema = z.object({
  status: z.enum(['active', 'done']),
  progress: z.record(z.string(), z.number()),
});

/** 地方委托记录（C-020，存档 v22）：active 进行中 / cooldown 已完成待刷新 / done 一次性完成 */
export const CommissionRecordSchema = z.object({
  status: z.enum(['active', 'cooldown', 'done']),
  progress: z.record(z.string(), z.number()),
  acceptedDay: z.number().int().min(0),
  /** cooldown 时可再接的日期 */
  readyDay: z.number().int().min(0).optional(),
  completedCount: z.number().int().min(0),
});

export type CommissionRecord = z.infer<typeof CommissionRecordSchema>;

export const NpcRecordSchema = z.object({
  relation: z.number().int(),
  lastSeenDay: z.number().int().min(0),
  alive: z.boolean(),
  deathDay: z.number().int().min(0).nullable(),
});

export const ArtProgressSchema = z.object({
  level: z.number().int().min(1),
  exp: z.number().min(0),
});

export const PlotSchema = z.object({
  cropId: z.string().nullable(),
  readyDay: z.number().int().min(0),
});

export const PastLifeSchema = z.object({
  life: z.number().int().min(1),
  realm: z.number().int().min(0),
  days: z.number().min(0),
  cause: z.string(),
  events: z.number().int().min(0),
  npcs: z.number().int().min(0),
});

export const CodexSchema = z.object({
  items: z.record(
    z.string(),
    z.object({ qualities: z.array(z.enum(QUALITY_IDS)), affixes: z.array(z.string()) }),
  ),
  nodes: z.array(z.string()),
  events: z.array(z.string()),
});

export type PendingEventRecord = z.infer<typeof PendingEventRecordSchema>;

/** 已布置的阵法：按地点记录，同一地点只保留一座，到期后失效 */
export const FormationRecordSchema = z.object({
  defId: z.string().min(1),
  expiresDay: z.number().int().min(0),
});

export type FormationRecord = z.infer<typeof FormationRecordSchema>;

/** 已派驻的傀儡记录：按节点记录，同一节点最多一只（C-016，存档 18） */
export const PuppetRecordSchema = z.object({
  item: ItemInstanceSchema,
  sinceDay: z.number().int().min(0),
  workedDays: z.number().int().min(0),
  cycleProgress: z.number().int().min(0),
  buffer: z.record(z.string(), z.number().int().min(0)),
});

export type PuppetRecord = z.infer<typeof PuppetRecordSchema>;

/** 本命法器（C-017，存档 19）：绑定的仙器实例 uid 与蕴养值 */
export const BondedArtifactSchema = z.object({
  uid: z.string().min(1),
  nurture: z.number().int().min(0),
});

export type BondedArtifact = z.infer<typeof BondedArtifactSchema>;

export const SpeedTierSchema = z.custom<SpeedTier>(
  (value) => typeof value === 'number' && (SPEED_TIERS as readonly number[]).includes(value),
  { message: '倍速档必须是 1 / 4 / 16' },
);

/** 自律挂机策略规则（C-022，存档 v24）：最多 8 条，自上而下首条可执行命中 */
export const StrategyConditionSchema = z.object({
  metric: z.enum(['dandu', 'lingshi', 'xiuweiRatio', 'qiliRatio', 'xianliRatio']),
  op: z.enum(['gte', 'lte']),
  value: z.number().min(0),
});

export const StrategyActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('useItem'), defId: z.string().min(1) }),
  z.object({ type: z.literal('setPersistent'), actionId: z.string().min(1) }),
]);

export const StrategyRuleSchema = z.object({
  id: z.string().min(1),
  enabled: z.boolean(),
  when: StrategyConditionSchema,
  action: StrategyActionSchema,
});

export const StrategyConfigSchema = z.object({
  enabled: z.boolean(),
  rules: z.array(StrategyRuleSchema).max(8),
});

export type StrategyCondition = z.infer<typeof StrategyConditionSchema>;
export type StrategyAction = z.infer<typeof StrategyActionSchema>;
export type StrategyRule = z.infer<typeof StrategyRuleSchema>;
export type StrategyConfig = z.infer<typeof StrategyConfigSchema>;

export const GameStateSchema = z.object({
  version: z.number().int().min(1),
  seed: z.number().int().min(0),
  day: z.number().min(0),
  savedAt: z.number().int().min(0),
  speed: SpeedTierSchema,
  pathId: z.string().min(1),
  daotuId: z.string().min(1),
  /** 上次改修道途时所在的大境起点（realm 序号）；-1 表示本世尚未改修 */
  daotuSwitchRealm: z.number().int().min(-1),
  realm: z.number().int().min(0).max(REALM_COUNT - 1),
  xiuwei: z.number().min(0),
  attrs: AttributesSchema,
  location: z.string().min(1),
  nodes: z.record(z.string(), NodeProgressSchema),
  flags: z.record(z.string(), z.number()),
  eventLog: z.record(z.string(), z.number()),
  pendingEvent: PendingEventRecordSchema.nullable(),
  quests: z.record(z.string(), QuestProgressSchema),
  npcs: z.record(z.string(), NpcRecordSchema),
  inventory: z.array(ItemInstanceSchema),
  /** 装备槽（C-018，存档 v20）：仙器占兵器槽、法宝占法宝槽 */
  equipment: z.object({ weapon: z.string().nullable(), artifact: z.string().nullable() }),
  arts: z.record(z.string(), ArtProgressSchema),
  /** 已参悟的功法；上限见 technique.ts 的 TECHNIQUE_SLOTS */
  techniques: z.array(z.string()),
  /** 丹毒 0–100：服丹累积、随时间化解，会压低突破成功率 */
  dandu: z.number().min(0).max(100),
  /** 药性：短期内连服同一种丹药会递减效果 */
  pillStreak: z.object({ defId: z.string().nullable(), count: z.number().int().min(0) }),
  /** 当前所在子图（秘境）；null 表示在界域主图上 */
  submapId: z.string().nullable(),
  /** 进入子图前所在地点，离开时回到这里 */
  submapReturn: z.string().nullable(),
  /** 各地点已布置的阵法（存档 17）；同一地点只保留一座 */
  formations: z.record(z.string(), FormationRecordSchema),
  /** 各地点已派驻的傀儡（存档 18）；同一地点最多一只 */
  puppets: z.record(z.string(), PuppetRecordSchema),
  /** 本命法器（存档 19）：绑定仙器实例与蕴养值；null 表示未绑定 */
  bonded: BondedArtifactSchema.nullable(),
  plots: z.array(PlotSchema),
  nextUid: z.number().int().min(1),
  /** 常驻行动：在线挂机与离线补算期间持续执行的行动 */
  persistentAction: z.string().nullable(),
  /** 仙道本源：每点代表一条命 */
  origin: z.number().int().min(0),
  life: z.number().int().min(1),
  pastLives: z.array(PastLifeSchema),
  codex: CodexSchema,
  /** 已领悟的大道印记；跨轮回保留 */
  marks: z.array(z.string()),
  /** 轮回道韵：转世与达成目标获得，可兑换传承；跨世保留（C-019，存档 v21） */
  legacy: z.number().int().min(0),
  /** 已购轮回传承阶数：升级 id → 阶数；跨世保留 */
  legacyRanks: z.record(z.string(), z.number().int().min(0)),
  /** 已解锁目标（成就 / 里程碑 / 图鉴 / 长线）：目标 id → 解锁日；跨世保留 */
  achievements: z.record(z.string(), z.number().int().min(0)),
  /** 地方声望：阵营 id → 数值（C-020，存档 v22；轮回清零） */
  localRenown: z.record(z.string(), z.number().int().min(0)),
  /** 地方委托记录：委托 id → 状态（C-020，存档 v22；轮回清零） */
  commissions: z.record(z.string(), CommissionRecordSchema),
  /** 地方事件循环：事件循环 id → 最近触发日（C-020，存档 v22；轮回清零） */
  localIncidents: z.record(z.string(), z.number().int().min(0)),
  /** 已读的首次提示 id（C-021，存档 v23；跨世保留，避免重复打扰） */
  tipsSeen: z.array(z.string()),
  /** 已堪舆完成的线索 id（C-022，存档 v24；随新世清零） */
  clues: z.array(z.string()),
  /** 进行中的远航秘境 2.0（C-022，存档 v24；null 表示不在秘境中，轮回清空） */
  expedition: ExpeditionRunSchema.nullable(),
  /** 自律挂机策略（C-022，存档 v24；轮回保留 rules 但 enabled 重置为 false） */
  strategy: StrategyConfigSchema,
  /** 背景时钟累积的不足一日的余数 */
  timeCarry: z.number().min(0),
  rng: RngStateSchema,
});

export type Attributes = z.infer<typeof AttributesSchema>;
export type GameState = z.infer<typeof GameStateSchema>;

export interface NewGameParams {
  seed: number;
  pathId: string;
  daotuId: string;
  startNode: string;
  knownNodes?: readonly string[];
  /** 开局仙力、法力与灵石；缺省时仙力与法力取上限，灵石取基准值 */
  initial?: { xianli?: number; fali?: number; lingshi?: number };
  now: number;
}

export function createInitialState(params: NewGameParams): GameState {
  const seed = params.seed >>> 0;
  const realm = 0;
  const xianliCap = xianliMax(realm);
  const faliCap = faliMax(realm);

  const nodes: Record<string, NodeProgress> = {
    [params.startNode]: { explore: 'explored', visits: 1 },
  };
  for (const nodeId of params.knownNodes ?? []) {
    if (nodeId !== params.startNode) nodes[nodeId] = { explore: 'known', visits: 0 };
  }

  return {
    version: SCHEMA_VERSION,
    seed,
    day: 0,
    savedAt: params.now,
    speed: 1,
    pathId: params.pathId,
    daotuId: params.daotuId,
    daotuSwitchRealm: -1,
    realm,
    xiuwei: 0,
    attrs: {
      xianli: Math.min(xianliCap, params.initial?.xianli ?? xianliCap),
      xianliMax: xianliCap,
      fali: Math.min(faliCap, params.initial?.fali ?? faliCap),
      faliMax: faliCap,
      qili: INITIAL_QILI,
      qiliMax: QILI_MAX,
      lingshi: params.initial?.lingshi ?? INITIAL_LINGSHI,
      xinjing: INITIAL_XINJING,
      xinmo: 0,
    },
    location: params.startNode,
    nodes,
    flags: {},
    eventLog: {},
    pendingEvent: null,
    quests: {},
    npcs: {},
    inventory: [],
    equipment: { weapon: null, artifact: null },
    arts: {},
    techniques: [],
    dandu: 0,
    pillStreak: { defId: null, count: 0 },
    submapId: null,
    submapReturn: null,
    formations: {},
    puppets: {},
    bonded: null,
    plots: [
      { cropId: null, readyDay: 0 },
      { cropId: null, readyDay: 0 },
      { cropId: null, readyDay: 0 },
    ],
    nextUid: 1,
    persistentAction: null,
    origin: 1,
    life: 1,
    pastLives: [],
    codex: { items: {}, nodes: [], events: [] },
    marks: [],
    legacy: 0,
    legacyRanks: {},
    achievements: {},
    localRenown: {},
    commissions: {},
    localIncidents: {},
    tipsSeen: [],
    clues: [],
    expedition: null,
    strategy: { enabled: false, rules: [] },
    timeCarry: 0,
    rng: { seed, streams: {} },
  };
}
