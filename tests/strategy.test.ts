import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { xiuweiNeed } from '../src/core/balance';
import { ItemDefSchema, type ItemInstance } from '../src/core/item';
import { reincarnate } from '../src/core/reincarnate';
import { Rng } from '../src/core/rng';
import { advanceBackground } from '../src/core/sim';
import { createInitialState, type GameState, type StrategyRule } from '../src/core/state';
import {
  MAX_STRATEGY_RULES,
  evaluateStrategyStep,
  setStrategyConfig,
  strategyActionOptions,
} from '../src/core/strategy';
import type { World } from '../src/core/world';

const base = loadWorld('sect');
const realPill = Object.values(base.items).find((item) => item.kind === 'pill')!;
const HEAL_ID = 'item_test_xianli_pill';
const CALM_ID = 'item_test_dandu_pill';

const healDef = ItemDefSchema.parse({
  ...realPill,
  id: HEAL_ID,
  name: '回仙试丹',
  useEffects: [{ target: 'g.attrs.xianli', op: 'add', value: 50 }],
});
const calmDef = ItemDefSchema.parse({
  ...realPill,
  id: CALM_ID,
  name: '清心试丹',
  useEffects: [{ target: 'g.dandu', op: 'sub', value: 8 }],
});

const world: World = {
  ...base,
  items: { ...base.items, [HEAL_ID]: healDef, [CALM_ID]: calmDef },
  backgroundEventChancePerDay: 0,
};

function pillInstances(defId: string, count: number, startUid = 100): ItemInstance[] {
  return Array.from({ length: count }, (_, i) => ({
    uid: `i${startUid + i}`,
    defId,
    quality: 'lower',
    affixes: [],
  }));
}

function rule(id: string, partial: Partial<StrategyRule> = {}): StrategyRule {
  return {
    id,
    enabled: true,
    when: { metric: 'dandu', op: 'gte', value: 30 },
    action: { type: 'useItem', defId: CALM_ID },
    ...partial,
  };
}

function baseState(): GameState {
  return {
    ...createInitialState({ seed: 21, pathId: 'sect', daotuId: 'lianqi', startNode: world.startNode, now: 0 }),
    inventory: pillInstances(CALM_ID, 30, 100),
  };
}

