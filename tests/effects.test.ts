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

describe('早期境界的仙力伤害衰减', () => {
  it('练气期扣仙力减半', () => {
    const state = base();
    const outcome = applyEffects(state, [{ target: 'g.attrs.xianli', op: 'sub', value: 20 }], Rng.create(1));
    expect(state.attrs.xianli - outcome.state.attrs.xianli).toBe(10);
  });

  it('筑基期七五折，金丹后不再衰减', () => {
    const zhu = { ...base(), realm: 4 };
    const jin = { ...base(), realm: 8 };
    const effect: Effect = { target: 'g.attrs.xianli', op: 'sub', value: 20 };

    const zhuOut = applyEffects(zhu, [effect], Rng.create(1));
    const jinOut = applyEffects(jin, [effect], Rng.create(1));

    expect(zhu.attrs.xianli - zhuOut.state.attrs.xianli).toBe(15);
    expect(jin.attrs.xianli - jinOut.state.attrs.xianli).toBe(20);
  });

  it('按上限比例计算的伤害同样衰减', () => {
    const state = base();
    const outcome = applyEffects(
      state,
      [{ target: 'g.attrs.xianli', op: 'sub', value: 0.3, scale: 'max' }],
      Rng.create(1),
    );
    expect(state.attrs.xianli - outcome.state.attrs.xianli).toBe(15);
  });

  it('小数区间的上限比例伤害取浮点而非整数 1', () => {
    const state = base();
    for (let seed = 1; seed <= 20; seed++) {
      const outcome = applyEffects(
        state,
        [{ target: 'g.attrs.xianli', op: 'sub', value: { min: 0.1, max: 0.15 }, scale: 'max' }],
        Rng.create(seed),
      );
      const loss = state.attrs.xianli - outcome.state.attrs.xianli;
      /** 练气期衰减 0.5：0.1–0.15 × 100 × 0.5 = 5–7.5 */
      expect(loss).toBeGreaterThanOrEqual(5);
      expect(loss).toBeLessThanOrEqual(7.5);
    }
  });

  it('整数区间仍按整数抽取', () => {
    const state = base();
    const outcome = applyEffects(
      state,
      [{ target: 'g.xiuwei', op: 'add', value: { min: 60, max: 100 } }],
      Rng.create(3),
    );
    expect(Number.isInteger(outcome.state.xiuwei)).toBe(true);
    expect(outcome.state.xiuwei).toBeGreaterThanOrEqual(60);
    expect(outcome.state.xiuwei).toBeLessThanOrEqual(100);
  });

  it('其他属性的扣除不受影响', () => {
    const state = base();
    const outcome = applyEffects(state, [{ target: 'g.attrs.qili', op: 'sub', value: 5 }], Rng.create(1));
    expect(state.attrs.qili - outcome.state.attrs.qili).toBe(5);
  });
});
