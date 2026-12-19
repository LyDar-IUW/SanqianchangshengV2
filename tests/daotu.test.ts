import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { craftChance } from '../src/core/art';
import { canSwitchDaotu, switchDaotu } from '../src/core/daotu';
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

  it('药性缓解按道途 traits 生效', () => {
    expect(medicineTolerance(2, 0.2)).toBeGreaterThan(medicineTolerance(2));
    expect(medicineTolerance(2, 0)).toBe(medicineTolerance(2));
  });

  it('成丹率可用 traits.craftSuccess 单独加成', () => {
    const recipe = world.recipes[0]!;
    const boosted = {
      ...world,
      daotu: world.daotu.map((def) => (def.id === 'lianqi' ? { ...def, traits: { craftSuccess: 0.1 } } : def)),
    };
    expect(craftChance(base(), boosted, recipe)).toBeGreaterThan(craftChance(base(), world, recipe));
  });
});

describe('改修道途', () => {
  it('只在通过条件时放行', () => {
    const fresh = base('lianqi');
    expect(canSwitchDaotu(fresh, world, 'lianqi')).toBe('same-daotu');
    expect(canSwitchDaotu(fresh, world, 'nope')).toBe('unknown-daotu');
    expect(canSwitchDaotu({ ...fresh, realm: 1 }, world, 'dandu')).toBe('not-initial-realm');
    expect(canSwitchDaotu({ ...fresh, daotuSwitchRealm: 0 }, world, 'dandu')).toBe('already-switched');
    expect(canSwitchDaotu(fresh, world, 'dandu')).toBeNull();
  });

  it('改修付出修为、仙力与心境代价，并记录本大境已用', () => {
    const before = base('lianqi');
    const result = switchDaotu(before, world, 'dandu');
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.state.daotuId).toBe('dandu');
    expect(result.state.daotuSwitchRealm).toBe(before.realm);
    expect(result.state.xiuwei).toBe(0);
    expect(result.state.attrs.xinjing).toBe(Math.max(0, before.attrs.xinjing - 10));
    expect(result.state.attrs.xianli).toBeLessThan(before.attrs.xianli);
    expect(before.daotuId).toBe('lianqi');
  });

  it('同一大境只能改一次，进入下一个大境后可再改', () => {
    const first = switchDaotu(base('lianqi'), world, 'dandu');
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    expect(canSwitchDaotu(first.state, world, 'lianqi')).toBe('already-switched');

    const nextBigRealm: GameState = { ...first.state, realm: 4, xiuwei: 0 };
    expect(canSwitchDaotu(nextBigRealm, world, 'lianqi')).toBeNull();
    expect(switchDaotu(nextBigRealm, world, 'lianqi').ok).toBe(true);
  });

  it('仙力不会被改修扣到 0', () => {
    const fragile: GameState = { ...base('lianqi'), attrs: { ...base().attrs, xianli: 5 } };
    const result = switchDaotu(fragile, world, 'dandu');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.attrs.xianli).toBeGreaterThan(0);
  });
});

describe('丹毒与突破', () => {
  it('丹毒会压低突破成功率，炼丹道途积毒更慢', () => {
    const clean: GameState = { ...base('lianqi'), realm: 3, xiuwei: 1e9 };
    const poisoned: GameState = { ...clean, dandu: 50 };

    const cleanOdds = breakthroughOdds(clean, world);
    const poisonedOdds = breakthroughOdds(poisoned, world);
    expect(cleanOdds.eligible).toBe(true);
    expect(poisonedOdds.chance).toBeLessThan(cleanOdds.chance);
    expect(poisonedOdds.modifiers.some((modifier) => modifier.label === '丹毒')).toBe(true);

    expect(danduGain(2, 'dandu')).toBeLessThan(danduGain(2, 'lianqi'));
  });
});