describe('自律挂机策略核心（C-022 Task 5）', () => {
  it('setStrategyConfig 规范化：上限 8 条、去重 id、过滤非法规则、比率阈值钳制 0–1', () => {
    const rules: unknown[] = [
      rule('sr_1', { when: { metric: 'xiuweiRatio', op: 'gte', value: 55 } }),
      rule('sr_1'),
      { id: 'bad_metric', enabled: true, when: { metric: 'wrong', op: 'gte', value: 1 }, action: { type: 'useItem', defId: CALM_ID } },
      ...Array.from({ length: 10 }, (_, i) => rule(`sr_extra_${i}`)),
    ];
    const next = setStrategyConfig(baseState(), { enabled: true, rules });
    expect(next.strategy.enabled).toBe(true);
    expect(next.strategy.rules.length).toBe(MAX_STRATEGY_RULES);
    expect(next.strategy.rules[0]?.when.value).toBe(1);
    expect(new Set(next.strategy.rules.map((r) => r.id)).size).toBe(next.strategy.rules.length);
  });

  it('仙力 <25% 护栏白名单：仅放行提升仙力的丹药，跳过普通丹药与非恢复常驻切换并顺延', () => {
    const node = world.map.nodes[base.startNode]!;
    const actionId = node.actions[0]!;
    const s0: GameState = {
      ...baseState(),
      dandu: 50,
      attrs: { ...baseState().attrs, xianli: 15, xianliMax: 100 },
      inventory: [...pillInstances(CALM_ID, 5, 200), ...pillInstances(HEAL_ID, 3, 300)],
      strategy: {
        enabled: true,
        rules: [
          rule('sr_calm', {
            when: { metric: 'dandu', op: 'gte', value: 10 },
            action: { type: 'useItem', defId: CALM_ID },
          }),
          rule('sr_seclude', {
            when: { metric: 'dandu', op: 'gte', value: 10 },
            action: { type: 'setPersistent', actionId },
          }),
          rule('sr_heal', {
            when: { metric: 'xianliRatio', op: 'lte', value: 0.5 },
            action: { type: 'useItem', defId: HEAL_ID },
          }),
        ],
      },
    };
    const outcome = evaluateStrategyStep(s0, world, Rng.create(9));
    expect(outcome.triggeredRuleId).toBe('sr_heal');
    expect(outcome.state.attrs.xianli).toBeGreaterThan(60);
    expect(outcome.state.inventory.filter((i) => i.defId === CALM_ID)).toHaveLength(5);
    expect(outcome.skipped.map((s) => s.ruleId)).toEqual(['sr_calm', 'sr_seclude']);
    expect(outcome.skipped[0]?.reason).toContain('25%');
  });

  it('首条「条件满足且可执行」命中：无库存规则被跳过顺延下一条；已有常驻行动不重复切换', () => {
    const node = world.map.nodes[base.startNode]!;
    const actionId = node.actions[0]!;
    const s0: GameState = {
      ...baseState(),
      inventory: [], // 无丹药
      strategy: {
        enabled: true,
        rules: [
          rule('sr_empty', { when: { metric: 'lingshi', op: 'gte', value: 0 }, action: { type: 'useItem', defId: CALM_ID } }),
          rule('sr_act', { when: { metric: 'lingshi', op: 'gte', value: 0 }, action: { type: 'setPersistent', actionId } }),
        ],
      },
    };
    const o1 = evaluateStrategyStep(s0, world, Rng.create(2));
    expect(o1.triggeredRuleId).toBe('sr_act');
    expect(o1.state.persistentAction).toBe(actionId);
    expect(o1.skipped[0]?.ruleId).toBe('sr_empty');

    // 再评估：sr_act 已是当前常驻 → 跳过，不再重复触发
    const o2 = evaluateStrategyStep(o1.state, world, Rng.create(2));
    expect(o2.triggeredRuleId).toBeNull();
    expect(o2.skipped.some((s) => s.ruleId === 'sr_act')).toBe(true);
  });

  it('不自动大境突破、不自动答事件卡、无丹药目标或不可执行地点顺延', () => {
    const sEdge = {
      ...baseState(),
      realm: 3,
      xiuwei: xiuweiNeed(3),
      strategy: {
        enabled: true,
        rules: [rule('sr_alway', { when: { metric: 'lingshi', op: 'gte', value: 0 }, action: { type: 'setPersistent', actionId: 'seclude' } })],
      },
    };
    // seclude 若不在 startNode actions 里，引擎层校验拒绝；这里用 setPersistent 另一个存在 action 或先取一个可用 action
    const usable = world.map.nodes[base.startNode]!.actions[0]!;
    sEdge.strategy.rules = [rule('sr_alway', { action: { type: 'setPersistent', actionId: usable } })];
    const advanced = advanceBackground(sEdge, world, 10, false);
    expect(advanced.state.realm).toBe(3);

    const withPending: GameState = {
      ...sEdge,
      pendingEvent: {
        eventId: 'ev_wait',
        remainingDays: 2,
        pools: [],
        cultivation: 0,
        eventChance: 0,
        minGap: 0,
        npcName: null,
      },
    };
    const out = evaluateStrategyStep(withPending, world, Rng.create(3));
    expect(out.triggeredRuleId).toBeNull();
    expect(out.state).toBe(withPending);
  });

  it('在线分段 tick（含 0.5 天余数累积）与离线一次性补算结果完全一致，且每日每规则最多一次', () => {
    const s0: GameState = {
      ...baseState(),
      dandu: 46,
      strategy: {
        enabled: true,
        rules: [
          rule('sr_dandu', {
            when: { metric: 'dandu', op: 'gte', value: 15 },
            action: { type: 'useItem', defId: CALM_ID },
          }),
        ],
      },
    };

    const offline = advanceBackground(s0, world, 20, false);

    let online: GameState = s0;
    let onlineTriggered = 0;
    for (let i = 0; i < 40; i += 1) {
      const tick = advanceBackground(online, world, 0.5, true);
      online = tick.state;
      onlineTriggered += tick.strategyReport?.totalTriggered ?? 0;
    }

    expect(online.day).toBe(offline.state.day);
    expect(online.day).toBe(s0.day + 20);
    expect(online.dandu).toBe(offline.state.dandu);
    expect(online.inventory).toEqual(offline.state.inventory);
    expect(online.persistentAction).toBe(offline.state.persistentAction);
    expect(online.attrs).toEqual(offline.state.attrs);
    expect(onlineTriggered).toBe(offline.strategyReport?.totalTriggered);
    // 20 天最多触发 20 次（每日最多 1 次）；清心丹每次 -8 且丹毒衰减，20 颗内会降到阈值下停止
    expect(offline.strategyReport!.totalTriggered).toBeLessThanOrEqual(20);
    expect(offline.strategyReport!.totalTriggered).toBeGreaterThan(0);
    expect(offline.strategyReport!.items[0]?.ruleId).toBe('sr_dandu');
  });

  it('策略账单记录触发次数与未执行原因；StrategyConfig / strategyActionOptions 供 UI 直接消费', () => {
    const s0: GameState = {
      ...baseState(),
      inventory: [], // 无丹药导致条件满足但被跳过
      strategy: {
        enabled: true,
        rules: [rule('sr_no_stock', { when: { metric: 'lingshi', op: 'gte', value: 0 } })],
      },
    };
    const res = advanceBackground(s0, world, 5, false);
    const report = res.strategyReport!;
    expect(report.totalTriggered).toBe(0);
    expect(report.items[0]?.skipped).toBe(5);
    expect(report.reasons.length).toBeGreaterThan(0);
    expect(report.items[0]?.lastReason).toBeTruthy();

    const opts = strategyActionOptions({ ...s0, inventory: pillInstances(CALM_ID, 2) }, world);
    expect(opts.some((o) => o.type === 'useItem' && o.value === CALM_ID)).toBe(true);
    expect(opts.some((o) => o.type === 'setPersistent')).toBe(true);
  });

  it('跨世保留 strategy.rules 但 enabled 重置为 false，新世不会自动误执行', () => {
    const s0: GameState = {
      ...baseState(),
      strategy: {
        enabled: true,
        rules: [rule('sr_keep')],
      },
    };
    const re = reincarnate(s0, world, '坐化', 100);
    expect(re.ok).toBe(true);
    if (!re.ok) return;
    expect(re.state.strategy.rules).toHaveLength(1);
    expect(re.state.strategy.enabled).toBe(false);
    const after = advanceBackground({ ...re.state, dandu: 80 }, world, 5, false);
    expect(after.strategyReport?.totalTriggered).toBe(0);
  });
});
