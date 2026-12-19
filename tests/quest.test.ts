import { describe, expect, it } from 'vitest';
import { QuestDefSchema, syncQuests, questView, type QuestDef } from '../src/core/quest';
import { createInitialState, type GameState } from '../src/core/state';

const defs: QuestDef[] = [
  {
    id: 'q_trial',
    title: '外门试炼',
    summary: '去后山看一眼。',
    tasks: [
      { id: 'reach', type: 'reach', node: 'node_backhill', count: 1, label: '前往后山' },
      { id: 'beast', type: 'event', event: 'ev_beast', count: 1, label: '遭遇妖兽' },
    ],
    rewards: [{ target: 'g.attrs.lingshi', op: 'add', value: 30 }],
  },
  {
    id: 'q_conditional',
    title: '境界任务',
    summary: '修到筑基。',
    cond: 'g.realm >= 4',
    tasks: [{ id: 'realm', type: 'realm', realm: 4, count: 1, label: '修至筑基初期' }],
    rewards: [],
  },
  {
    id: 'q_flag',
    title: '流言',
    summary: '打听流言。',
    tasks: [{ id: 'flag', type: 'flag', flag: 'heard_rumor', count: 1, label: '打听流言' }],
    rewards: [{ target: 'g.attrs.xinjing', 'op': 'add', value: 2 }],
  },
];

function base(): GameState {
  return createInitialState({
    seed: 5,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: 'node_gate',
    now: 0,
  });
}

describe('任务引擎', () => {
  it('条件满足的任务自动接受', () => {
    const result = syncQuests(base(), defs, { kind: 'none' });
    expect(Object.keys(result.state.quests).sort()).toEqual(['q_flag', 'q_trial']);
    expect(result.completed).toHaveLength(0);
  });

  it('旅行信号推进抵达类任务', () => {
    const accepted = syncQuests(base(), defs, { kind: 'none' }).state;
    const result = syncQuests(accepted, defs, { kind: 'travel', node: 'node_backhill' });
    expect(result.state.quests.q_trial?.progress.reach).toBe(1);
    expect(result.state.quests.q_trial?.status).toBe('active');
  });

  it('全部任务完成后发放奖励', () => {
    let state = syncQuests(base(), defs, { kind: 'none' }).state;
    state = syncQuests(state, defs, { kind: 'travel', node: 'node_backhill' }).state;

    const result = syncQuests(state, defs, { kind: 'event', eventId: 'ev_beast' });
    expect(result.completed.map((def) => def.id)).toEqual(['q_trial']);
    expect(result.state.quests.q_trial?.status).toBe('done');
    expect(result.state.attrs.lingshi).toBe(state.attrs.lingshi + 30);
    expect(result.rewards).toHaveLength(1);
  });

  it('已完成的任务不会重复发奖', () => {
    let state = syncQuests(base(), defs, { kind: 'none' }).state;
    state = syncQuests(state, defs, { kind: 'travel', node: 'node_backhill' }).state;
    state = syncQuests(state, defs, { kind: 'event', eventId: 'ev_beast' }).state;

    const again = syncQuests(state, defs, { kind: 'event', eventId: 'ev_beast' });
    expect(again.completed).toHaveLength(0);
    expect(again.state.attrs.lingshi).toBe(state.attrs.lingshi);
  });

  it('标记类任务读取当前状态', () => {
    const state = { ...base(), flags: { heard_rumor: 1 } };
    const result = syncQuests(state, defs, { kind: 'none' });
    expect(result.completed.map((def) => def.id)).toEqual(['q_flag']);
  });

  it('境界类任务在突破后完成', () => {
    const state = { ...base(), realm: 4 };
    const result = syncQuests(state, defs, { kind: 'none' });
    expect(result.completed.map((def) => def.id)).toEqual(['q_conditional']);
  });

  it('不修改传入的状态', () => {
    const state = base();
    const before = JSON.stringify(state);
    syncQuests(state, defs, { kind: 'none' });
    expect(JSON.stringify(state)).toBe(before);
  });

  it('任务视图反映进度', () => {
    const state = syncQuests(base(), defs, { kind: 'none' }).state;
    const view = questView(defs[0]!, state.quests.q_trial?.progress);
    expect(view.tasks.map((task) => task.done)).toEqual([false, false]);
  });

  it('没有 objectives 的任务在视图里是单组', () => {
    const view = questView(defs[0]!, {});
    expect(view.objectives).toHaveLength(1);
    expect(view.objectives[0]?.title).toBe('');
    expect(view.chapter).toBeNull();
  });

  it('任务可以挂章末钩子 id', () => {
    const def = QuestDefSchema.parse({
      id: 'q_hook',
      title: '钩',
      summary: '钩',
      hook: 'hk_test',
      tasks: [{ id: 't', type: 'flag', flag: 'x', count: 1, label: 'x' }],
      rewards: [],
    });
    expect(def.hook).toBe('hk_test');
  });

  it('已完成任务不会重复发奖', () => {
    const def: QuestDef = {
      id: 'q_once_reward',
      title: '一试',
      summary: '一试',
      tasks: [{ id: 't', type: 'flag', flag: 'done', count: 1, label: '完成' }],
      rewards: [{ target: 'g.attrs.lingshi', op: 'add', value: 50 }],
    };
    const start: GameState = {
      ...base(),
      flags: { done: 1 },
      quests: { q_once_reward: { status: 'done', progress: { t: 1 } } },
    };

    const result = syncQuests(start, [def], { kind: 'none' });
    expect(result.completed).toEqual([]);
    expect(result.state.attrs.lingshi).toBe(start.attrs.lingshi);
  });
});

