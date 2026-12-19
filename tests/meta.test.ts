import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { INITIAL_LINGSHI, xiuweiNeed } from '../src/core/balance';
import { breakthroughOdds } from '../src/core/breakthrough';
import { collectModifiers, createInstance } from '../src/core/item';
import {
  buyLegacyRank,
  evaluateAchievements,
  goalStatuses,
  legacyGain,
  legacyStartLingshi,
  nextSteps,
  targetProgress,
  type GoalDef,
  type LegacyUpgradeDef,
} from '../src/core/meta';
import { reincarnate } from '../src/core/reincarnate';
import { createInitialState, type GameState } from '../src/core/state';
import type { World } from '../src/core/world';

const world = loadWorld();

const UPGRADE: LegacyUpgradeDef = {
  id: 'legacy_test',
  name: '灵根淬炼',
  description: '测试用传承。',
  maxRank: 2,
  cost: [3, 6],
  modifiers: [{ target: 'cultivation', value: 0.02 }],
  startLingshi: 5,
};

const GOAL_ITEM: GoalDef = {
  id: 'goal_test_item',
  title: '初得丹药',
  description: '图鉴收录聚气丹。',
  kind: 'codex',
  target: { type: 'codex', category: 'items', count: 1 },
  legacy: 3,
};

const META_WORLD: World = {
  ...world,
  legacyUpgrades: [UPGRADE],
  goals: [
    {
      id: 'goal_test_open',
      title: '初入仙途',
      description: '境界达到练气一层。',
      kind: 'milestone',
      target: { type: 'realm', value: 0 },
      legacy: 2,
      effects: [
        { target: 'g.attrs.xinjing', op: 'add', value: 2 },
        { target: 'item.item_qi_pill', op: 'add', value: 1 },
      ],
    },
    GOAL_ITEM,
    {
      id: 'goal_test_life',
      title: '二世为人',
      description: '踏入第二世。',
      kind: 'goal',
      target: { type: 'life', value: 2 },
      legacy: 1,
    },
  ],
  cycleNotes: ['测试说明。'],
};

function base(overrides: Partial<GameState> = {}): GameState {
  return {
    ...createInitialState({
      seed: 31,
      pathId: 'sect',
      daotuId: 'lianqi',
      startNode: world.startNode,
      now: 0,
    }),
    ...overrides,
  };
}

describe('轮回道韵与传承（C-019）', () => {
  it('道韵公式：基础 1 + 大境数 + 每 500 日 + 每 5 个完成任务', () => {
    expect(legacyGain(base())).toBe(1);

    const quests: GameState['quests'] = {};
    for (let i = 0; i < 10; i++) quests[`q${i}`] = { status: 'done', progress: {} };
    quests.q_pending = { status: 'active', progress: {} };
    expect(legacyGain(base({ realm: 8, day: 1200, quests }))).toBe(1 + 2 + 2 + 2);
    expect(legacyGain(base({ realm: 39, day: 499, quests: { q1: { status: 'done', progress: {} } } }))).toBe(
      1 + 9 + 0 + 0,
    );
  });

  it('购买传承：未知 / 道韵不足 / 扣费升阶 / 满阶拒绝', () => {
    expect(buyLegacyRank(base(), META_WORLD, 'nope')).toEqual({ ok: false, reason: 'unknown-legacy' });
    expect(buyLegacyRank(base({ legacy: 2 }), META_WORLD, 'legacy_test')).toEqual({
      ok: false,
      reason: 'not-enough-legacy',
    });

    const start = base({ legacy: 10 });
    const first = buyLegacyRank(start, META_WORLD, 'legacy_test');
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first).toMatchObject({ rank: 1, cost: 3 });
    expect(first.state.legacy).toBe(7);
    expect(first.state.legacyRanks).toEqual({ legacy_test: 1 });
    /** 不修改传入状态 */
    expect(start.legacy).toBe(10);
    expect(start.legacyRanks).toEqual({});

    const second = buyLegacyRank(first.state, META_WORLD, 'legacy_test');
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second).toMatchObject({ rank: 2, cost: 6 });
    expect(second.state.legacy).toBe(1);
    expect(second.state.legacyRanks).toEqual({ legacy_test: 2 });

    expect(buyLegacyRank(second.state, META_WORLD, 'legacy_test')).toEqual({ ok: false, reason: 'max-rank' });
  });

  it('已购传承每阶叠加修正并计入 collectModifiers', () => {
    const none = collectModifiers(base(), META_WORLD);
    const one = collectModifiers(base({ legacyRanks: { legacy_test: 1 } }), META_WORLD);
    const two = collectModifiers(base({ legacyRanks: { legacy_test: 2 } }), META_WORLD);

    expect(one.cultivation - none.cultivation).toBeCloseTo(0.02, 6);
    expect(two.cultivation - none.cultivation).toBeCloseTo(0.04, 6);
    expect(one.breakthrough).toBe(none.breakthrough);
  });

  it('转世累积道韵并保留传承阶数、解锁记录与初始灵石加成', () => {
    const state = base({
      realm: 8,
      day: 1200,
      legacy: 5,
      legacyRanks: { legacy_test: 2 },
      achievements: { goal_test_open: 40 },
      origin: 2,
    });
    expect(legacyStartLingshi(state, META_WORLD)).toBe(10);

    const result = reincarnate(state, META_WORLD, '仙力枯竭', 1000);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const next = result.state;
    expect(next.life).toBe(state.life + 1);
    expect(next.legacy).toBe(5 + legacyGain(state));
    expect(next.legacyRanks).toEqual({ legacy_test: 2 });
    expect(next.achievements).toEqual({ goal_test_open: 40 });
    expect(next.attrs.lingshi).toBe(INITIAL_LINGSHI + 10);
    expect(next.origin).toBe(1);
    /** 新世的传承修正继续生效 */
    const withUpgrades = collectModifiers(next, META_WORLD);
    const withoutUpgrades = collectModifiers(next, { ...META_WORLD, legacyUpgrades: [] });
    expect(withUpgrades.cultivation - withoutUpgrades.cultivation).toBeCloseTo(0.04, 6);
  });
});

