import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { MapFileSchema } from '../src/content/schema';
import { ClueDefSchema } from '../src/core/clues';
import { checkEventChainRules } from '../src/core/event-chain';
import {
  EventChoiceSchema,
  EventDefSchema,
  isEventAvailable,
  presentEvent,
  selectEvent,
  stateContext,
  type EventDef,
} from '../src/core/event';
import { EXPEDITION_AFFIX_IDS, ExpeditionDefSchema } from '../src/core/expedition';
import { presentDialogue } from '../src/core/dialogue';
import { Rng } from '../src/core/rng';
import { advance } from '../src/core/sim';
import { createInitialState } from '../src/core/state';
import { checkDensityRules } from '../src/core/text-rules';
import { tideDayNumber, tideInfo } from '../src/core/tide';

const baseWorld = loadWorld();

function chainEvent(id: string, next: string, extra: Partial<EventDef> = {}): EventDef {
  return {
    id,
    kind: 'event',
    title: '测试幕',
    pools: ['explore'],
    weight: 10,
    text: '潮声拍岸。',
    choices: [{ label: '继续', next }],
    chainOnly: true,
    ...extra,
  };
}

describe('C-022 存档 v24 与内容 schema', () => {
  it('createInitialState 默认带 v24 三字段', () => {
    const state = createInitialState({
      seed: 1,
      pathId: 'sect',
      daotuId: 'lianqi',
      startNode: 'node_gate',
      now: 0,
    });
    expect(state.version).toBe(24);
    expect(state.clues).toEqual([]);
    expect(state.expedition).toBeNull();
    expect(state.strategy).toEqual({ enabled: false, rules: [] });
  });

  it('EventChoice 支持 tone（1–6 字）/ next / failureNext，EventDef 支持 chainOnly', () => {
    expect(EventChoiceSchema.safeParse({ label: '试探', tone: '试探', next: 'ev_2' }).success).toBe(true);
    expect(EventChoiceSchema.safeParse({ label: '选项', tone: '七个字长度过限啦' }).success).toBe(false);
    expect(EventChoiceSchema.safeParse({ label: '选项', tone: '' }).success).toBe(false);
    const def = EventDefSchema.parse({
      id: 'ev_c_1',
      title: '链首',
      pools: ['explore'],
      weight: 1,
      text: '正文',
      chainOnly: true,
      choices: [{ label: '好', failureNext: 'ev_c_bad', check: { attr: 'xinjing', dc: 50 } }],
    });
    expect(def.chainOnly).toBe(true);
  });

  it('地图 tide 周期须为 ≥4 整数', () => {
    const raw = {
      id: 'cangming',
      name: '沧溟',
      startNode: 'a',
      nodes: [{ id: 'a', name: '甲', tags: [], links: [], danger: 0, actions: [], eventPools: [], facilities: [] }],
    };
    expect(MapFileSchema.safeParse({ ...raw, tide: { periodDays: 20 } }).success).toBe(true);
    expect(MapFileSchema.safeParse({ ...raw, tide: { periodDays: 3 } }).success).toBe(false);
  });

  it('ClueDef 长度、代价与 id 前缀约束', () => {
    const valid = {
      id: 'clue_cm_mist_reef',
      pathId: 'xiandao',
      title: '雾外礁影',
      text: '老船工说退潮时礁影浮现。',
      targetNode: 'node_cm_reef',
      costDays: 2,
      costQili: 2,
      grantExplore: 'deep',
    };
    expect(ClueDefSchema.safeParse(valid).success).toBe(true);
    expect(ClueDefSchema.safeParse({ ...valid, id: 'cm_reef' }).success).toBe(false);
    expect(ClueDefSchema.safeParse({ ...valid, title: '一'.repeat(13) }).success).toBe(false);
    expect(ClueDefSchema.safeParse({ ...valid, text: '潮'.repeat(61) }).success).toBe(false);
    expect(ClueDefSchema.safeParse({ ...valid, costDays: 0 }).success).toBe(false);
    expect(ClueDefSchema.safeParse({ ...valid, costDays: 11 }).success).toBe(false);
    expect(ClueDefSchema.safeParse({ ...valid, costQili: 11 }).success).toBe(false);
  });

  it('ExpeditionDef 词缀枚举、weight、层数与 desc 长度约束', () => {
    expect(EXPEDITION_AFFIX_IDS).toEqual(['lowQi', 'yinSha', 'beastTide', 'richTide']);
    const valid = {
      id: 'exp_cm_abyss',
      pathId: 'xiandao',
      name: '海底遗府',
      desc: '退潮时露出一角的古修士遗府。',
      entryNode: 'node_cm_harbor',
      entryCost: { days: 1, qili: 2 },
      maxLayers: 1,
      layers: [{ layer: 1, nodeCount: 3, pools: ['cm_exp_l1'], rewardPool: ['item_qi_pill'] }],
      affixes: [{ id: 'lowQi', name: '灵气逆流', text: '灵气倒灌。', weight: 10 }],
    };
    expect(ExpeditionDefSchema.safeParse(valid).success).toBe(true);
    expect(ExpeditionDefSchema.safeParse({ ...valid, maxLayers: 2 }).success).toBe(false);
    expect(
      ExpeditionDefSchema.safeParse({ ...valid, layers: [{ ...valid.layers[0], layer: 2 }] }).success,
    ).toBe(false);
    expect(ExpeditionDefSchema.safeParse({ ...valid, desc: '字'.repeat(51) }).success).toBe(false);
    expect(
      ExpeditionDefSchema.safeParse({
        ...valid,
        affixes: [{ id: 'lowQi', name: '灵气逆流', text: '灵气倒灌。', weight: 0 }],
      }).success,
    ).toBe(false);
    expect(
      ExpeditionDefSchema.safeParse({
        ...valid,
        affixes: [{ id: 'unknownAffix', name: '灵气逆流', text: '灵气倒灌。' }],
      }).success,
    ).toBe(false);
  });
});

