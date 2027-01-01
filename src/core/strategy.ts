import { xiuweiNeed } from './balance';
import type { Effect } from './effects';
import { useItem } from './item';
import { activeWorld } from './region';
import type { Rng } from './rng';
import {
  StrategyConfigSchema,
  StrategyRuleSchema,
  type GameState,
  type StrategyRule,
} from './state';
import type { ItemDef } from './item';
import type { World } from './world';

export const MAX_STRATEGY_RULES = 8;
export const STRATEGY_XIANLI_GUARD_RATIO = 0.25;

export const STRATEGY_METRIC_OPTIONS = [
  { value: 'dandu', label: '丹毒' },
  { value: 'lingshi', label: '灵石' },
  { value: 'xiuweiRatio', label: '修为比例' },
  { value: 'qiliRatio', label: '气力比例' },
  { value: 'xianliRatio', label: '仙力比例' },
] as const;

export const STRATEGY_OP_OPTIONS = [
  { value: 'gte', label: '≥' },
  { value: 'lte', label: '≤' },
] as const;

export interface StrategyReportItem {
  ruleId: string;
  /** 成功执行次数 */
  count: number;
  /** 条件满足但因护栏 / 库存 / 可执行性未执行的次数 */
  skipped: number;
  /** 最近一次未执行原因（无则 null） */
  lastReason: string | null;
}

export interface StrategyReport {
  fromDay: number;
  toDay: number;
  /** 本段实际经过修仙日数 */
  days: number;
  totalTriggered: number;
  /** 按本段触发或跳过过的规则列出；可直接映射面板 items */
  items: StrategyReportItem[];
  /** 本段出现过的未执行原因（去重） */
  reasons: string[];
}

export interface StrategyStepOutcome {
  state: GameState;
  triggeredRuleId: string | null;
  skipped: { ruleId: string; reason: string }[];
}

/** 策略表单动作下拉选项（形状对齐 UI StrategyActionOption：type / value / label / groupLabel） */
export function strategyActionOptions(
  state: GameState,
  world: World,
): { type: 'useItem' | 'setPersistent'; value: string; label: string; groupLabel: string }[] {
  const result: { type: 'useItem' | 'setPersistent'; value: string; label: string; groupLabel: string }[] = [];
  const seenPills = new Set<string>();
  for (const item of state.inventory) {
    if (seenPills.has(item.defId)) continue;
    const def = world.items[item.defId];
    if (def?.kind !== 'pill') continue;
    seenPills.add(item.defId);
    result.push({ type: 'useItem', value: def.id, label: def.name, groupLabel: '丹药' });
  }
  const currentWorld = activeWorld(world, state);
  const node = currentWorld.map.nodes[state.location];
  for (const actionId of node?.actions ?? []) {
    const action = world.actions[actionId];
    if (action) result.push({ type: 'setPersistent', value: action.id, label: action.name, groupLabel: '常驻行动' });
  }
  return result;
}

export function createStrategyReport(fromDay: number): StrategyReport {
  return { fromDay, toDay: fromDay, days: 0, totalTriggered: 0, items: [], reasons: [] };
}

/** 把单日策略评估结果累计进本段账单（纯函数，返回新对象） */
export function accumulateStrategyStep(
  report: StrategyReport,
  toDay: number,
  outcome: StrategyStepOutcome,
): StrategyReport {
  const map = new Map<string, StrategyReportItem>();
  for (const item of report.items) map.set(item.ruleId, { ...item });
  const reasons = new Set(report.reasons);

  if (outcome.triggeredRuleId) {
    const id = outcome.triggeredRuleId;
    const item = map.get(id) ?? { ruleId: id, count: 0, skipped: 0, lastReason: null };
    item.count += 1;
    map.set(id, item);
  }
  for (const skip of outcome.skipped) {
    const item = map.get(skip.ruleId) ?? { ruleId: skip.ruleId, count: 0, skipped: 0, lastReason: null };
    item.skipped += 1;
    item.lastReason = skip.reason;
    map.set(skip.ruleId, item);
    reasons.add(skip.reason);
  }

  return {
    fromDay: report.fromDay,
    toDay,
    days: Math.max(0, toDay - report.fromDay),
    totalTriggered: report.totalTriggered + (outcome.triggeredRuleId ? 1 : 0),
    items: [...map.values()],
    reasons: [...reasons],
  };
}

/** 指标当前值：xiuweiRatio = 当前修为 / 当前小境需求（比例 0–1 或封顶 1） */
export function strategyMetricValue(state: GameState, metric: StrategyRule['when']['metric']): number {
  switch (metric) {
    case 'dandu':
      return state.dandu;
    case 'lingshi':
      return state.attrs.lingshi;
    case 'xiuweiRatio':
      return Math.min(1, state.xiuwei / Math.max(1, xiuweiNeed(state.realm)));
    case 'qiliRatio':
      return state.attrs.qili / state.attrs.qiliMax;
    case 'xianliRatio':
      return state.attrs.xianli / state.attrs.xianliMax;
  }
}