describe('目标进度与成就结算（C-019）', () => {
  it('九类目标条件按当前 / 跨世状态计算进度', () => {
    const state = base({
      realm: 4,
      day: 600,
      life: 2,
      pastLives: [{ life: 1, realm: 8, days: 100, cause: '坐化', events: 3, npcs: 1 }],
      arts: { alchemy: { level: 3, exp: 0 } },
      marks: ['mark_cycle'],
      techniques: ['tech_qi_flow', 'tech_still_water'],
      eventLog: { a: 1, b: 2 },
      codex: {
        items: { item_qi_pill: { qualities: ['lower'], affixes: [] } },
        nodes: ['node_gate'],
        events: ['ev_a'],
      },
    });

    expect(targetProgress({ type: 'realm', value: 4 }, state, world)).toMatchObject({ current: 4, done: true });
    expect(targetProgress({ type: 'realm', value: 5 }, state, world)).toMatchObject({ done: false });
    expect(targetProgress({ type: 'maxRealm', value: 8 }, state, world)).toMatchObject({ current: 8, done: true });
    expect(targetProgress({ type: 'day', value: 600 }, state, world)).toMatchObject({ done: true });
    expect(targetProgress({ type: 'life', value: 2 }, state, world)).toMatchObject({ done: true });
    expect(targetProgress({ type: 'codex', category: 'items', count: 1 }, state, world)).toMatchObject({
      current: 1,
      done: true,
    });
    expect(targetProgress({ type: 'codex', category: 'events', count: 2 }, state, world)).toMatchObject({
      current: 1,
      done: false,
    });
    expect(targetProgress({ type: 'art', artId: 'alchemy', level: 3 }, state, world)).toMatchObject({
      current: 3,
      done: true,
    });
    expect(targetProgress({ type: 'mark', markId: 'mark_cycle' }, state, world)).toMatchObject({ done: true });
    expect(targetProgress({ type: 'mark', markId: 'mark_space' }, state, world)).toMatchObject({ done: false });
    expect(targetProgress({ type: 'techniques', value: 2 }, state, world)).toMatchObject({ done: true });
    expect(targetProgress({ type: 'events', value: 5 }, state, world)).toMatchObject({ current: 5, done: true });
    expect(targetProgress({ type: 'events', value: 6 }, state, world)).toMatchObject({ done: false });
  });

  it('达成目标只奖励一次：道韵、effects（含物品与图鉴）与连锁解锁', () => {
    const state = base({ day: 42, attrs: { ...base().attrs, xinjing: 1 } });
    const outcome = evaluateAchievements(state, META_WORLD);

    /** goal_test_open 满足 → 给心境 +2 与聚气丹；聚气丹登记图鉴后连锁解锁 goal_test_item */
    expect(outcome.unlocked.map((goal) => goal.id)).toEqual(['goal_test_open', 'goal_test_item']);
    expect(outcome.state.achievements).toEqual({ goal_test_open: 42, goal_test_item: 42 });
    expect(outcome.state.legacy).toBe(2 + 3);
    expect(outcome.state.attrs.xinjing).toBe(3);
    expect(outcome.state.inventory).toHaveLength(1);
    expect(outcome.state.codex.items.item_qi_pill).toBeDefined();
    expect(outcome.deltas.some((delta) => delta.target === 'item.item_qi_pill' && delta.after === 1)).toBe(true);

    const again = evaluateAchievements(outcome.state, META_WORLD);
    expect(again.unlocked).toEqual([]);
    expect(again.state.legacy).toBe(outcome.state.legacy);
    expect(again.state.inventory).toHaveLength(1);
  });

  it('目标状态夹紧进度并按解锁日展示', () => {
    const state = base({ day: 100, achievements: { goal_test_life: 10 } });
    const statuses = goalStatuses(state, META_WORLD);
    const day = statuses.find((status) => status.def.id === 'goal_test_life');
    expect(day).toMatchObject({ current: 1, target: 2, done: true, unlockedDay: 10 });

    const open = statuses.find((status) => status.def.id === 'goal_test_open');
    expect(open).toMatchObject({ current: 0, target: 0, done: true, unlockedDay: null });
  });
});

