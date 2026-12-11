import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { xiuweiNeed } from '../src/core/balance';
import { Rng } from '../src/core/rng';
import { advance, performAction, resolvePending, travelTo } from '../src/core/sim';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld();

function stateAt(node = 'node_gate'): GameState {
  return createInitialState({
    seed: 11,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: node,
    knownNodes: ['node_market'],
    now: 0,
  });
}

describe('行动与时间', () => {
  it('未知行动被拒绝', () => {
    expect(performAction(stateAt(), world, 'nope')).toEqual({ ok: false, reason: 'unknown-action' });
  });

  it('当前地点不提供的行动被拒绝', () => {
    expect(performAction(stateAt(), world, 'trade')).toEqual({
      ok: false,
      reason: 'not-available-here',
    });
  });

  it('气力不足被拒绝', () => {
    const state = stateAt();
    state.attrs.qili = 1;
    expect(performAction(state, world, 'seclude')).toEqual({ ok: false, reason: 'not-enough-qili' });
  });

  it('行动推进修仙日且气力不超过上限', () => {
    const state = stateAt();
    const result = performAction(state, world, 'visit');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.day).toBe(state.day + 3);
    expect(result.state.attrs.qili).toBeLessThanOrEqual(state.attrs.qiliMax);
  });

  it('修炼行动累积修为', () => {
    const state = { ...stateAt(), attrs: { ...stateAt().attrs, qili: 50 } };
    const result = performAction(state, world, 'seclude');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.xiuwei).toBeGreaterThan(0);
  });

  it('同一状态与同一行动结果可复现', () => {
    expect(performAction(stateAt(), world, 'visit')).toEqual(performAction(stateAt(), world, 'visit'));
  });

  it('不修改传入的状态', () => {
    const state = stateAt();
    const before = JSON.stringify(state);
    performAction(state, world, 'visit');
    expect(JSON.stringify(state)).toBe(before);
  });

  it('长时间跳跃一次行动最多触发三个事件', () => {
    const start = { ...stateAt(), attrs: { ...stateAt().attrs, qili: 50 } };
    const first = performAction(start, world, 'seclude_century');
    if (!first.ok) throw new Error('应成功');

    let current = first.state;
    let pending = first.pending;
    let events = 0;

    while (pending) {
      events += 1;
      const choice = pending.view.choices[0];
      if (!choice) break;
      const resolved = resolvePending(current, world, pending, choice.index);
      current = resolved.state;
      pending = resolved.pending;
    }

    expect(events).toBeLessThanOrEqual(3);
  });
});

describe('突破', () => {
  it('修为足够时小境自动突破并提高上限', () => {
    const state = { ...stateAt(), xiuwei: xiuweiNeed(0) + 5 };
    const result = advance(state, world, 1, [], 0, Rng.create(1));
    expect(result.state.realm).toBe(1);
    expect(result.state.xiuwei).toBe(5);
    expect(result.state.attrs.xianliMax).toBeGreaterThan(state.attrs.xianliMax);
  });

  it('大境之末修为封顶，不自动突破', () => {
    const state = { ...stateAt(), realm: 3, xiuwei: xiuweiNeed(3) + 100 };
    const result = advance(state, world, 1, [], 0, Rng.create(1));
    expect(result.state.realm).toBe(3);
    expect(result.state.xiuwei).toBe(xiuweiNeed(3));
  });
});

describe('事件暂停与继续', () => {
  const eventful = { ...world, eventChancePerDay: 1 };

  it('触发事件时暂停并记录剩余天数', () => {
    const result = advance(stateAt(), eventful, 5, ['sect_daily'], 0, Rng.create(5));
    expect(result.pending).not.toBeNull();
    expect(result.state.day).toBe(1);
    expect(result.pending?.remainingDays).toBe(4);
  });

  it('结算选项后继续推进剩余天数', () => {
    const first = advance(stateAt(), eventful, 5, ['sect_daily'], 0, Rng.create(5));
    const pending = first.pending;
    if (!pending) throw new Error('应触发事件');

    const choice = pending.view.choices[0];
    if (!choice) throw new Error('应有可选选项');

    const second = resolvePending(first.state, eventful, pending, choice.index);
    expect(second.state.day).toBeGreaterThan(first.state.day);
    expect(second.state.eventLog[pending.def.id]).toBeDefined();
  });
});

describe('旅行耗时', () => {
  it('按跳数消耗修仙日并更新位置', () => {
    const result = travelTo(stateAt(), { ...world, eventChancePerDay: 0 }, 'node_market');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.day).toBe(2);
    expect(result.state.location).toBe('node_market');
  });

  it('未知地点被拒绝', () => {
    expect(travelTo(stateAt(), world, 'node_village')).toEqual({ ok: false, reason: 'not-known' });
  });
});
