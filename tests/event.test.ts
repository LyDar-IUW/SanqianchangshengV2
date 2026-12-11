import { describe, expect, it } from 'vitest';
import {
  isEventAvailable,
  presentEvent,
  resolveChoice,
  selectEvent,
  type EventDef,
} from '../src/core/event';
import { Rng } from '../src/core/rng';
import { createInitialState } from '../src/core/state';

function baseState() {
  return createInitialState({
    seed: 3,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: 'node_gate',
    now: 0,
  });
}

const events: EventDef[] = [
  {
    id: 'a',
    kind: 'event',
    title: '甲',
    pools: ['p1'],
    weight: 10,
    text: '发生在{place}的事',
    choices: [{ label: '应下', effects: [{ target: 'g.attrs.lingshi', op: 'add', value: 5 }] }],
  },
  { id: 'b', kind: 'event', title: '乙', pools: ['p1'], weight: 1, once: true, text: '乙', choices: [{ label: '好' }] },
  { id: 'c', kind: 'event', title: '丙', pools: ['p2'], weight: 5, cooldown: 30, text: '丙', choices: [{ label: '好' }] },
  {
    id: 'd',
    kind: 'event',
    title: '丁',
    pools: ['p1'],
    weight: 5,
    cond: 'g.realm >= 3',
    text: '丁',
    choices: [
      { label: '可选', cond: 'g.attrs.lingshi >= 10' },
      { label: '总是可选' },
    ],
  },
];

describe('事件引擎', () => {
  it('只从给定事件池中抽取', () => {
    const state = baseState();
    for (let seed = 1; seed <= 30; seed++) {
      const picked = selectEvent(state, events, ['p2'], Rng.create(seed));
      expect(picked?.id).toBe('c');
    }
  });

  it('一次性事件不重复', () => {
    const state = baseState();
    const first = selectEvent(state, events, ['p1'], Rng.create(1));
    expect(first).not.toBeNull();

    const triggered = { ...state, eventLog: { b: 0 } };
    expect(isEventAvailable(triggered, events[1]!)).toBe(false);
  });

  it('冷却期内不重复', () => {
    const state = { ...baseState(), eventLog: { c: 10 } };
    expect(isEventAvailable(state, events[2]!)).toBe(false);

    const later = { ...baseState(), day: 100, eventLog: { c: 10 } };
    expect(isEventAvailable(later, events[2]!)).toBe(true);
  });

  it('条件不满足时不参与抽取', () => {
    const state = baseState();
    expect(isEventAvailable(state, events[3]!)).toBe(false);
    expect(isEventAvailable({ ...state, realm: 5 }, events[3]!)).toBe(true);
  });

  it('展示时替换地名并过滤不可选选项', () => {
    const base = baseState();
    const state = { ...base, realm: 5, attrs: { ...base.attrs, lingshi: 5 } };
    const view = presentEvent(state, events[3]!, '青云山门');
    expect(view.choices.map((choice) => choice.label)).toEqual(['总是可选']);

    const viewA = presentEvent(state, events[0]!, '青云山门');
    expect(viewA.text).toBe('发生在青云山门的事');
  });

  it('结算选项应用效果并记录触发日', () => {
    const state = baseState();
    const resolved = resolveChoice(state, events[0]!, 0, Rng.create(1));
    expect(resolved.state.attrs.lingshi).toBe(state.attrs.lingshi + 5);
    expect(resolved.state.eventLog.a).toBe(state.day);
    expect(resolved.deltas).toHaveLength(1);
  });

  it('不可选选项不能结算', () => {
    const base = baseState();
    const state = { ...base, realm: 5, attrs: { ...base.attrs, lingshi: 5 } };
    expect(() => resolveChoice(state, events[3]!, 0, Rng.create(1))).toThrow();
  });

  it('不存在的选项不能结算', () => {
    expect(() => resolveChoice(baseState(), events[0]!, 9, Rng.create(1))).toThrow();
  });
});
