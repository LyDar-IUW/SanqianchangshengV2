import { describe, expect, it } from 'vitest';
import { applyEffects, type Effect } from '../src/core/effects';
import { Rng } from '../src/core/rng';
import { createInitialState } from '../src/core/state';

function base() {
  return createInitialState({
    seed: 7,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: 'node_gate',
    now: 0,
  });
}

describe('结构化效果', () => {
  it('固定值增减', () => {
    const state = base();
    const outcome = applyEffects(state, [{ target: 'g.attrs.lingshi', op: 'add', value: 15 }], Rng.create(1));
    expect(outcome.state.attrs.lingshi).toBe(state.attrs.lingshi + 15);
    expect(outcome.deltas).toEqual([
      { target: 'g.attrs.lingshi', before: state.attrs.lingshi, after: state.attrs.lingshi + 15 },
    ]);
  });

  it('区间取值落在范围内', () => {
    const state = base();
    const effect: Effect = { target: 'g.attrs.lingshi', op: 'add', value: { min: 5, max: 9 } };
    for (let seed = 1; seed <= 20; seed++) {
      const outcome = applyEffects(state, [effect], Rng.create(seed));
      const gained = outcome.state.attrs.lingshi - state.attrs.lingshi;
      expect(gained).toBeGreaterThanOrEqual(5);
      expect(gained).toBeLessThanOrEqual(9);
    }
  });

  it('属性受上下界约束', () => {
    const state = base();
    const outcome = applyEffects(
      state,
      [
        { target: 'g.attrs.xianli', op: 'add', value: 9999 },
        { target: 'g.attrs.xinjing', op: 'sub', value: 9999 },
      ],
      Rng.create(1),
    );
    expect(outcome.state.attrs.xianli).toBe(state.attrs.xianliMax);
    expect(outcome.state.attrs.xinjing).toBe(0);
  });

  it('标记可读写', () => {
    const state = base();
    const outcome = applyEffects(
      state,
      [
        { target: 'flag.met_smith', op: 'set', value: 1 },
        { target: 'flag.count', op: 'add', value: 3 },
      ],
      Rng.create(1),
    );
    expect(outcome.state.flags.met_smith).toBe(1);
    expect(outcome.state.flags.count).toBe(3);
  });

  it('按 order 排序执行', () => {
    const state = base();
    const outcome = applyEffects(
      state,
      [
        { target: 'flag.step', op: 'set', value: 2, order: 2 },
        { target: 'flag.step', op: 'set', value: 1, order: 1 },
      ],
      Rng.create(1),
    );
    expect(outcome.state.flags.step).toBe(2);
  });

  it('概率为 0 时不生效', () => {
    const state = base();
    const outcome = applyEffects(
      state,
      [{ target: 'g.attrs.lingshi', op: 'add', value: 100, chance: 0 }],
      Rng.create(1),
    );
    expect(outcome.state.attrs.lingshi).toBe(state.attrs.lingshi);
    expect(outcome.deltas).toHaveLength(0);
  });

  it('未知目标记入 skipped', () => {
    const state = base();
    const outcome = applyEffects(state, [{ target: 'g.unknown', op: 'add', value: 1 }], Rng.create(1));
    expect(outcome.skipped).toEqual(['g.unknown']);
  });

  it('onFail 为 abort 时中止后续效果', () => {
    const state = base();
    const outcome = applyEffects(
      state,
      [
        { target: 'g.unknown', op: 'add', value: 1, onFail: 'abort' },
        { target: 'g.attrs.lingshi', op: 'add', value: 50 },
      ],
      Rng.create(1),
    );
    expect(outcome.state.attrs.lingshi).toBe(state.attrs.lingshi);
  });

  it('不修改传入的状态', () => {
    const state = base();
    const before = JSON.stringify(state);
    applyEffects(state, [{ target: 'g.attrs.lingshi', op: 'add', value: 10 }], Rng.create(1));
    expect(JSON.stringify(state)).toBe(before);
  });
});
