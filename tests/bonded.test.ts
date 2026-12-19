import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { craft } from '../src/core/art';
import {
  BOND_NURTURE,
  BOND_TRANSFER_COST,
  bindArtifact,
  bondedBonus,
  bondedSteps,
  gainNurture,
  nurtureCap,
  supportsBond,
} from '../src/core/bonded';
import { switchDaotu } from '../src/core/daotu';
import { collectModifiers, createInstance, removeItem } from '../src/core/item';
import { reforge } from '../src/core/reforge';
import { decodeSave, encodeSave } from '../src/core/save';
import { sellItem } from '../src/core/shop';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld();
const MARKET = 'node_market';

function base(daotuId = 'qihun'): GameState {
  const state = createInitialState({
    seed: 20261219,
    pathId: world.pathId,
    daotuId,
    startNode: MARKET,
    knownNodes: [],
    initial: { lingshi: 1000 },
    now: 0,
  });
  return { ...state, attrs: { ...state.attrs, qili: 30 } };
}

function withWeapon(
  state: GameState,
  defId = 'item_qingfeng_sword',
  quality: 'lower' | 'middle' | 'upper' | 'supreme' | 'immortal' = 'upper',
) {
  return createInstance(state, defId, quality, []);
}

function withMaterial(state: GameState, defId: string, count: number): GameState {
  let next = state;
  for (let i = 0; i < count; i++) next = createInstance(next, defId, 'lower', []).state;
  return next;
}

function bind(state: GameState, uid: string): GameState {
  const result = bindArtifact(state, world, uid);
  if (!result.ok) throw new Error(`绑定失败：${result.reason}`);
  return result.state;
}

