import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { craft } from '../src/core/art';
import { applyEffects } from '../src/core/effects';
import { activeFormation, deployFormation } from '../src/core/formations';
import {
  ItemKindSchema,
  ToolGrantSchema,
  collectModifiers,
  createInstance,
  ownedFacilities,
  useItem,
} from '../src/core/item';
import { reincarnate } from '../src/core/reincarnate';
import { Rng } from '../src/core/rng';
import { decodeSave, encodeSave } from '../src/core/save';
import { createInitialState, type GameState } from '../src/core/state';
import type { World } from '../src/core/world';

const baseWorld = loadWorld('sect');
const gateNode = baseWorld.map.nodes[baseWorld.startNode];
if (!gateNode) throw new Error('缺少起始地点');

const world: World = {
  ...baseWorld,
  arts: [
    ...baseWorld.arts,
    { id: 'talisman', name: '符箓', description: '以符纸朱砂绘成一次性的符。', maxLevel: 10 },
    { id: 'formation', name: '阵法', description: '以阵盘布阵，在所在地点提供常驻加成。', maxLevel: 10 },
  ],
  items: {
    ...baseWorld.items,
    item_test_talisman: {
      id: 'item_test_talisman',
      name: '清心符',
      kind: 'talisman',
      description: '燃之清心涤毒。',
      useEffects: [
        { target: 'g.attrs.xianli', op: 'add', value: 5 },
        { target: 'g.dandu', op: 'sub', value: 10 },
      ],
      equipModifiers: [],
    },
    item_test_brush: {
      id: 'item_test_brush',
      name: '朱砂符笔',
      kind: 'tool',
      description: '持之可画符。',
      useEffects: [],
      equipModifiers: [],
      grants: 'talisman',
    },
    item_test_array: {
      id: 'item_test_array',
      name: '聚灵阵盘',
      kind: 'formation',
      description: '布下后可聚拢灵气。',
      useEffects: [],
      equipModifiers: [],
      formation: {
        days: 30,
        modifiers: [
          { target: 'cultivation', value: 0.15 },
          { target: 'recovery', value: 0.1 },
        ],
      },
    },
    item_test_array_yield: {
      id: 'item_test_array_yield',
      name: '丰灵阵盘',
      kind: 'formation',
      description: '布下后可养灵田。',
      useEffects: [],
      equipModifiers: [],
      formation: {
        days: 10,
        modifiers: [{ target: 'yield', value: 0.2 }],
      },
    },
  },
  recipes: [
    ...baseWorld.recipes,
    {
      id: 'rc_test_talisman',
      name: '清心符',
      artId: 'talisman',
      output: 'item_test_talisman',
      inputs: [{ itemId: 'item_qi_grass', count: 1 }],
      days: 1,
      qili: 1,
      baseSuccess: 0.8,
    },
    {
      id: 'rc_test_array',
      name: '聚灵阵盘',
      artId: 'formation',
      output: 'item_test_array',
      inputs: [{ itemId: 'item_qi_grass', count: 2 }],
      days: 3,
      qili: 2,
      baseSuccess: 0.7,
    },
  ],
  map: {
    ...baseWorld.map,
    nodes: {
      ...baseWorld.map.nodes,
      node_test_talisman: {
        ...gateNode,
        id: 'node_test_talisman',
        name: '画符室',
        facilities: [...gateNode.facilities, 'talisman'],
      },
      node_test_formation: {
        ...gateNode,
        id: 'node_test_formation',
        name: '阵堂',
        facilities: [...gateNode.facilities, 'formation'],
      },
    },
  },
};

function base(location = world.startNode, seed = 17): GameState {
  return createInitialState({
    seed,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: location,
    knownNodes: [],
    now: 0,
  });
}

function withItems(state: GameState, defId: string, count: number, quality: 'lower' | 'upper' = 'lower'): GameState {
  let next = state;
  for (let i = 0; i < count; i++) next = createInstance(next, defId, quality, []).state;
  return next;
}

