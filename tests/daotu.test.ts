import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { craftChance } from '../src/core/art';
import {
  DaotuDefSchema,
  DaotuTraitsSchema,
  canSwitchDaotu,
  daotuTraits,
  switchDaotu,
  type DaotuDef,
} from '../src/core/daotu';
import { DANDU_MAX, danduGain, medicineTolerance } from '../src/core/dandu';
import { attemptBreakthrough, breakthroughOdds } from '../src/core/breakthrough';
import { collectModifiers, createInstance, useItem } from '../src/core/item';
import { reforge, reforgeCost } from '../src/core/reforge';
import { reincarnate } from '../src/core/reincarnate';
import { Rng } from '../src/core/rng';
import { advance } from '../src/core/sim';
import { createInitialState, type GameState } from '../src/core/state';
import { TECHNIQUE_SLOTS, learnTechnique, techniqueSlotCap } from '../src/core/technique';
import type { World } from '../src/core/world';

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

describe('道途扩展框架（C-017）', () => {
  const qihunBase: DaotuDef = DaotuDefSchema.parse({
    id: 'qihun',
    name: '器魂',
    description: '以器养魂：锻造更稳、重铸更省，本命法器随蕴养渐生灵性。',
    modifiers: [
      { target: 'yield', value: 0.08 },
      { target: 'breakthrough', value: 0.03 },
    ],
    traits: { reforgeDiscount: 0.25, bondedArtifact: true },
  });
  const qihun: DaotuDef = {
    ...qihunBase,
    traits: { ...qihunBase.traits, forgeSuccess: 0.08 },
  };
  const xianfa: DaotuDef = DaotuDefSchema.parse({
    id: 'xianfa',
    name: '仙法',
    description: '广纳百法：功法与仙法可修之门不再设限；仙力增长略缓，需以法力填其渊。',
    modifiers: [
      { target: 'cultivation', value: 0.03 },
      { target: 'recovery', value: 0.1 },
    ],
    traits: { techniqueCap: 'unlimited', spellCap: 6, crossLifeInsight: true },
  });
  const capTwo: DaotuDef = DaotuDefSchema.parse({
    id: 'captwo',
    name: '双法',
    description: '只可同修两门功法。',
    modifiers: [],
    traits: { techniqueCap: 2 },
  });

  function worldWith(...extra: DaotuDef[]): World {
    /** 内容侧落盘真实道途后，同 id 以测试夹具为准覆盖，避免 find 命中的是真实定义 */
    const ids = new Set(extra.map((def) => def.id));
    return { ...world, daotu: [...world.daotu.filter((def) => !ids.has(def.id)), ...extra] };
  }

  it('traits schema 接受扩展字段并拦截越界值', () => {
    expect(DaotuTraitsSchema.safeParse({ forgeSuccess: 0.08 }).success).toBe(true);
    expect(DaotuTraitsSchema.safeParse({ reforgeDiscount: 0.25 }).success).toBe(true);
    expect(DaotuTraitsSchema.safeParse({ techniqueCap: 'unlimited' }).success).toBe(true);
    expect(DaotuTraitsSchema.safeParse({ techniqueCap: 5 }).success).toBe(true);
    expect(DaotuTraitsSchema.safeParse({ techniqueCap: 0 }).success).toBe(false);
    expect(DaotuTraitsSchema.safeParse({ techniqueCap: 21 }).success).toBe(false);
    expect(
      DaotuTraitsSchema.safeParse({ spellCap: 3, crossLifeInsight: true, bondedArtifact: true }).success,
    ).toBe(true);
    expect(DaotuTraitsSchema.safeParse({ reforgeDiscount: 0.6 }).success).toBe(false);
    expect(DaotuTraitsSchema.safeParse({ forgeSuccess: 0.9 }).success).toBe(false);
  });

  it('新道途 id 可直接选择、改修、计算修正与轮回保留', () => {
    const custom = worldWith(qihun, xianfa);
    const fresh = base('lianqi');
    expect(canSwitchDaotu(fresh, custom, 'qihun')).toBeNull();

    const switched = switchDaotu(fresh, custom, 'qihun');
    expect(switched.ok).toBe(true);
    if (!switched.ok) return;
    expect(switched.state.daotuId).toBe('qihun');
    expect(daotuTraits(switched.state, custom).forgeSuccess).toBe(0.08);

    const mods = collectModifiers(base('qihun'), custom);
    expect(mods.yield).toBeCloseTo(0.08, 5);
    expect(mods.breakthrough).toBeCloseTo(0.03, 5);

    const next = reincarnate(
      { ...base('qihun'), bonded: { uid: 'i1', nurture: 5 } },
      custom,
      '坐化',
      100,
    );
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    expect(next.state.daotuId).toBe('qihun');
    expect(next.state.bonded).toBeNull();
  });

  it('forgeSuccess 只加炼器成功率，不影响炼丹', () => {
    const forgeRecipe = world.recipes.find((recipe) => recipe.artId === 'forging');
    const pillRecipe = world.recipes.find((recipe) => recipe.artId === 'alchemy');
    expect(forgeRecipe).toBeDefined();
    expect(pillRecipe).toBeDefined();
    if (!forgeRecipe || !pillRecipe) return;

    const without = worldWith(qihunBase);
    const withForge = worldWith(qihun);
    const deltaForge =
      craftChance(base('qihun'), withForge, forgeRecipe) -
      craftChance(base('qihun'), without, forgeRecipe);
    const deltaPill =
      craftChance(base('qihun'), withForge, pillRecipe) -
      craftChance(base('qihun'), without, pillRecipe);
    expect(deltaForge).toBeCloseTo(0.08, 5);
    expect(deltaPill).toBeCloseTo(0, 5);
  });

  it('reforgeDiscount 减免重铸灵石与气力，天数不变', () => {
    expect(reforgeCost('upper', false, 0.25)).toEqual({ lingshi: 20, qili: 3, days: 3 });
    expect(reforgeCost('middle', false, 0.25)).toEqual({ lingshi: 14, qili: 2, days: 2 });
    expect(reforgeCost('middle', false, 0.25)!.days).toBe(reforgeCost('middle', false)!.days);

    const custom = worldWith(qihun);
    let state = createInitialState({
      seed: 7,
      pathId: world.pathId,
      daotuId: 'qihun',
      startNode: 'node_market',
      knownNodes: [],
      initial: { lingshi: 1000 },
      now: 0,
    });
    state = { ...state, attrs: { ...state.attrs, qili: 30 } };
    const created = createInstance(state, 'item_qingfeng_sword', 'upper', []);
    const result = reforge(created.state, custom, created.item.uid);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cost).toEqual({ lingshi: 20, qili: 3, days: 3 });
    expect(result.state.attrs.lingshi).toBe(1000 - 20);
  });

  it('techniqueCap 解除功法上限，数值上限仍生效，默认 4 门', () => {
    const custom = worldWith(xianfa, capTwo);
    expect(techniqueSlotCap(base('lianqi'), custom)).toBe(TECHNIQUE_SLOTS);
    expect(techniqueSlotCap(base('xianfa'), custom)).toBe(Infinity);
    expect(techniqueSlotCap(base('captwo'), custom)).toBe(2);

    const manuals = [
      'item_manual_qi_flow',
      'item_manual_sword_heart',
      'item_manual_still_water',
      'item_manual_green_wood',
      'item_manual_star_step',
    ];
    const learnAll = (daotuId: string, count: number) => {
      let state = base(daotuId);
      for (let i = 0; i < count; i++) {
        const manual = manuals[i];
        if (!manual) break;
        const index = state.nextUid;
        state = {
          ...state,
          inventory: [
            ...state.inventory,
            { uid: `i${index}`, defId: manual, quality: 'lower', affixes: [] },
          ],
          nextUid: index + 1,
        };
        const result = learnTechnique(state, custom, `i${index}`);
        if (!result.ok) return { state, reason: result.reason };
        state = result.state;
      }
      return { state, reason: null as string | null };
    };

    expect(learnAll('lianqi', 5).reason).toBe('no-slot');
    expect(learnAll('captwo', 3).reason).toBe('no-slot');
    const unlimited = learnAll('xianfa', 5);
    expect(unlimited.reason).toBeNull();
    expect(unlimited.state.techniques).toHaveLength(5);
  });

  it('内容侧 qihun / xianfa 已按 C-017 落盘，仙法转世保留功法', () => {
    const qihunDef = world.daotu.find((candidate) => candidate.id === 'qihun');
    const xianfaDef = world.daotu.find((candidate) => candidate.id === 'xianfa');
    expect(qihunDef?.traits).toMatchObject({
      forgeSuccess: 0.08,
      reforgeDiscount: 0.25,
      bondedArtifact: true,
    });
    expect(xianfaDef?.traits?.techniqueCap).toBe('unlimited');
    expect(xianfaDef?.traits?.crossLifeInsight).toBe(true);

    const state: GameState = { ...base('xianfa'), techniques: ['tech_qi_flow'] };
    const next = reincarnate(state, world, '坐化', 500);
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    expect(next.state.daotuId).toBe('xianfa');
    expect(next.state.techniques).toEqual(['tech_qi_flow']);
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
