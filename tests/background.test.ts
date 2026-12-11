import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { accumulateDays, backgroundDays, maxSpeedFor, offlineDays } from '../src/core/clock';
import { decodeSave, encodeSave } from '../src/core/save';
import { advanceBackground, resolvePending } from '../src/core/sim';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld();
const quiet = { ...world, eventChancePerDay: 0, backgroundEventChancePerDay: 0 };

function initial(seed: number): GameState {
  return createInitialState({
    seed,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: world.startNode,
    knownNodes: ['node_market'],
    now: 0,
  });
}

function saveRoundTrip(state: GameState): GameState {
  const result = decodeSave(encodeSave(state, 12345));
  if (!result.ok) throw new Error(`存档往返失败：${result.reason}`);
  return result.state;
}

describe('小数日累积', () => {
  it('余数保留，只推进完整修仙日', () => {
    expect(accumulateDays(0, 0.25)).toEqual({ wholeDays: 0, carry: 0.25 });
    expect(accumulateDays(0.25, 0.25)).toEqual({ wholeDays: 0, carry: 0.5 });
    expect(accumulateDays(0.75, 0.25)).toEqual({ wholeDays: 1, carry: 0 });

    const mixed = accumulateDays(0.9, 2.2);
    expect(mixed.wholeDays).toBe(3);
    expect(mixed.carry).toBeCloseTo(0.1, 10);
  });

  it('不会因高频小数调用而加速世界时间', () => {
    const state = initial(3);
    let current = state;
    for (let i = 0; i < 100; i++) {
      current = advanceBackground(current, quiet, backgroundDays(0.1, 1)).state;
    }
    expect(current.day).toBe(state.day + 2);
  });
});

describe('背景时钟一致性', () => {
  it('60 次 1 秒推进与一次 60 秒推进结果一致', () => {
    const state = initial(5);

    let chunked = state;
    for (let i = 0; i < 60; i++) {
      chunked = advanceBackground(chunked, quiet, backgroundDays(1, 1)).state;
    }

    const whole = advanceBackground(state, quiet, backgroundDays(60, 1)).state;
    expect(chunked).toEqual(whole);
  });

  it('不同帧率分块结果一致', () => {
    const state = initial(6);

    const coarse = advanceBackground(state, quiet, backgroundDays(4, 1)).state;
    let fine = state;
    for (let i = 0; i < 16; i++) {
      fine = advanceBackground(fine, quiet, backgroundDays(0.25, 1)).state;
    }
    let mixed = state;
    for (const seconds of [1, 0.5, 2, 0.5]) {
      mixed = advanceBackground(mixed, quiet, backgroundDays(seconds, 1)).state;
    }

    expect(fine).toEqual(coarse);
    expect(mixed).toEqual(coarse);
  });

  it('在线分块与离线整批补算结果一致', () => {
    const state = initial(7);

    let online = state;
    for (let i = 0; i < 120; i++) {
      online = advanceBackground(online, quiet, backgroundDays(1, 1)).state;
    }

    const offline = advanceBackground(state, quiet, offlineDays(120)).state;
    expect(online).toEqual(offline);
  });

  it('离线补算不触发需决策的事件', () => {
    const noisy = { ...world, backgroundEventChancePerDay: 1, backgroundEventGapDays: 0, eventMinGapDays: 0 };
    const state = initial(8);
    const result = advanceBackground(state, noisy, 360, false);
    expect(result.pending).toBeNull();
    expect(result.state.day).toBe(state.day + 360);
  });

  it('在线背景推进可以触发事件并暂停', () => {
    const noisy = { ...world, backgroundEventChancePerDay: 1, backgroundEventGapDays: 0, eventMinGapDays: 0 };
    const state = initial(8);
    const result = advanceBackground(state, noisy, 30, true);
    expect(result.pending).not.toBeNull();
  });

  it('待决事件暂停时余数不丢失', () => {
    const eventful = {
      ...world,
      eventChancePerDay: 1,
      backgroundEventChancePerDay: 1,
      eventMinGapDays: 0,
    };
    let state = initial(9);
    let pending = null;

    for (let i = 0; i < 100 && !pending; i++) {
      const result = advanceBackground(state, eventful, backgroundDays(1.3, 1));
      state = result.state;
      pending = result.pending;
    }

    expect(pending).not.toBeNull();
    const carryAtPause = state.timeCarry;
    expect(carryAtPause).toBeGreaterThan(0);

    const choice = pending?.view.choices[0];
    if (!pending || !choice) throw new Error('应触发事件且有选项');

    const resolved = resolvePending(state, eventful, pending, choice.index);
    expect(resolved.state.timeCarry).toBe(carryAtPause);
  });

  it('存档恢复后余数可继续累积', () => {
    const state = initial(11);
    const advanced = advanceBackground(state, quiet, backgroundDays(1.3, 1)).state;
    expect(advanced.timeCarry).toBeCloseTo(0.325, 10);

    const restored = saveRoundTrip(advanced);
    expect(restored.timeCarry).toBeCloseTo(0.325, 10);

    const continued = advanceBackground(restored, quiet, backgroundDays(1.3, 1)).state;
    const direct = advanceBackground(advanced, quiet, backgroundDays(1.3, 1)).state;

    expect(continued).toEqual({ ...direct, savedAt: restored.savedAt });
  });
});

describe('常驻行动', () => {
  it('设置常驻行动后挂机产出修为', () => {
    const state = { ...initial(21), persistentAction: 'seclude' };
    const result = advanceBackground(state, quiet, 360, false);
    expect(result.state.xiuwei).toBeGreaterThan(0);
  });

  it('未设置常驻行动时挂机不产出修为', () => {
    const result = advanceBackground(initial(21), quiet, 360, false);
    expect(result.state.xiuwei).toBe(0);
  });

  it('常驻行动不消耗气力', () => {
    const start = initial(21);
    const state = { ...start, persistentAction: 'seclude', attrs: { ...start.attrs, qili: 10 } };
    const result = advanceBackground(state, quiet, 30, false);
    expect(result.state.attrs.qili).toBeGreaterThanOrEqual(10);
  });

  it('当前地点不提供的常驻行动不生效', () => {
    const state = { ...initial(21), persistentAction: 'gather' };
    const result = advanceBackground(state, quiet, 360, false);
    expect(result.state.xiuwei).toBe(0);
  });
});

describe('倍速解锁', () => {
  it('随境界开放更高倍速', () => {
    expect(maxSpeedFor(0)).toBe(1);
    expect(maxSpeedFor(3)).toBe(1);
    expect(maxSpeedFor(4)).toBe(4);
    expect(maxSpeedFor(7)).toBe(4);
    expect(maxSpeedFor(8)).toBe(16);
    expect(maxSpeedFor(39)).toBe(16);
  });
});