describe('符箓（talisman）与 g.dandu 效果', () => {
  it('物品与工具契约接受 talisman / formation', () => {
    for (const kind of ['talisman', 'formation'] as const) {
      expect(ItemKindSchema.safeParse(kind).success).toBe(true);
      expect(ToolGrantSchema.safeParse(kind).success).toBe(true);
    }
    const brushed = withItems(base(), 'item_test_brush', 1);
    expect(ownedFacilities(brushed, world).has('talisman')).toBe(true);
  });

  it('符箓按品质放大效果，用后即焚，不积丹毒也不触发药性', () => {
    const start = withItems(base(), 'item_test_talisman', 1, 'upper');
    const prepared: GameState = {
      ...start,
      dandu: 20,
      attrs: { ...start.attrs, xianli: 50 },
    };
    const uid = prepared.inventory[0]!.uid;
    const before = prepared;

    const result = useItem(prepared, world, uid, Rng.create(1));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    /** 上品倍率 3：仙力 +5×3=15，丹毒 -10×3=30 夹到 0 */
    expect(result.state.attrs.xianli).toBe(65);
    expect(result.state.dandu).toBe(0);
    expect(result.state.pillStreak).toEqual(before.pillStreak);
    expect(result.state.inventory).toHaveLength(0);
    expect(result.deltas).toEqual(
      expect.arrayContaining([
        { target: 'g.attrs.xianli', before: 50, after: 65 },
        { target: 'g.dandu', before: 20, after: 0 },
      ]),
    );
  });

  it('非符箓 / 丹药不可使用；g.dandu 效果可增可减并限制在 0–100', () => {
    const state = withItems(base(), 'item_test_brush', 1);
    expect(useItem(state, world, state.inventory[0]!.uid, Rng.create(1))).toEqual({
      ok: false,
      reason: 'not-usable',
    });

    const lowered = applyEffects(
      { ...base(), dandu: 12 },
      [{ target: 'g.dandu', op: 'sub', value: 30 }],
      Rng.create(1),
    );
    expect(lowered.state.dandu).toBe(0);
    expect(lowered.deltas[0]).toEqual({ target: 'g.dandu', before: 12, after: 0 });

    const raised = applyEffects(
      { ...base(), dandu: 90 },
      [{ target: 'g.dandu', op: 'add', value: 30 }],
      Rng.create(1),
    );
    expect(raised.state.dandu).toBe(100);
  });

  it('符箓与阵盘配方沿用通用工艺门槛（设施 / 工具）', () => {
    const noFacility = withItems(base(), 'item_qi_grass', 3);
    expect(craft(noFacility, world, 'rc_test_talisman')).toEqual({
      ok: false,
      reason: 'missing-facility',
    });
    expect(craft(noFacility, world, 'rc_test_array')).toEqual({
      ok: false,
      reason: 'missing-facility',
    });

    const atTalisman = withItems(base('node_test_talisman'), 'item_qi_grass', 1);
    let talismanResult = craft(atTalisman, world, 'rc_test_talisman');
    for (let seed = 1; seed <= 40 && talismanResult.ok && !talismanResult.success; seed++) {
      talismanResult = craft({ ...atTalisman, rng: { seed, streams: {} } }, world, 'rc_test_talisman');
    }
    expect(talismanResult.ok).toBe(true);
    if (talismanResult.ok) expect(talismanResult.item?.defId).toBe('item_test_talisman');

    const withBrush = withItems({ ...noFacility }, 'item_test_brush', 1);
    const brushResult = craft(withBrush, world, 'rc_test_talisman');
    expect(brushResult.ok).toBe(true);

    const atFormation = withItems(base('node_test_formation'), 'item_qi_grass', 2);
    let formationResult = craft(atFormation, world, 'rc_test_array');
    for (let seed = 1; seed <= 40 && formationResult.ok && !formationResult.success; seed++) {
      formationResult = craft({ ...atFormation, rng: { seed, streams: {} } }, world, 'rc_test_array');
    }
    expect(formationResult.ok).toBe(true);
    if (formationResult.ok) expect(formationResult.item?.defId).toBe('item_test_array');
  });
});

