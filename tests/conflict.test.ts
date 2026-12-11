import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import {
  checkChance,
  checkModifier,
  presentEvent,
  resolveChoice,
  type EventDef,
} from '../src/core/event';
import { Rng } from '../src/core/rng';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld();

const conflict = world.events.find((def) => def.id === 'cf_beast_ambush');
if (!conflict) throw new Error('缺少冲突内容 cf_beast_ambush');

const strategy: EventDef = {
  id: 'test_conflict',
  kind: 'conflict',
  title: '测试冲突',
  pools: ['test'],
  weight: 1,
  text: '测试',
  choices: [
    {
      label: '强攻',
      check: { attr: 'xianli', dc: 50 },
      cost: [{ target: 'g.attrs.qili', 'op': 'sub', value: 3 }],
      success: [{ target: 'g.attrs.lingshi', op: 'add', value: 10 }],
      failure: [{ target: 'g.attrs.xianli', op: 'sub', value: 10 }],
    },
    { label: '退让', effects: [{ target: 'g.attrs.xinjing', op: 'sub', value: 1 }] },
    { label: '秘法', cond: 'art.alchemy >= 2', effects: [] },
  ],
};

function base(): GameState {
  return createInitialState({
    seed: 29,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: 'node_gate',
    now: 0,
  });
}

function withSeed(seed: number): GameState {
  return { ...base(), rng: { seed, streams: {} } };
}

describe('检定', () => {
  it('属性修正按当前值占上限的比例换算为 0–40', () => {
    const start = base();
    const full = { ...start, attrs: { ...start.attrs, xianli: start.attrs.xianliMax } };
    expect(checkModifier(full, 'xianli')).toBe(40);

    const half = { ...start, attrs: { ...start.attrs, xianli: start.attrs.xianliMax / 2 } };
    expect(checkModifier(half, 'xianli')).toBe(20);

    const empty = { ...start, attrs: { ...start.attrs, xianli: 0 } };
    expect(checkModifier(empty, 'xianli')).toBe(0);
  });

  it('成功率随修正与难度变化', () => {
    const state = base();
    const easy = checkChance(state, { attr: 'xianli', dc: 30 });
    const hard = checkChance(state, { attr: 'xianli', dc: 90 });
    expect(easy).toBeGreaterThan(hard);
    expect(easy).toBeLessThanOrEqual(1);
    expect(hard).toBeGreaterThanOrEqual(0);
  });

  it('展示时给出检定预览与冲突类型', () => {
    const view = presentEvent(base(), conflict, '后山');
    expect(view.kind).toBe('conflict');
    expect(view.text).toContain('后山');

    const first = view.choices[0];
    expect(first?.check).not.toBeNull();
    expect(first?.check?.dc).toBe(55);
    expect(first?.check?.chance).toBeGreaterThan(0);
  });

  it('条件不满足的策略不出现在选项中', () => {
    const view = presentEvent(base(), strategy, '测试');
    expect(view.choices.map((choice) => choice.label)).toEqual(['强攻', '退让']);

    const skilled = { ...base(), arts: { alchemy: { level: 2, exp: 0 } } };
    expect(presentEvent(skilled, strategy, '测试').choices).toHaveLength(3);
  });
});

describe('冲突结算', () => {
  it('成功时走成功分支并支付代价', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const state = withSeed(seed);
      const result = resolveChoice(state, strategy, 0, Rng.create(seed));
      if (!result.check?.success) continue;

      expect(result.state.attrs.lingshi).toBe(state.attrs.lingshi + 10);
      expect(result.state.attrs.qili).toBeLessThan(state.attrs.qili);
      expect(result.check.roll + result.check.modifier).toBeGreaterThanOrEqual(result.check.dc);
      return;
    }
    throw new Error('200 个种子内应至少成功一次');
  });

  it('失败时走失败分支并支付代价', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const state = withSeed(seed);
      const result = resolveChoice(state, strategy, 0, Rng.create(seed));
      if (result.check?.success !== false) continue;

      expect(result.state.attrs.xianli).toBeLessThan(state.attrs.xianli);
      expect(result.state.attrs.qili).toBeLessThan(state.attrs.qili);
      expect(result.state.attrs.lingshi).toBe(state.attrs.lingshi);
      return;
    }
    throw new Error('200 个种子内应至少失败一次');
  });

  it('无检定的策略直接生效', () => {
    const state = base();
    const result = resolveChoice(state, strategy, 1, Rng.create(1));
    expect(result.check).toBeNull();
    expect(result.state.attrs.xinjing).toBe(state.attrs.xinjing - 1);
  });

  it('相同状态与种子结果可复现', () => {
    const state = base();
    expect(resolveChoice(state, strategy, 0, Rng.create(7))).toEqual(
      resolveChoice(state, strategy, 0, Rng.create(7)),
    );
  });

  it('不可选策略不能结算', () => {
    expect(() => resolveChoice(base(), strategy, 2, Rng.create(1))).toThrow();
  });

  it('冲突内容已载入事件池', () => {
    const ids = world.events.map((def) => def.id);
    expect(ids).toContain('cf_beast_ambush');
    expect(ids).toContain('cf_ruin_ward');
    expect(ids).toContain('cf_road_robber');
  });
});
