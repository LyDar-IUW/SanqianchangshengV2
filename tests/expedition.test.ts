import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import {
  EXPEDITION_AFFIX_RULES,
  challengeExpeditionBoss,
  descendExpedition,
  enterExpedition,
  expeditionView,
  exploreExpeditionNode,
  extractExpedition,
  type ExpeditionDef,
} from '../src/core/expedition';
import { collectModifiers } from '../src/core/item';
import { EventDefSchema } from '../src/core/event';
import { reincarnate } from '../src/core/reincarnate';
import { decodeSave, encodeSave } from '../src/core/save';
import { createInitialState } from '../src/core/state';
import { resolvePending } from '../src/core/sim';
import type { World } from '../src/core/world';

const base = loadWorld('xiandao');
const ITEM_A = Object.keys(base.items)[0]!;
const ITEM_B = Object.keys(base.items)[1]!;

function poolEvent(id: string, pool: string, extra: Record<string, unknown> = {}) {
  return EventDefSchema.parse({
    id,
    title: id,
    pools: [pool],
    weight: 10,
    text: '秘境深处光影摇曳。',
    choices: [{ label: '收取' }],
    ...extra,
  });
}

const expDef: ExpeditionDef = {
  id: 'exp_test_cm',
  pathId: 'xiandao',
  name: '测试海眼秘境',
  desc: '退潮时开启的海底裂隙。',
  entryNode: base.startNode,
  entryCost: { days: 2, qili: 3 },
  maxLayers: 3,
  layers: [
    { layer: 1, nodeCount: 3, pools: ['cm_exp_test_l1'], rewardPool: [ITEM_A, ITEM_B] },
    { layer: 2, nodeCount: 3, pools: ['cm_exp_test_l2'], rewardPool: [ITEM_A, ITEM_B] },
    { layer: 3, nodeCount: 4, pools: ['cm_exp_test_l3'], rewardPool: [ITEM_A, ITEM_B] },
  ],
  affixes: [
    { id: 'lowQi', name: '灵气逆流', text: '灵气倒灌。', weight: 10 },
    { id: 'yinSha', name: '阴煞侵神', text: '阴气蚀心。', weight: 1 },
    { id: 'beastTide', name: '兽潮', text: '妖兽成群。', weight: 1 },
    { id: 'richTide', name: '灵潮', text: '灵潮涌动。', weight: 1 },
  ],
};

const world: World = {
  ...base,
  expeditions: [expDef],
  events: [
    ...base.events,
    poolEvent('ev_exp_t1_1', 'cm_exp_test_l1'),
    poolEvent('ev_exp_t1_2', 'cm_exp_test_l1'),
    poolEvent('ev_exp_t2_1', 'cm_exp_test_l2'),
    poolEvent('ev_exp_t3_1', 'cm_exp_test_l3'),
    poolEvent('ev_exp_chain_a', 'cm_exp_test_chain', { choices: [{ label: '深入', next: 'ev_exp_chain_b' }] }),
    poolEvent('ev_exp_chain_b', 'cm_exp_test_chain', { chainOnly: true, choices: [{ label: '收尾' }] }),
  ],
};

function baseState() {
  return {
    ...createInitialState({
      seed: 5,
      pathId: 'xiandao',
      daotuId: 'lianqi',
      startNode: base.startNode,
      now: 0,
    }),
    location: base.startNode,
    attrs: {
      ...createInitialState({ seed: 5, pathId: 'xiandao', daotuId: 'lianqi', startNode: base.startNode, now: 0 }).attrs,
      qili: 50,
      xianli: 80,
      xianliMax: 80,
    },
  };
}