/**
 * 规范化策略配置：最多保留 8 条合法规则、rule.id 去重、比率指标阈值钳制到 0–1。
 * next 可传部分非法对象（UI 表单草稿），不合法的规则被丢弃而不让整个配置失效。
 */
export function setStrategyConfig(
  state: GameState,
  next: { enabled: boolean; rules: readonly unknown[] },
): GameState {
  const rules: StrategyRule[] = [];
  const seenIds = new Set<string>();
  for (const raw of next.rules) {
    if (rules.length >= MAX_STRATEGY_RULES) break;
    const parsed = StrategyRuleSchema.safeParse(raw);
    if (!parsed.success) continue;
    const rule = parsed.data;
    if (seenIds.has(rule.id)) continue;
    seenIds.add(rule.id);
    const isRatio =
      rule.when.metric === 'xiuweiRatio' ||
      rule.when.metric === 'qiliRatio' ||
      rule.when.metric === 'xianliRatio';
    const value = isRatio ? Math.min(1, Math.max(0, rule.when.value)) : Math.max(0, rule.when.value);
    rules.push({ ...rule, when: { ...rule.when, value } });
  }
  const normalized = StrategyConfigSchema.parse({ enabled: Boolean(next.enabled), rules });
  return { ...state, strategy: normalized };
}

function positiveEffect(effect: Effect): boolean {
  if (effect.target !== 'g.attrs.xianli') return false;
  const value = typeof effect.value === 'number' ? effect.value : effect.value.max;
  if (effect.op === 'add') return value > 0;
  if (effect.op === 'mul') return value > 1;
  if (effect.op === 'set') return value > 0;
  return false;
}

/** 仙力 <25% 护栏白名单：仅效果含提升仙力的丹药 */
export function isXianliRecoveryPill(def: ItemDef | undefined): boolean {
  if (!def || def.kind !== 'pill') return false;
  return def.useEffects.some(positiveEffect);
}

function meetsCondition(state: GameState, rule: StrategyRule): boolean {
  const current = strategyMetricValue(state, rule.when.metric);
  return rule.when.op === 'gte' ? current >= rule.when.value : current <= rule.when.value;
}

/**
 * 单日自律策略评估（在线背景 tick 与离线补算共用同一纯函数）：
 * - 前置：strategy.enabled、无待决事件卡、仙力 >0；
 * - 按 rules 顺序找第一条「条件满足且动作当前可执行且过仙力护栏」的规则执行，每日评估最多执行 1 条；
 * - 仙力比例 <25% 时仅放行仙力恢复丹药 useItem，其余一律跳过并记原因；
 * - 动作集合仅限背包丹药 useItem 与当前地点存在的常驻行动 setPersistent（绝无自动突破大境 / 答事件 / 开冲突）。
 */
export function evaluateStrategyStep(state: GameState, world: World, rng: Rng): StrategyStepOutcome {
  if (!state.strategy.enabled) return { state, triggeredRuleId: null, skipped: [] };
  if (state.pendingEvent || state.attrs.xianli <= 0) return { state, triggeredRuleId: null, skipped: [] };

  const xianliRatio = state.attrs.xianli / state.attrs.xianliMax;
  const lowXianli = xianliRatio < STRATEGY_XIANLI_GUARD_RATIO;
  const currentWorld = activeWorld(world, state);
  const node = currentWorld.map.nodes[state.location];
  const skipped: { ruleId: string; reason: string }[] = [];

  for (const rule of state.strategy.rules) {
    if (!rule.enabled) continue;
    if (!meetsCondition(state, rule)) continue;

    if (rule.action.type === 'useItem') {
      const defId = rule.action.defId;
      const def = world.items[defId];
      if (!def || def.kind !== 'pill') {
        skipped.push({ ruleId: rule.id, reason: '仅允许使用丹药' });
        continue;
      }
      const owned = state.inventory.find((item) => item.defId === defId);
      if (!owned) {
        skipped.push({ ruleId: rule.id, reason: `背包无丹药：${def.name}` });
        continue;
      }
      if (lowXianli && !isXianliRecoveryPill(def)) {
        skipped.push({ ruleId: rule.id, reason: '仙力低于25%：仅允许回仙丹药' });
        continue;
      }
      const used = useItem(state, world, owned.uid, rng);
      if (used.ok) {
        return { state: used.state, triggeredRuleId: rule.id, skipped };
      }
      skipped.push({ ruleId: rule.id, reason: '丹药当前不可用' });
      continue;
    }

    const actionId = rule.action.actionId;
    if (!world.actions[actionId] || !node || !node.actions.includes(actionId)) {
      skipped.push({ ruleId: rule.id, reason: '当前地点不可执行该常驻行动' });
      continue;
    }
    if (lowXianli) {
      skipped.push({ ruleId: rule.id, reason: '仙力低于25%：暂停切换常驻行动' });
      continue;
    }
    if (state.persistentAction === actionId) {
      skipped.push({ ruleId: rule.id, reason: '已是当前常驻行动' });
      continue;
    }
    return {
      state: { ...state, persistentAction: actionId },
      triggeredRuleId: rule.id,
      skipped,
    };
  }

  return { state, triggeredRuleId: null, skipped };
}
