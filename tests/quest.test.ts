import { describe, expect, it } from 'vitest';
import { syncQuests, questView, type QuestDef } from '../src/core/quest';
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
});