describe('阵法（formation）布置与生效', () => {
  it('只在所在地点、未到期时提供修正', () => {
    const start = withItems(base(), 'item_test_array', 1);
    const before = collectModifiers(start, world);
    const uid = start.inventory[0]!.uid;

    const deployed = deployFormation(start, world, uid);
    expect(deployed.ok).toBe(true);
    if (!deployed.ok) return;
    expect(deployed.state.inventory).toHaveLength(0);
    expect(deployed.state.formations[deployed.state.location]).toEqual({
      defId: 'item_test_array',
      expiresDay: 30,
    });

    const active = collectModifiers(deployed.state, world);
    expect(active.cultivation - before.cultivation).toBeCloseTo(0.15, 5);
    expect(active.recovery - before.recovery).toBeCloseTo(0.1, 5);
    expect(activeFormation(deployed.state, world)?.remainingDays).toBe(30);

    /** 离开所在地点不生效 */
    const elsewhere = { ...deployed.state, location: 'node_test_talisman' };
    expect(collectModifiers(elsewhere, world).cultivation).toBeCloseTo(before.cultivation, 5);

    /** 到期后失效 */
    const day29 = { ...deployed.state, day: 29 };
    expect(activeFormation(day29, world)?.remainingDays).toBe(1);
    const day30 = { ...deployed.state, day: 30 };
    expect(activeFormation(day30, world)).toBeNull();
    expect(collectModifiers(day30, world).cultivation).toBeCloseTo(before.cultivation, 5);
  });

  it('同一地点后布置的阵法覆盖旧阵，并返回被替换记录', () => {
    const start = withItems(base(), 'item_test_array', 1);
    const first = deployFormation(start, world, start.inventory[0]!.uid);
    if (!first.ok) throw new Error('首次布阵失败');

    const withSecond = createInstance(first.state, 'item_test_array_yield', 'lower', []).state;
    const secondUid = withSecond.inventory[0]!.uid;
    const second = deployFormation(withSecond, world, secondUid);
    expect(second.ok).toBe(true);
    if (!second.ok) return;

    expect(second.replaced).toEqual({ defId: 'item_test_array', expiresDay: 30 });
    expect(second.state.formations[second.state.location]).toEqual({
      defId: 'item_test_array_yield',
      expiresDay: 10,
    });
    expect(second.state.inventory).toHaveLength(0);
    expect(collectModifiers(second.state, world).yield).toBeGreaterThan(0);
  });

  it('拒绝不存在的物品与非阵盘物品', () => {
    const { state, uid } = { state: withItems(base(), 'item_test_talisman', 1), uid: '' };
    expect(deployFormation(state, world, 'missing')).toEqual({ ok: false, reason: 'not-found' });
    const talismanUid = state.inventory[0]!.uid;
    expect(deployFormation(state, world, talismanUid)).toEqual({
      ok: false,
      reason: 'not-formation',
    });
    expect(uid).toBe('');
  });

  it('存档往返保留阵法，轮回后清空阵法', () => {
    const start = withItems(base(), 'item_test_array', 1);
    const deployed = deployFormation(start, world, start.inventory[0]!.uid);
    if (!deployed.ok) throw new Error('布阵失败');

    const decoded = decodeSave(encodeSave(deployed.state, 100));
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.state.formations).toEqual(deployed.state.formations);

    const reborn = reincarnate(deployed.state, world, '测试', 100);
    expect(reborn.ok).toBe(true);
    if (reborn.ok) expect(reborn.state.formations).toEqual({});
  });
});
