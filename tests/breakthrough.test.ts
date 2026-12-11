import { describe, expect, it } from 'vitest';
import { xiuweiNeed } from '../src/core/balance';
import { attemptBreakthrough, breakthroughOdds } from '../src/core/breakthrough';
import { createInitialState, type GameState } from '../src/core/state';

function at(realm: number, xiuwei = xiuweiNeed(realm)): GameState {
  const state = createInitialState({
    seed: 13,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: 'node_gate',
    now: 0,
  });
  return { ...state, realm, xiuwei };
}

describe('大境突破', () => {
  it('未到本境圆满不可突破', () => {
    const odds = breakthroughOdds(at(2));
    expect(odds.eligible).toBe(false);
    expect(odds.reason).toBe('需先修至本境圆满');
  });

  it('修为未圆满不可突破', () => {
    const odds = breakthroughOdds(at(3, 10));
    expect(odds.eligible).toBe(false);
    expect(odds.reason).toBe('修为尚未圆满');
  });

  it('圆满且修为足够时可突破', () => {
    const odds = breakthroughOdds(at(3));
    expect(odds.eligible).toBe(true);
    expect(odds.chance).toBeGreaterThan(0);
    expect(odds.modifiers.map((modifier) => modifier.label)).toEqual(['境界基准', '心境', '心魔']);
  });

  it('心境越高成功率越高，心魔越重成功率越低', () => {
    const calm = breakthroughOdds({ ...at(3), attrs: { ...at(3).attrs, xinjing: 100, xinmo: 0 } });
    const troubled = breakthroughOdds({ ...at(3), attrs: { ...at(3).attrs, xinjing: 0, xinmo: 100 } });
    expect(calm.chance).toBeGreaterThan(troubled.chance);
  });

  it('成功率被限制在合理区间', () => {
    const best = breakthroughOdds({ ...at(3), attrs: { ...at(3).attrs, xinjing: 100, xinmo: 0 } });
    const worst = breakthroughOdds({ ...at(35), attrs: { ...at(35).attrs, xinjing: 0, xinmo: 100 } });
    expect(best.chance).toBeLessThanOrEqual(0.95);
    expect(worst.chance).toBeGreaterThanOrEqual(0.05);
  });

  it('不可突破时尝试会抛错', () => {
    expect(() => attemptBreakthrough(at(2))).toThrow();
  });

  it('成功时境界提升、上限提高并回满', () => {
    let state = at(3);
    for (let seed = 1; seed <= 200; seed++) {
      state = { ...at(3), rng: { seed, streams: {} } };
      const result = attemptBreakthrough(state);
      if (!result.success) continue;

      expect(result.state.realm).toBe(4);
      expect(result.state.attrs.xianliMax).toBeGreaterThan(state.attrs.xianliMax);
      expect(result.state.attrs.xianli).toBe(result.state.attrs.xianliMax);
      expect(result.deltas[0]).toEqual({ target: 'g.realm', before: 3, after: 4 });
      return;
    }
    throw new Error('200 个种子内应至少成功一次');
  });

  it('失败时损失修为与仙力并滋生心魔', () => {
    let state = at(3);
    for (let seed = 1; seed <= 200; seed++) {
      state = { ...at(3), rng: { seed, streams: {} } };
      const result = attemptBreakthrough(state);
      if (result.success) continue;

      expect(result.state.realm).toBe(3);
      expect(result.state.xiuwei).toBeLessThan(state.xiuwei);
      expect(result.state.attrs.xianli).toBeLessThan(state.attrs.xianli);
      expect(result.state.attrs.xinmo).toBe(state.attrs.xinmo + 15);
      return;
    }
    throw new Error('200 个种子内应至少失败一次');
  });

  it('相同状态与种子结果可复现', () => {
    const state = at(3);
    expect(attemptBreakthrough(state)).toEqual(attemptBreakthrough(state));
  });

  it('不修改传入的状态', () => {
    const state = at(3);
    const before = JSON.stringify(state);
    attemptBreakthrough(state);
    expect(JSON.stringify(state)).toBe(before);
  });
});