describe('C-022 tone 视图与 chainOnly 池隔离', () => {
  const optEvent = EventDefSchema.parse({
    id: 'ev_test_tone',
    title: '潮间问答',
    pools: ['explore'],
    weight: 10,
    text: '此刻{tide}，{place}风急。',
    choices: [
      { label: '先看风向', tone: '试探' },
      { label: '径直往前' },
    ],
  });

  it('presentEvent 与对话 presentDialogue 在 view 中带出 tone，无 tone 旧事件不污染 view', () => {
    const state = createInitialState({
      seed: 1,
      pathId: 'sect',
      daotuId: 'lianqi',
      startNode: 'node_gate',
      now: 0,
    });
    const view = presentEvent(state, optEvent, '外海', null, null, baseWorld);
    expect(view.choices[0]?.tone).toBe('试探');
    expect('tone' in view.choices[1]!).toBe(false);

    const dialogueView = presentDialogue(
      state,
      {
        id: 'dlg_tone_test',
        npc: 'npc_test',
        title: '旧友',
        text: '你来了。',
        weight: 10,
        choices: [{ label: '抱拳', tone: '客气' }],
      },
      '旧友',
      '外海',
    );
    expect(dialogueView.choices[0]?.tone).toBe('客气');
  });

  it('selectEvent 永不抽中 chainOnly，isEventAvailable 不受影响但抽池被隔离', () => {
    const normal: EventDef = { ...optEvent, id: 'ev_pool_normal', choices: [{ label: '走' }] };
    const only: EventDef = {
      ...optEvent,
      id: 'ev_pool_chain',
      chainOnly: true,
      weight: 100000,
      choices: [{ label: '走' }],
    };
    const state = createInitialState({
      seed: 1,
      pathId: 'sect',
      daotuId: 'lianqi',
      startNode: 'node_gate',
      now: 0,
    });
    expect(isEventAvailable(state, only)).toBe(true);
    const rng = Rng.create(42);
    for (let i = 0; i < 200; i += 1) {
      expect(selectEvent(state, [normal, only], ['explore'], rng)?.id).toBe('ev_pool_normal');
    }
  });

  it('任务 event 步骤目标为 chainOnly 时不被目标拉取提前弹出', () => {
    const targetOnly: EventDef = {
      ...optEvent,
      id: 'ev_quest_only_chain',
      chainOnly: true,
      cond: undefined,
      choices: [{ label: '走' }],
    };
    const quest = {
      id: 'q_test_chainonly_target',
      title: '测试',
      summary: '测试',
      tasks: [{ id: 't1', type: 'event' as const, event: targetOnly.id, count: 1, label: '触发' }],
      rewards: [],
    };
    const state = {
      ...createInitialState({
        seed: 9,
        pathId: baseWorld.pathId,
        daotuId: 'lianqi',
        startNode: baseWorld.startNode,
        now: 0,
      }),
      quests: { [quest.id]: { status: 'active' as const, progress: {} } },
      day: 100,
    };
    const world = {
      ...baseWorld,
      events: [targetOnly],
      quests: [quest],
      eventMinGapDays: 0,
    };
    const result = advance(state, world, 20, ['explore'], 0, Rng.create(7), { eventChance: 1, minGap: 0 });
    expect(result.pending).toBeNull();
  });
});

