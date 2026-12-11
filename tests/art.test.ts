import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { artLevel, craft, gainArtExp, harvest, plant } from '../src/core/art';
import { createInstance, findItem } from '../src/core/item';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld();

function base(): GameState {
  return createInitialState({
    seed: 23,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: 'node_gate',
    now: 0,
  });
}

function withGrass(count: number): GameState {
  let state = base();
  for (let i = 0; i < count; i++) {
    state = createInstance(state, 'item_qi_grass', 'lower', []).state;
  }
  return state;
}

describe('炼丹', () => {
  it('材料不足时拒绝', () => {
    expect(craft(withGrass(1), world, 'rc_qi_pill')).toEqual({ ok: false, reason: 'missing-material' });
  });

  it('成功时消耗材料并产出丹药', () => {
    const state = withGrass(2);
    let result = craft(state, world, 'rc_qi_pill');
    for (let seed = 1; seed <= 40 && result.ok && !result.success; seed++) {
      result = craft({ ...withGrass(2), rng: { seed, streams: {} } }, world, 'rc_qi_pill');
    }

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.success).toBe(true);
    expect(result.item?.defId).toBe('item_qi_pill');
    expect(result.state.inventory.filter((item) => item.defId === 'item_qi_grass')).toHaveLength(0);
    expect(result.state.day).toBe(state.day + 3);
  });

  it('失败时消耗材料但不产出', () => {
    let result = craft(withGrass(2), world, 'rc_qi_pill');
    for (let seed = 1; seed <= 40 && result.ok && result.success; seed++) {
      result = craft({ ...withGrass(2), rng: { seed, streams: {} } }, world, 'rc_qi_pill');
    }

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.success).toBe(false);
    expect(result.item).toBeNull();
    expect(result.state.inventory).toHaveLength(0);
  });

  it('气力不足时拒绝', () => {
    const state = { ...withGrass(2), attrs: { ...withGrass(2).attrs, qili: 0 } };
    expect(craft(state, world, 'rc_qi_pill')).toEqual({ ok: false, reason: 'not-enough-qili' });
  });

  it('百艺经验累积后升级', () => {
    let state = base();
    for (let i = 0; i < 30; i++) state = gainArtExp(state, 'alchemy', 10, 10);
    expect(artLevel(state, 'alchemy')).toBeGreaterThan(1);
  });
});

describe('灵植', () => {
  it('播种占用空地并记录成熟日', () => {
    const result = plant(base(), world, 'crop_qi_grass');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.plots[0]).toEqual({ cropId: 'crop_qi_grass', readyDay: 30 });
  });

  it('播种消耗气力', () => {
    const start = base();
    const result = plant(start, world, 'crop_qi_grass');
    if (!result.ok) throw new Error('应可播种');
    expect(result.state.attrs.qili).toBe(start.attrs.qili - 2);
  });

  it('气力不足时不可播种', () => {
    const start = base();
    const state = { ...start, attrs: { ...start.attrs, qili: 1 } };
    expect(plant(state, world, 'crop_qi_grass')).toEqual({ ok: false, reason: 'not-enough-qili' });
  });

  it('未成熟时不可收获', () => {
    const planted = plant(base(), world, 'crop_qi_grass');
    if (!planted.ok) throw new Error('应可播种');
    expect(harvest(planted.state, world, 0)).toEqual({ ok: false, reason: 'not-mature' });
  });

  it('成熟后收获灵草并清空地块', () => {
    const planted = plant(base(), world, 'crop_qi_grass');
    if (!planted.ok) throw new Error('应可播种');

    const result = harvest({ ...planted.state, day: 30 }, world, 0);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.items.length).toBeGreaterThanOrEqual(2);
    expect(result.items.every((item) => item.defId === 'item_qi_grass')).toBe(true);
    expect(result.state.plots[0]).toEqual({ cropId: null, readyDay: 0 });
    expect(findItem(result.state, result.items[0]?.uid ?? '')).toBeDefined();
  });

  it('空地不可收获', () => {
    expect(harvest(base(), world, 0)).toEqual({ ok: false, reason: 'empty-plot' });
  });

  it('地块种满后拒绝播种', () => {
    let state = base();
    for (let i = 0; i < 3; i++) {
      const result = plant(state, world, 'crop_qi_grass');
      if (!result.ok) throw new Error('应可播种');
      state = result.state;
    }
    expect(plant(state, world, 'crop_qi_grass')).toEqual({ ok: false, reason: 'no-empty-plot' });
  });
});