describe('远航秘境 2.0 核心（C-022 Task 4）', () => {
  it('进入校验：须身处入口主图节点、无待决卡，扣气力与入口耗时，生成 3–4 岔路与词缀', () => {
    const s0 = baseState();
    const otherNode = Object.keys(world.map.nodes).find((id) => id !== base.startNode)!;
    expect(enterExpedition({ ...s0, location: otherNode }, world, expDef.id).ok).toBe(false);

    const res = enterExpedition(s0, world, expDef.id);
    expect(res.ok).toBe(true);
    expect(res.state.day).toBe(s0.day + 2);
    expect(res.state.attrs.qili).toBe(47);
    expect(res.state.expedition?.layer).toBe(1);
    expect(res.state.expedition?.nodes.length).toBe(3);
    expect(res.state.expedition?.nodes.every((n) => n.pool === 'cm_exp_test_l1')).toBe(true);
    expect(res.state.expedition?.stash).toEqual([]);
    expect(expDef.affixes.map((a) => a.id)).toContain(res.state.expedition?.affixId);

    // 面板视图模型：active=true，词缀名称已解析，nodes 带 index 供回调
    const view = expeditionView(res.state, world)!;
    expect(view.active).toBe(true);
    expect(view.affixName).toBeTruthy();
    expect(view.nodes[0]?.index).toBe(0);
    expect(view.canExtract).toBe(true);
    expect(view.canDescend).toBe(true);
  });

  it('岔路探索只抽该层 pools；战利品入 stash 不直接进背包，完成后仍在秘境中；读写档一致', () => {
    const entered = enterExpedition(baseState(), world, expDef.id).state;
    const r = exploreExpeditionNode(entered, world, 0);
    expect(r.ok).toBe(true);
    expect(r.pending).not.toBeNull();
    expect(['ev_exp_t1_1', 'ev_exp_t1_2']).toContain(r.pending!.def.id);
    expect(r.state.expedition?.activeNode).toBe(r.state.expedition?.nodes[0]?.key);

    // 同一岔路在结算前不能重复点、撤离也被阻止
    expect(exploreExpeditionNode(r.state, world, 1).ok).toBe(false);
    expect(extractExpedition(r.state, world).ok).toBe(false);

    const beforeInv = r.state.inventory.length;
    const settled = resolvePending(r.state, world, r.pending!, 0);
    expect(settled.state.expedition).not.toBeNull();
    expect(settled.state.expedition?.nodes[0]?.done).toBe(true);
    expect(settled.state.expedition?.activeNode).toBeNull();
    expect(settled.state.location).toBe(base.startNode);
    expect(settled.state.inventory.length).toBe(beforeInv); // stash 奖励未直接进背包
    const expectedDrops = EXPEDITION_AFFIX_RULES[r.state.expedition!.affixId];
    expect(settled.state.expedition?.stash.reduce((sum, i) => sum + i.count, 0)).toBe(
      expectedDrops.baseDrops + expectedDrops.bonusDrops,
    );

    const roundtrip = decodeSave(encodeSave(settled.state, 999));
    expect(roundtrip.ok).toBe(true);
    if (roundtrip.ok) expect(roundtrip.state.expedition).toEqual(settled.state.expedition);
  });

  it('四层词缀规则差异可测：Modifier、掉落份数、心魔与仙力风险各自不同', () => {
    const entered = enterExpedition(baseState(), world, expDef.id).state;
    const runWith = (affixId: 'lowQi' | 'yinSha' | 'beastTide' | 'richTide') => ({
      ...entered,
      attrs: { ...entered.attrs, xianli: 80, xinmo: 10 },
      expedition: { ...entered.expedition!, affixId, stash: [], nodes: entered.expedition!.nodes.map((n) => ({ ...n, done: false })) },
    });

    const low = resolvePending(...exploreRun(runWith('lowQi')));
    const rich = resolvePending(...exploreRun(runWith('richTide')));
    const yin = resolvePending(...exploreRun(runWith('yinSha')));
    const beast = resolvePending(...exploreRun(runWith('beastTide')));

    const sumStash = (s: typeof entered) => s.expedition!.stash.reduce((a, b) => a + b.count, 0);
    expect(sumStash(low.state)).toBe(1);
    expect(sumStash(rich.state)).toBe(2);
    expect(sumStash(beast.state)).toBe(2);
    expect(yin.state.attrs.xinmo).toBe(12);
    expect(low.state.attrs.xinmo).toBe(10);
    expect(beast.state.attrs.xianli).toBeLessThan(low.state.attrs.xianli);

    const baseMod = collectModifiers({ ...entered, expedition: null }, world);
    expect(collectModifiers(runWith('lowQi'), world).cultivation).toBeLessThan(baseMod.cultivation);
    expect(collectModifiers(runWith('lowQi'), world).breakthrough).toBeGreaterThan(baseMod.breakthrough);
    expect(collectModifiers(runWith('richTide'), world).yield).toBeGreaterThan(baseMod.yield);
  });

  it('多幕链秘境岔路：链中不标完成，最后一幕收尾时才发 stash 并清 activeNode', () => {
    const chainDef: ExpeditionDef = {
      ...expDef,
      id: 'exp_test_chain',
      maxLayers: 1,
      layers: [{ layer: 1, nodeCount: 3, pools: ['cm_exp_test_chain'], rewardPool: [ITEM_A] }],
    };
    // 强制只抽入口链事件（once 或只留该非 chainOnly 事件在池）
    const wChain: World = {
      ...world,
      expeditions: [chainDef],
      events: [
        ...world.events.filter((e) => !e.pools.includes('cm_exp_test_chain')),
        poolEvent('ev_exp_chain_a', 'cm_exp_test_chain', { choices: [{ label: '深入', next: 'ev_exp_chain_b' }] }),
        poolEvent('ev_exp_chain_b', 'cm_exp_test_chain', { chainOnly: true, choices: [{ label: '收尾' }] }),
      ],
    };
    const entered = enterExpedition(baseState(), wChain, chainDef.id).state;
    const e1 = exploreExpeditionNode(entered, wChain, 0);
    expect(e1.pending?.def.id).toBe('ev_exp_chain_a');

    const r1 = resolvePending(e1.state, wChain, e1.pending!, 0);
    expect(r1.chainedNext?.def.id).toBe('ev_exp_chain_b');
    expect(r1.state.expedition?.nodes[0]?.done).toBe(false);
    expect(r1.state.expedition?.stash).toEqual([]);

    const r2 = resolvePending(r1.state, wChain, r1.chainedNext!, 0);
    expect(r2.chainedNext).toBeNull();
    expect(r2.state.expedition?.nodes[0]?.done).toBe(true);
    expect(r2.state.expedition?.stash.length).toBeGreaterThan(0);
  });

  it('深入下一层保留 stash、最后一层拒绝；收帆撤离时 stash 正式入背包并回入口', () => {
    let s = enterExpedition(baseState(), world, expDef.id).state;
    s = { ...s, expedition: { ...s.expedition!, stash: [{ defId: ITEM_A, count: 3 }] } };
    const d1 = descendExpedition(s, world);
    expect(d1.ok).toBe(true);
    expect(d1.state.expedition?.layer).toBe(2);
    expect(d1.state.expedition?.stash).toEqual([{ defId: ITEM_A, count: 3 }]);

    const d2 = descendExpedition(d1.state, world);
    expect(d2.state.expedition?.layer).toBe(3);
    expect(d2.state.expedition?.nodes.length).toBe(4);

    const d3 = descendExpedition(d2.state, world);
    expect(d3.ok).toBe(false);
    expect(d3.reason).toBe('last-layer');

    const beforeCount = s.inventory.filter((i) => i.defId === ITEM_A).length;
    const ext = extractExpedition(d2.state, world);
    expect(ext.ok).toBe(true);
    expect(ext.state.expedition).toBeNull();
    expect(ext.state.location).toBe(base.startNode);
    expect(ext.state.inventory.filter((i) => i.defId === ITEM_A).length).toBe(beforeCount + 3);
  });

  it('失败惩罚：仙力跌破阈值触发护命撤回，抢回一半 stash 入包、遗失另一半、不致死', () => {
    const entered = enterExpedition(baseState(), world, expDef.id).state;
    const lethal = poolEvent('ev_exp_lethal', 'cm_exp_test_l1', {
      choices: [{ label: '硬闯绝地', effects: [{ target: 'g.attrs.xianli', op: 'sub', value: 99999 }] }],
    });
    const w2: World = { ...world, events: [...world.events, lethal] };
    const stateWithStash = {
      ...entered,
      expedition: {
        ...entered.expedition!,
        activeNode: entered.expedition!.nodes[0]!.key,
        stash: [{ defId: ITEM_A, count: 4 }],
      },
    };
    const beforeBag = stateWithStash.inventory.filter((i) => i.defId === ITEM_A).length;
    const res = exploreExpeditionNodeAndResolve(stateWithStash, w2, lethal.id);

    expect(res.state.expedition).toBeNull();
    expect(res.state.location).toBe(base.startNode);
    expect(res.state.pendingEvent).toBeNull();
    expect(res.state.attrs.xianli).toBeGreaterThan(0);
    expect(res.state.attrs.xianli).toBeCloseTo(80 * 0.2, 5);
    // 保住的一半（2 件）入背包，另一半遗失
    expect(res.state.inventory.filter((i) => i.defId === ITEM_A).length).toBe(beforeBag + 2);
  });

  it('转世时清空进行中的秘境与 stash，不把 stash 带入新世背包', () => {
    const entered = enterExpedition(baseState(), world, expDef.id).state;
    const withStash = {
      ...entered,
      expedition: { ...entered.expedition!, stash: [{ defId: ITEM_A, count: 5 }] },
    };
    const re = reincarnate(withStash, world, '坐化', 1000);
    expect(re.ok).toBe(true);
    if (!re.ok) return;
    expect(re.state.expedition).toBeNull();
    expect(re.state.inventory.filter((i) => i.defId === ITEM_A)).toHaveLength(0);
  });

  it('守关 Boss：最后一层可开启冲突卡，胜利结算后 bossAvailable 收敛', () => {
    const bossEvent = poolEvent('cf_exp_boss', 'cm_exp_boss_pool', {
      kind: 'conflict',
      once: true,
      enemy: { name: '守渊兽', hp: 1, intents: [{ label: '扑击', text: '扑击' }] },
      victory: [{ target: 'g.attrs.lingshi', op: 'add', value: 5 }],
      choices: [
        { label: '出剑', enemyDamage: { success: 5, failure: 5 } },
        { label: '撤退', retreat: true },
      ],
    });
    const bossDef: ExpeditionDef = { ...expDef, id: 'exp_boss', maxLayers: 1, layers: [expDef.layers[0]!], bossEventId: bossEvent.id };
    const wBoss: World = { ...world, expeditions: [bossDef], events: [...world.events, bossEvent] };
    const s = { ...enterExpedition(baseState(), wBoss, bossDef.id).state, day: 0 };
    expect(challengeExpeditionBoss({ ...s, expedition: { ...s.expedition!, layer: 1 } }, wBoss).ok).toBe(true);

    const res = challengeExpeditionBoss(s, wBoss);
    expect(res.ok).toBe(true);
    expect(res.pending).not.toBeNull();
    expect(expeditionView(res.state, wBoss)?.canExtract).toBe(false);
    const done = resolvePending(res.state, wBoss, res.pending!, 0);
    expect(done.state.expedition?.activeNode).toBeNull();
    expect(done.state.attrs.lingshi).toBeGreaterThan(res.state.attrs.lingshi);
    expect(expeditionView(done.state, wBoss)?.bossAvailable).toBe(false);
  });
});

function exploreRun(state: ReturnType<typeof baseState>) {
  const r = exploreExpeditionNode(state, world, 0);
  return [r.state, world, r.pending!, 0] as const;
}

function exploreExpeditionNodeAndResolve(state: ReturnType<typeof baseState>, w: World, eventId: string) {
  // 用指定 lethal 池直接构造 pending 走 resolvePending 结算收尾
  const def = w.events.find((e) => e.id === eventId)!;
  const pending = {
    def,
    view: { id: def.id, kind: def.kind, title: def.title, text: def.text, choices: [] },
    remainingDays: 0,
    pools: ['cm_exp_test_l1'],
    cultivation: 0,
    eventChance: 0,
    minGap: 0,
    npcName: null,
    conflict: null,
  };
  return resolvePending(state, w, pending, 0);
}