describe('本命法器（C-017 / 器魂）', () => {
  it('数值规则：上限按大境、5 点一档、最多 12 档', () => {
    expect(nurtureCap(0)).toBe(10);
    expect(nurtureCap(3)).toBe(10);
    expect(nurtureCap(4)).toBe(20);
    expect(nurtureCap(36)).toBe(100);
    expect(bondedSteps(0)).toBe(0);
    expect(bondedSteps(4)).toBe(0);
    expect(bondedSteps(5)).toBe(1);
    expect(bondedSteps(100)).toBe(12);
    expect(bondedBonus(10)).toEqual({ steps: 2, cultivation: 0.01, breakthrough: 0.004 });
  });

  it('仅器魂道途可祭炼仙器，首次绑定免费', () => {
    expect(supportsBond(base('lianqi'), world)).toBe(false);
    expect(supportsBond(base('qihun'), world)).toBe(true);

    const lianqi = withWeapon(base('lianqi'));
    expect(bindArtifact(lianqi.state, world, lianqi.item.uid)).toEqual({
      ok: false,
      reason: 'no-trait',
    });

    const qihun = withWeapon(base('qihun'));
    expect(bindArtifact(qihun.state, world, 'missing')).toEqual({ ok: false, reason: 'not-found' });

    const ore = withMaterial(qihun.state, 'item_iron_ore', 1);
    expect(bindArtifact(ore, world, ore.inventory[ore.inventory.length - 1]!.uid)).toEqual({
      ok: false,
      reason: 'not-weapon',
    });

    const first = bindArtifact(qihun.state, world, qihun.item.uid);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.transferred).toBe(false);
    expect(first.state.bonded).toEqual({ uid: qihun.item.uid, nurture: 0 });
    expect(first.state.attrs.lingshi).toBe(qihun.state.attrs.lingshi);
    expect(first.state.attrs.qili).toBe(qihun.state.attrs.qili);
    expect(first.state.day).toBe(qihun.state.day);
    expect(bindArtifact(first.state, world, qihun.item.uid)).toEqual({
      ok: false,
      reason: 'same-bonded',
    });
  });

  it('本命法器按蕴养提供可成长修正，受境界上限约束且离途失效', () => {
    const created = withWeapon(base('qihun'));
    const uid = created.item.uid;
    const plain = collectModifiers(created.state, world);
    const withBond = (nurture: number, realm = 0) => {
      const state: GameState = {
        ...created.state,
        realm,
        bonded: { uid, nurture },
      };
      return collectModifiers(state, world);
    };

    const bond10 = withBond(10);
    expect(bond10.cultivation - plain.cultivation).toBeCloseTo(0.01, 5);
    expect(bond10.breakthrough - plain.breakthrough).toBeCloseTo(0.004, 5);

    /** 炼气上限 10：即使记录超过上限也只按 10 折算 */
    expect(withBond(50).cultivation - plain.cultivation).toBeCloseTo(0.01, 5);
    /** 进入下一大境上限 20：10 档收益随之上调 */
    const bond20 = withBond(20, 4);
    const plainRealm4 = collectModifiers({ ...created.state, realm: 4 }, world);
    expect(bond20.cultivation - plainRealm4.cultivation).toBeCloseTo(0.02, 5);

    /** 非器魂道途保留绑定记录但不生效 */
    const offPath: GameState = { ...created.state, daotuId: 'dandu', bonded: { uid, nurture: 10 } };
    const noBond: GameState = { ...created.state, daotuId: 'dandu', bonded: null };
    expect(collectModifiers(offPath, world)).toEqual(collectModifiers(noBond, world));

    /** 绑定仙器不在行囊时失效 */
    const missing: GameState = { ...created.state, bonded: { uid: 'i999', nurture: 10 } };
    expect(collectModifiers(missing, world)).toEqual(plain);
  });

  it('锻造成功 +2 蕴养、失败不增；重铸成功 +1 蕴养', () => {
    const start = withMaterial(withWeapon(base('qihun')).state, 'item_iron_ore', 2);
    const bound = bind(start, start.inventory[0]!.uid);
    expect(bound.bonded?.nurture).toBe(0);

    const craftUntil = (
      state: GameState,
      wantSuccess: boolean,
    ): ReturnType<typeof craft> => {
      let result = craft(state, world, 'rc_qingfeng_sword', 'zhong');
      for (let seed = 1; seed <= 80 && result.ok && result.success !== wantSuccess; seed++) {
        result = craft({ ...state, rng: { seed, streams: {} } }, world, 'rc_qingfeng_sword', 'zhong');
      }
      return result;
    };

    const success = craftUntil(bound, true);
    expect(success.ok).toBe(true);
    if (!success.ok) return;
    expect(success.success).toBe(true);
    expect(success.state.bonded?.nurture).toBe(BOND_NURTURE.forge);

    const failure = craftUntil(bound, false);
    expect(failure.ok).toBe(true);
    if (!failure.ok) return;
    expect(failure.success).toBe(false);
    expect(failure.state.bonded?.nurture).toBe(0);

    const reforged = reforge(success.state, world, success.state.bonded!.uid);
    expect(reforged.ok).toBe(true);
    if (!reforged.ok) return;
    expect(reforged.state.bonded?.nurture).toBe(BOND_NURTURE.forge + BOND_NURTURE.reforge);
  });

  it('蕴养不超过当前境界上限', () => {
    const created = withWeapon(base('qihun'));
    const uid = created.item.uid;
    const nearCap: GameState = { ...created.state, bonded: { uid, nurture: 9 } };
    expect(gainNurture(nearCap, world, 2).bonded?.nurture).toBe(10);
    expect(gainNurture({ ...nearCap, realm: 4 }, world, 2).bonded?.nurture).toBe(11);
    expect(gainNurture({ ...nearCap, daotuId: 'lianqi' }, world, 2).bonded?.nurture).toBe(9);
  });

  it('改绑耗灵石 20 / 气力 2 / 1 日且蕴养减半，资源不足不扣', () => {
    const first = withWeapon(base('qihun'));
    const second = withWeapon(first.state, 'item_heavy_sword', 'upper');
    const bound: GameState = {
      ...second.state,
      bonded: { uid: first.item.uid, nurture: 10 },
    };
    const result = bindArtifact(bound, world, second.item.uid);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.transferred).toBe(true);
    expect(result.state.bonded).toEqual({ uid: second.item.uid, nurture: 5 });
    expect(result.state.attrs.lingshi).toBe(bound.attrs.lingshi - BOND_TRANSFER_COST.lingshi);
    expect(result.state.attrs.qili).toBeLessThan(bound.attrs.qili);
    expect(result.state.day).toBe(bound.day + BOND_TRANSFER_COST.days);
  });

  it('改绑资源不足时拒绝且不改变状态', () => {
    const first = withWeapon(base('qihun'));
    const second = withWeapon(first.state, 'item_heavy_sword', 'upper');
    const bound: GameState = { ...second.state, bonded: { uid: first.item.uid, nurture: 10 } };
    const poor = { ...bound, attrs: { ...bound.attrs, lingshi: 0 } };
    expect(bindArtifact(poor, world, second.item.uid)).toEqual({
      ok: false,
      reason: 'not-enough-lingshi',
    });
    const tired = { ...bound, attrs: { ...bound.attrs, qili: 0 } };
    expect(bindArtifact(tired, world, second.item.uid)).toEqual({
      ok: false,
      reason: 'not-enough-qili',
    });
  });

  it('本命法器被卖出或移除后自动解除，改修离开再回保留记录但失效', () => {
    const created = withWeapon(base('qihun'));
    const bound = bind(created.state, created.item.uid);
    const sold = sellItem(bound, world, MARKET, created.item.uid);
    expect(sold.ok).toBe(true);
    if (sold.ok) expect(sold.state.bonded).toBeNull();
    expect(removeItem(bound, created.item.uid).bonded).toBeNull();

    const withNurture: GameState = { ...bound, bonded: { uid: created.item.uid, nurture: 10 } };
    const switched = switchDaotu(withNurture, world, 'dandu');
    expect(switched.ok).toBe(true);
    if (!switched.ok) return;
    expect(switched.state.bonded).toEqual({ uid: created.item.uid, nurture: 10 });
    expect(supportsBond(switched.state, world)).toBe(false);
    expect(gainNurture(switched.state, world, 2).bonded?.nurture).toBe(10);

    const encoded = encodeSave(withNurture, 100);
    const decoded = decodeSave(encoded);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) expect(decoded.state.bonded).toEqual({ uid: created.item.uid, nurture: 10 });
  });
});