describe('C-022 多幕链静态校验', () => {
  it('合法链通过；目标缺失、目标非 chainOnly、failureNext 无 check 均报错', () => {
    const { chainOnly: _omit, ...ev1Base } = chainEvent('c1', 'c2');
    const ev1: EventDef = ev1Base;
    const ev2 = chainEvent('c2', 'c3');
    const ev3 = chainEvent('c3', '', { choices: [{ label: '收尾' }] });
    expect(checkEventChainRules({ events: [ev1, ev2, ev3] })).toEqual([]);

    expect(checkEventChainRules({ events: [{ ...ev1, choices: [{ label: 'x', next: 'missing' }] }] }).some((m) => m.includes('不存在'))).toBe(true);
    const plain = { ...ev3, chainOnly: false, id: 'plain' };
    expect(
      checkEventChainRules({ events: [ev1, { ...ev2, choices: [{ label: 'x', next: 'plain' }] }, plain] }).some((m) =>
        m.includes('未标记 chainOnly'),
      ),
    ).toBe(true);
    expect(
      checkEventChainRules({
        events: [{ ...ev1, choices: [{ label: 'x', failureNext: 'c2' }] }, ev2, ev3],
      }).some((m) => m.includes('failureNext') && m.includes('check')),
    ).toBe(true);
  });

  it('链成环报错；链深 12 通过、13 报错', () => {
    const loopA = chainEvent('la', 'lb');
    const loopB = chainEvent('lb', 'la');
    expect(checkEventChainRules({ events: [loopA, loopB] }).some((m) => m.includes('成环'))).toBe(true);

    const build = (n: number): EventDef[] =>
      Array.from({ length: n }, (_, index) =>
        chainEvent(`d${index}`, index + 1 < n ? `d${index + 1}` : '', {
          choices: index + 1 < n ? [{ label: '下', next: `d${index + 1}` }] : [{ label: '止' }],
        }),
      );
    expect(checkEventChainRules({ events: build(12) })).toEqual([]);
    expect(checkEventChainRules({ events: build(13) }).some((m) => m.includes('超过上限'))).toBe(true);
  });
});

