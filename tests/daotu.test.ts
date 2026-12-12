import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { DANDU_MAX, danduGain, medicineTolerance } from '../src/core/dandu';
import { attemptBreakthrough, breakthroughOdds } from '../src/core/breakthrough';
import { collectModifiers, createInstance, useItem } from '../src/core/item';
import { Rng } from '../src/core/rng';
import { advance } from '../src/core/sim';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld();

function base(daotuId = 'lianqi'): GameState {
  return createInitialState({
    seed: 20261211,
    pathId: world.pathId,
    daotuId,
    startNode: world.startNode,
    knownNodes: [],
    now: 0,
  });
}

/** 塞一枚指定品质的丹药并服用 */
function takePill(state: GameState, defId: string, quality: 'lower' | 'upper' = 'lower') {
  const created = createInstance(state, defId, quality, []);
  return { state: created.state, uid: created.item.uid };
}

describe('道途', () => {
  it('切换到炼丹道途后修正器生效', () => {
    const lianqi = collectModifiers(base('lianqi'), world);
    const dandu = collectModifiers(base('dandu'), world);

    expect(lianqi.cultivation).toBeGreaterThan(0);
    expect(dandu.yield).toBeGreaterThan(lianqi.yield);
    expect(dandu.breakthrough).toBeLessThan(lianqi.breakthrough);
  });

  it('服丹累积丹毒，炼丹道途只积一半', () => {
    const plain = takePill(base('lianqi'), 'item_qi_pill');
    const plainUsed = useItem(plain.state, world, plain.uid, Rng.create(1));
    expect(plainUsed.ok).toBe(true);
    if (!plainUsed.ok) return;
    expect(plainUsed.state.dandu).toBe(danduGain(0, 'lianqi'));

    const dao = takePill(base('dandu'), 'item_qi_pill');
    const daoUsed = useItem(dao.state, world, dao.uid, Rng.create(1));
    expect(daoUsed.ok).toBe(true);
    if (!daoUsed.ok) return;
    expect(daoUsed.state.dandu).toBe(danduGain(0, 'dandu'));
    expect(danduGain(0, 'dandu')).toBeLessThan(danduGain(0, 'lianqi'));
  });

  it('丹毒随时间化解', () => {
    const state: GameState = { ...base(), dandu: 10 };
    const result = advance(state, world, 4, [], 0, Rng.create(1), { eventChance: 0 });
    expect(result.state.dandu).toBe(6);
  });

  it('丹毒压低突破成功率', () => {
    const clean: GameState = {
      ...base(),
      realm: 3,
      xiuwei: 1_000_000,
    };
    const poisoned: GameState = { ...clean, dandu: 80 };

    expect(breakthroughOdds(clean, world).chance).toBeGreaterThan(
      breakthroughOdds(poisoned, world).chance,
    );

    const labels = breakthroughOdds(poisoned, world).modifiers.map((modifier) => modifier.label);
    expect(labels).toContain('丹毒');
  });

  it('丹毒不影响低风险动作的判定结果可复现性', () => {
    const poisoned: GameState = { ...base(), realm: 3, xiuwei: 1_000_000, dandu: 50 };
    const a = attemptBreakthrough(poisoned, world);
    const b = attemptBreakthrough(poisoned, world);
    expect(a.success).toBe(b.success);
  });

  it('同一丹药连服效果递减', () => {
    const first = takePill(base(), 'item_qi_pill');
    const used1 = useItem(first.state, world, first.uid, Rng.create(7));
    expect(used1.ok).toBe(true);
    if (!used1.ok) return;

    const second = takePill(used1.state, 'item_qi_pill');
    const used2 = useItem(second.state, world, second.uid, Rng.create(7));
    expect(used2.ok).toBe(true);
    if (!used2.ok) return;

    const gained1 = used1.state.xiuwei - first.state.xiuwei;
    const gained2 = used2.state.xiuwei - second.state.xiuwei;
    expect(gained2).toBeLessThan(gained1);
    expect(used2.state.pillStreak.count).toBe(2);
  });

  it('药性系数有下限，丹毒不越过上限', () => {
    expect(medicineTolerance(0)).toBe(1);
    expect(medicineTolerance(20)).toBeGreaterThanOrEqual(0.4);

    const state: GameState = { ...base(), dandu: DANDU_MAX - 1 };
    const pill = takePill(state, 'item_qi_pill');
    const used = useItem(pill.state, world, pill.uid, Rng.create(1));
    expect(used.ok).toBe(true);
    if (!used.ok) return;
    expect(used.state.dandu).toBe(DANDU_MAX);
  });
});