describe('目标面板下一步建议', () => {
  it('无任务且不可突破时给出修炼建议', () => {
    /** 隔离真实内容目标：否则最接近目标会排在修炼建议之前 */
    const steps = nextSteps(base(), { ...world, goals: [] });
    expect(steps.some((step) => step.kind === 'cultivation')).toBe(true);
    expect(steps[0]?.kind).toBe('cultivation');
    expect(steps[0]?.text).toContain('修为');
  });

  it('可突破时优先提示突破（附成功率）', () => {
    const state = base({ realm: 3, xiuwei: xiuweiNeed(3), attrs: { ...base().attrs, xinjing: 50 } });
    expect(breakthroughOdds(state, world).eligible).toBe(true);
    const steps = nextSteps(state, world);
    expect(steps[0]?.kind).toBe('breakthrough');
    expect(steps[0]?.text).toContain('成功率约');
  });

  it('活动任务的 collect / craft 缺资源时给出缺口明细与目标地点', () => {
    const collectWorld: World = {
      ...world,
      quests: [
        {
          id: 'q_test_collect',
          title: '试炼采集',
          summary: '收集凝气草。',
          tasks: [{ id: 't_grass', type: 'collect', item: 'item_qi_grass', count: 3, label: '收集凝气草' }],
          rewards: [],
        },
      ],
    };
    const collectState = base({ quests: { q_test_collect: { status: 'active', progress: {} } } });
    const collectSteps = nextSteps(collectState, collectWorld);
    expect(collectSteps[0]?.kind).toBe('resource');
    expect(collectSteps[0]?.text).toContain('现有 0，尚缺 3 凝气草');

    const recipe = world.recipes.find((entry) => entry.output === 'item_qi_pill');
    const craftWorld: World = {
      ...world,
      quests: [
        {
          id: 'q_test_craft',
          title: '试炼炼丹',
          summary: '炼成聚气丹。',
          tasks: [{ id: 't_pill', type: 'craft', item: 'item_qi_pill', count: 1, label: '炼成聚气丹' }],
          rewards: [],
        },
      ],
    };
    const craftState = base({ quests: { q_test_craft: { status: 'active', progress: {} } } });
    const craftSteps = nextSteps(craftState, craftWorld);
    expect(craftSteps[0]?.kind).toBe('resource');
    const inputName = world.items[recipe?.inputs[0]?.itemId ?? '']?.name ?? '';
    if (recipe && inputName) expect(craftSteps[0]?.text).toContain(`缺 ${inputName}×`);
  });

  it('存在未达成目标时给出进度比最高的目标', () => {
    const state = base({ day: 100, quests: {} });
    const steps = nextSteps(state, { ...META_WORLD, goals: META_WORLD.goals.filter((goal) => goal.id === 'goal_test_life') });
    const goalStep = steps.find((step) => step.kind === 'goal');
    expect(goalStep?.text).toBe('目标「二世为人」：1/2');
  });
});

describe('图鉴登记辅助（夹具自检）', () => {
  it('目标奖励物品经 grantItems 生成实例', () => {
    const state = base();
    const created = createInstance(state, 'item_qi_pill', 'lower', []);
    expect(created.item.defId).toBe('item_qi_pill');
  });
});