/** 三环任务链：talk → craft + collect → collect */
const chain: QuestDef[] = [
  {
    id: 'q_c1',
    title: '一',
    summary: '一',
    chapter: 1,
    ring: 1,
    next: 'q_c2',
    tasks: [{ id: 'c1_talk', type: 'talk', npc: 'npc_a', count: 1, label: '与甲说话' }],
    rewards: [],
  },
  {
    id: 'q_c2',
    title: '二',
    summary: '二',
    chapter: 1,
    ring: 2,
    next: 'q_c3',
    objectives: [
      {
        id: 'prep',
        title: '备料',
        tasks: [{ id: 'c2_craft', type: 'craft', item: 'item_pill', count: 2, label: '炼两枚丹' }],
      },
      {
        id: 'gather',
        title: '取药',
        tasks: [{ id: 'c2_collect', type: 'collect', item: 'item_herb', count: 3, label: '备三株药' }],
      },
    ],
    rewards: [{ target: 'g.attrs.lingshi', op: 'add', value: 10 }],
  },
  {
    id: 'q_c3',
    title: '三',
    summary: '三',
    chapter: 1,
    ring: 3,
    tasks: [{ id: 'c3_collect', type: 'collect', item: 'item_pill', count: 2, label: '备两枚丹' }],
    rewards: [],
  },
];

function withItems(state: GameState, defId: string, count: number): GameState {
  const inventory = Array.from({ length: count }, (_, index) => ({
    uid: `${defId}_${index}`,
    defId,
    quality: 'lower' as const,
    affixes: [],
  }));
  return { ...state, inventory };
}

describe('任务链', () => {
  it('只自动接受链首任务', () => {
    const state = syncQuests(base(), chain, { kind: 'none' }).state;
    expect(Object.keys(state.quests)).toEqual(['q_c1']);
  });

  it('对话完成链首，同一批不解锁下一环', () => {
    let state = syncQuests(base(), chain, { kind: 'none' }).state;
    state = syncQuests(state, chain, { kind: 'talk', npc: 'npc_a' }).state;
    expect(state.quests.q_c1?.status).toBe('done');
    expect(state.quests.q_c2).toBeUndefined();

    state = syncQuests(state, chain, { kind: 'none' }).state;
    expect(state.quests.q_c2?.status).toBe('active');
  });

  it('炼丹与持有物品共同决定环内进度', () => {
    let state = syncQuests(base(), chain, { kind: 'none' }).state;
    state = syncQuests(state, chain, { kind: 'talk', npc: 'npc_a' }).state;
    state = syncQuests(state, chain, { kind: 'none' }).state;
    state = withItems(state, 'item_herb', 3);
    state = syncQuests(state, chain, { kind: 'none' }).state;
    expect(state.quests.q_c2?.progress).toMatchObject({ c2_craft: 0, c2_collect: 3 });

    state = syncQuests(state, chain, { kind: 'craft', item: 'item_pill' }).state;
    expect(state.quests.q_c2?.status).toBe('active');
    state = syncQuests(state, chain, { kind: 'craft', item: 'item_pill' }).state;
    expect(state.quests.q_c2?.status).toBe('done');

    /** 完成当批不发下一环，下一次同步才解锁 */
    expect(state.quests.q_c3).toBeUndefined();
    state = syncQuests(state, chain, { kind: 'none' }).state;
    expect(state.quests.q_c3?.status).toBe('active');
  });

  it('其他物品的炼制不推进 craft 任务', () => {
    let state = syncQuests(base(), chain, { kind: 'none' }).state;
    state = syncQuests(state, chain, { kind: 'talk', npc: 'npc_a' }).state;
    state = syncQuests(state, chain, { kind: 'none' }).state;
    state = syncQuests(state, chain, { kind: 'craft', item: 'item_other' }).state;
    expect(state.quests.q_c2?.progress.c2_craft ?? 0).toBe(0);
  });

  it('收集进度只增不减', () => {
    const state: GameState = {
      ...base(),
      quests: { q_c3: { status: 'active', progress: { c3_collect: 2 } } },
      inventory: [],
    };
    const result = syncQuests(state, chain, { kind: 'none' });
    expect(result.state.quests.q_c3?.progress.c3_collect).toBe(2);
  });

  it('任务视图按 objectives 分组并带章节', () => {
    const view = questView(chain[1]!, { c2_craft: 1, c2_collect: 3 });
    expect(view.chapter).toBe(1);
    expect(view.ring).toBe(2);
    expect(view.objectives.map((objective) => objective.title)).toEqual(['备料', '取药']);
    expect(view.objectives[0]?.tasks[0]).toMatchObject({ done: false, text: '1/2' });
    expect(view.objectives[1]?.tasks[0]?.done).toBe(true);
    expect(view.tasks).toHaveLength(2);
  });
});
