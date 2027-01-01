import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { visibleNodes } from '../src/core/region';
import { tipVisible, activeTip } from '../src/core/help';
import { resolveConflictChoice } from '../src/core/conflict';
import { initialConflict, type EventDef } from '../src/core/event';
import { Rng } from '../src/core/rng';
import {
  advance,
  resolvePending,
  restorePending,
  withPending,
  type PendingEvent,
} from '../src/core/sim';
import { syncQuests } from '../src/core/quest';
import { createInitialState, type GameState } from '../src/core/state';
import type { World } from '../src/core/world';

const base = loadWorld('xiandao');

function ev(partial: Partial<EventDef> & { id: string }): EventDef {
  return {
    kind: 'event',
    title: partial.id,
    pools: ['chain_test'],
    weight: 10,
    text: '潮位{tide}，事态推进。',
    choices: [{ label: '继续' }],
    ...partial,
  };
}

describe('多幕事件链运行时（C-022 Task 3）', () => {
  const eStart = ev({
    id: 'ev_chain_start',
    once: true,
    choices: [{ label: '踏入迷雾', tone: '谨慎', next: 'ev_chain_mid' }],
  });
  const eMid = ev({
    id: 'ev_chain_mid',
    chainOnly: true,
    choices: [
      {
        label: '迎难而上',
        check: { attr: 'xinjing', dc: 50 },
        next: 'ev_chain_win',
        failureNext: 'ev_chain_lose',
      },
    ],
  });
  const eWin = ev({ id: 'ev_chain_win', chainOnly: true, choices: [{ label: '收下结局' }] });
  const eLose = ev({ id: 'ev_chain_lose', chainOnly: true, choices: [{ label: '黯然退去' }] });
  const ePlain = ev({ id: 'ev_chain_plain', pools: ['other_pool'] });

  const world: World = {
    ...base,
    events: [eStart, eMid, eWin, eLose, ePlain],
    quests: [],
    eventChancePerDay: 1,
    eventMinGapDays: 0,
  };

  function initial(): GameState {
    return createInitialState({
      seed: 11,
      pathId: 'xiandao',
      daotuId: 'lianqi',
      startNode: base.startNode,
      now: 0,
    });
  }

  it('链即时接续：chainedNext 非空、day 不增加、剩余天数保留到链尾再推、读档可恢复中间幕', () => {
    // 用 eventChance=0 手动把入口卡作为 pending 弹出，避免随机流干扰断言
    const startPending: PendingEvent = {
      def: eStart,
      view: {
        id: eStart.id,
        kind: 'event',
        title: eStart.title,
        text: eStart.text,
        choices: [],
      },
      remainingDays: 4,
      pools: ['chain_test'],
      cultivation: 0,
      eventChance: 1,
      minGap: 0,
      npcName: null,
      conflict: null,
    };
    const s0 = withPending({ ...initial(), day: 50 }, startPending);

    const r1 = resolvePending(s0, world, startPending, 0);
    expect(r1.chainedNext).not.toBeNull();
    expect(r1.chainedNext?.def.id).toBe('ev_chain_mid');
    expect(r1.pending?.def.id).toBe('ev_chain_mid');
    expect(r1.state.day).toBe(50); // 不额外推进剩余 4 日
    expect(r1.state.pendingEvent?.eventId).toBe('ev_chain_mid'); // 已同步写入存档字段

    // 读档恢复中间幕
    const restored = restorePending({ ...r1.state, pendingEvent: { ...r1.state.pendingEvent! } }, world);
    expect(restored?.def.id).toBe('ev_chain_mid');
    expect(restored?.remainingDays).toBe(4);

    // 第 2 幕按检定成败严格路由到 win 或 lose（且 day 仍不变）
    const r2 = resolvePending(r1.state, world, r1.pending!, 0);
    expect(r2.check).not.toBeNull();
    const expectedNext = r2.check!.success ? 'ev_chain_win' : 'ev_chain_lose';
    expect(r2.chainedNext?.def.id).toBe(expectedNext);
    expect(r2.state.day).toBe(50);

    // 最后一幕（无 next）：chainedNext 为 null，原行动剩余 4 天此刻续推完
    const r3 = resolvePending(r2.state, world, r2.pending!, 0);
    expect(r3.chainedNext).toBeNull();
    expect(r3.state.day).toBe(54); // 50 + 剩余 4 日；池里入口事件 once 已用，不会弹新卡
    expect(r3.pending).toBeNull();
    expect(r3.state.pendingEvent).toBeNull();
  });

  it('failureNext 缺省时检定失败回退 next；显式 failureNext 时走失败分支', () => {
    const fallback = ev({
      id: 'ev_chain_fallback',
      choices: [
        { label: '赌一把', check: { attr: 'qili', dc: 100 }, next: 'ev_chain_win' },
        { label: '分路', check: { attr: 'qili', dc: 100 }, next: 'ev_chain_win', failureNext: 'ev_chain_lose' },
      ],
    });
    const localWorld = { ...world, events: [fallback, eWin, eLose] };
    const s0 = initial();
    const pendingObj: PendingEvent = {
      def: fallback,
      view: { id: fallback.id, kind: 'event', title: fallback.title, text: fallback.text, choices: [] },
      remainingDays: 0,
      pools: [],
      cultivation: 0,
      eventChance: 0,
      minGap: 0,
      npcName: null,
      conflict: null,
    };
    const rFallback = resolvePending(s0, localWorld, pendingObj, 0);
    expect(rFallback.chainedNext?.def.id).toBe('ev_chain_win');
    const rExplicit = resolvePending(s0, localWorld, pendingObj, 1);
    expect(rExplicit.chainedNext?.def.id).toBe(rExplicit.check!.success ? 'ev_chain_win' : 'ev_chain_lose');
  });

  it('引擎层防御：next 指向非 chainOnly 或不存在事件时不跳链，正常结束', () => {
    const badLink = ev({
      id: 'ev_bad_link',
      choices: [{ label: '指错', next: 'ev_chain_plain' }],
    });
    const localWorld = { ...world, events: [badLink, ePlain] };
    const s0 = initial();
    const pendingObj: PendingEvent = {
      def: badLink,
      view: { id: badLink.id, kind: 'event', title: badLink.title, text: badLink.text, choices: [] },
      remainingDays: 0,
      pools: [],
      cultivation: 0,
      eventChance: 0,
      minGap: 0,
      npcName: null,
      conflict: null,
    };
    const r = resolvePending(s0, localWorld, pendingObj, 0);
    expect(r.chainedNext).toBeNull();
    expect(r.pending).toBeNull();
  });

  it('随机池不会抽出 chainOnly（同池共存时）', () => {
    const rng = Rng.create(123);
    const res = advance(initial(), world, 50, ['chain_test'], 0, rng, { eventChance: 1, minGap: 0 });
    expect(res.pending).not.toBeNull();
    expect(res.pending!.def.chainOnly).not.toBe(true);
  });
});