describe('C-022 潮汐纯函数与表达式 / 占位符', () => {
  it('tideInfo 按 half=floor(periodDays/2) 与 daysToSwitch 计算，无 tide 返回 null', () => {
    const world = { tide: { periodDays: 20 } };
    expect(tideInfo({ day: 0 }, world)).toEqual({ value: 1, label: '涨潮', daysToSwitch: 10 });
    expect(tideInfo({ day: 9 }, world)).toEqual({ value: 1, label: '涨潮', daysToSwitch: 1 });
    expect(tideInfo({ day: 10 }, world)).toEqual({ value: 0, label: '退潮', daysToSwitch: 10 });
    expect(tideInfo({ day: 19 }, world)).toEqual({ value: 0, label: '退潮', daysToSwitch: 1 });
    expect(tideInfo({ day: 20 }, world)).toEqual({ value: 1, label: '涨潮', daysToSwitch: 10 });
    expect(tideInfo({ day: 3 }, {})).toBeNull();
  });

  it('tideInfo 与 tideDayNumber（界面「第 N 日」）严格一致：第 10 日剩 1 天、第 11 日转退潮', () => {
    const world = { tide: { periodDays: 20 } };
    expect(tideDayNumber({ day: 0 })).toBe(1);
    expect(tideDayNumber({ day: 9 })).toBe(10);
    expect(tideDayNumber({ day: 10 })).toBe(11);
    expect(tideInfo({ day: 0 }, world)).toEqual({ value: 1, label: '涨潮', daysToSwitch: 10 }); // 第 1 日，10 天后转
    expect(tideInfo({ day: 9 }, world)).toEqual({ value: 1, label: '涨潮', daysToSwitch: 1 }); // 第 10 日，1 天后转
    expect(tideInfo({ day: 10 }, world)).toEqual({ value: 0, label: '退潮', daysToSwitch: 10 }); // 第 11 日退潮
    expect(tideInfo({ day: 19 }, world)).toEqual({ value: 0, label: '退潮', daysToSwitch: 1 }); // 第 20 日，1 天后转
    expect(tideInfo({ day: 20 }, world)).toEqual({ value: 1, label: '涨潮', daysToSwitch: 10 }); // 第 21 日回涨潮
  });

  it('表达式 tide 与文本 {tide} 占位（未配置地图 tide=0 / 退潮）', () => {
    const state = { ...createInitialState({ seed: 1, pathId: 'xiandao', daotuId: 'lianqi', startNode: 'a', now: 0 }), day: 2 };
    expect(stateContext(state).get('tide')).toBe(0);
    expect(stateContext(state, 20).get('tide')).toBe(1);
    const condEvent = EventDefSchema.parse({
      id: 'ev_tide_cond',
      title: '潮讯',
      pools: ['explore'],
      weight: 1,
      text: '如今正值{tide}。',
      choices: [
        { label: '趁涨潮出海', cond: 'tide == 1' },
        { label: '随时收网' },
      ],
    });
    const flood = presentEvent(state, condEvent, '外海', null, null, { ...baseWorld, tide: { periodDays: 20 } });
    expect(flood.choices.map((c) => c.label)).toEqual(['趁涨潮出海', '随时收网']);
    expect(flood.text).toBe('如今正值涨潮。');

    const ebbState = { ...state, day: 12 };
    const ebb = presentEvent(ebbState, condEvent, '外海', null, null, { ...baseWorld, tide: { periodDays: 20 } });
    expect(ebb.choices.map((c) => c.label)).toEqual(['随时收网']);
    expect(ebb.text).toBe('如今正值退潮。');
  });
});

describe('C-022 池密度计数排除 chainOnly', () => {
  it('chainOnly 事件不计入非引擎池最少事件数', () => {
    const make = (id: string, chainOnly: boolean) => ({
      id,
      pools: ['ref_pool'],
      once: true,
      ...(chainOnly ? { chainOnly: true } : {}),
    });
    const events = [
      make('e1', false),
      make('e2', true),
      make('e3', true),
      ...Array.from({ length: 6 }, (_, i) => ({ id: `o${i}`, pools: [] as string[], once: true })),
    ];
    const problems = checkDensityRules(events, ['ref_pool'], 22).filter((p) => p.message.includes('ref_pool'));
    expect(problems.length).toBe(1);
    expect(problems[0]?.message).toContain('只有 1 个事件');

    const enough = [...events, make('e4', false), make('e5', false)];
    expect(checkDensityRules(enough, ['ref_pool'], 22).filter((p) => p.message.includes('ref_pool'))).toEqual([]);
  });
});