describe('潮汐 tide 全上下文贯通（C-022 Task 3.2）', () => {
  const worldWithTide: World = { ...base, tide: { periodDays: 20 } };

  function atDay(day: number): GameState {
    return { ...createInitialState({ seed: 3, pathId: 'xiandao', daotuId: 'lianqi', startNode: base.startNode, now: 0 }), day };
  }

  it('任务 cond、节点/区域 unlock、帮助提示 cond 均按潮位判断', () => {
    const quest = {
      id: 'q_tide_test',
      title: '潮讯',
      summary: 's',
      cond: 'tide == 1',
      tasks: [{ id: 't', type: 'flag' as const, flag: 'never', count: 1, label: '等' }],
      rewards: [],
    };
    const wq: World = { ...worldWithTide, quests: [quest] };
    expect(syncQuests(atDay(0), wq.quests, { kind: 'none' }, wq).state.quests[quest.id]).toBeDefined();
    expect(syncQuests(atDay(12), wq.quests, { kind: 'none' }, wq).state.quests[quest.id]).toBeUndefined();

    const nodeId = Object.keys(base.map.nodes)[0]!;
    const wn: World = {
      ...worldWithTide,
      map: {
        ...base.map,
        nodes: {
          ...base.map.nodes,
          [nodeId]: { ...base.map.nodes[nodeId]!, unlock: 'tide == 0' },
        },
      },
    };
    expect(visibleNodes(wn, atDay(0)).has(nodeId)).toBe(false);
    expect(visibleNodes(wn, atDay(12)).has(nodeId)).toBe(true);

    const tip = {
      id: 'tip_tide',
      title: '潮起',
      text: '潮起时分',
      cond: 'tide == 1',
    };
    expect(tipVisible(tip, atDay(2), 20)).toBe(true);
    expect(tipVisible(tip, atDay(12), 20)).toBe(false);
    const wt: World = { ...worldWithTide, help: { categories: [], entries: [], tips: [tip] } };
    expect(activeTip(atDay(2), wt)?.id).toBe('tip_tide');
    expect(activeTip(atDay(12), wt)).toBeNull();
  });

  it('多回合冲突选项 cond 的 tide 在冲突结算中生效', () => {
    const conflictDef = ev({
      id: 'ev_tide_conflict',
      kind: 'conflict',
      text: '敌至{tide}',
      enemy: { name: '潮妖', hp: 10, intents: [{ label: '拍击', text: '拍击', threat: 'low', effects: [] }] },
      choices: [{ label: '趁退潮撤', cond: 'tide == 0' }],
    });
    const c0 = initialConflict(conflictDef)!;
    expect(() => resolveConflictChoice(atDay(0), conflictDef, c0, 0, Rng.create(1), worldWithTide)).toThrow();
    const res = resolveConflictChoice(atDay(12), conflictDef, c0, 0, Rng.create(1), worldWithTide);
    expect(res.state).toBeDefined();
  });
});
