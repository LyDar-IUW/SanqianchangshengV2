import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { craft, harvest, plant } from '../src/core/art';
import { xiuweiNeed } from '../src/core/balance';
import { attemptBreakthrough } from '../src/core/breakthrough';
import { pickDialogue, presentDialogue, resolveDialogue } from '../src/core/dialogue';
import { questTaskGuidance } from '../src/core/guidance';
import { neighbors, shortestPath, type MapGraph } from '../src/core/map';
import { questTasks, syncQuests, type QuestSignal } from '../src/core/quest';
import { activeMap, activeWorld, canEnterSubmap, enterSubmap, visibleNodes } from '../src/core/region';
import { Rng } from '../src/core/rng';
import { buyItem, shopRows } from '../src/core/shop';
import { advanceBackground, performAction, resolvePending, restorePending, travelTo } from '../src/core/sim';
import { createInitialState, type GameState } from '../src/core/state';

/** 五图铺开 2/5：人间联合走查——结构、门槛、目标事件必遇与五章真实可达 */
const world = loadWorld('yinshi');
const ABBR = 'rj';
const MAIN = `q_main_${ABBR}_`;
const MAIN_IDS = Array.from({ length: 15 }, (_, index) => `${MAIN}${String(index + 1).padStart(2, '0')}`);

function base(location = world.startNode): GameState {
  return createInitialState({
    seed: 20261219,
    pathId: world.pathId,
    daotuId: 'lianqi',
    startNode: location,
    knownNodes: [],
    now: 0,
  });
}

describe('人间 五图铺开结构与门槛', () => {
  it('22 地点、4 区域 + 1 秘境、15 主线 + 固定配置齐全', () => {
    expect(Object.keys(world.map.nodes)).toHaveLength(18);
    expect(world.submaps).toHaveLength(1);
    const submap = world.submaps[0]!;
    expect(submap.id).toBe('rj_digong');
    expect(Object.keys(submap.graph.nodes)).toHaveLength(4);

    const unlocks = Object.fromEntries(world.regions.map((region) => [region.id, region.unlock ?? null]));
    expect(unlocks).toEqual({
      shanyuan: null,
      xiancheng: 'quest.q_main_rj_03',
      dukou: 'quest.q_main_rj_06',
      huangling: 'quest.q_main_rj_09',
    });
    expect(world.map.nodes.node_rj_tomb?.submap).toBe('rj_digong');
    expect(world.map.nodes.node_rj_tomb?.submapCond).toBe('quest.q_main_rj_12');

    const mainQuests = world.quests.filter((quest) => quest.id.startsWith(MAIN));
    expect(mainQuests).toHaveLength(15);
    for (const [index, id] of MAIN_IDS.entries()) {
      const def = world.quests.find((quest) => quest.id === id);
      expect(def, id).toBeDefined();
      expect(def?.chapter).toBe(Math.floor(index / 3) + 1);
      expect(def?.ring).toBe((index % 3) + 1);
    }
    expect(world.quests.filter((quest) => quest.hook).map((quest) => quest.hook).sort()).toEqual([
      'hk_rj_ch1',
      'hk_rj_ch2',
      'hk_rj_ch3',
      'hk_rj_ch4',
      'hk_rj_ch5',
    ]);
    expect(world.hooks.filter((hook) => hook.id.startsWith('hk_rj_'))).toHaveLength(5);
    expect(world.events.filter((event) => event.once).length).toBeGreaterThanOrEqual(6);
    expect(world.npcs).toHaveLength(8);
    for (const id of [
      'npc_rj_boy',
      'npc_rj_magistrate',
      'npc_rj_scholar',
      'npc_rj_boatman',
      'npc_rj_monk',
      'npc_rj_general',
      'npc_rj_smith',
      'npc_rj_apothecary',
    ]) {
      expect(world.npcs.some((npc) => npc.id === id), id).toBe(true);
    }
    expect(world.dialogues).toHaveLength(19);
    expect(world.quests.filter((quest) => quest.id.startsWith('q_rj_'))).toHaveLength(3);
  });

  it('旧 16 事件与旧 6 NPC 保留、旧 3 任务废弃', () => {
    const oldEvents = [
      'cf_rj_bandits', 'cf_rj_spirit', 'ev_rj_academy_debate', 'ev_rj_battle_bones', 'ev_rj_edict',
      'ev_rj_famine', 'ev_rj_ferry_boat', 'ev_rj_guest', 'ev_rj_harvest', 'ev_rj_market_tea',
      'ev_rj_peak_river', 'ev_rj_post_rider', 'ev_rj_road_refugee', 'ev_rj_season',
      'ev_rj_temple_bell', 'ev_rj_tomb_guard',
    ];
    for (const id of oldEvents) expect(world.events.some((event) => event.id === id), id).toBe(true);
    for (const id of ['q_rj_main', 'q_rj_academy', 'q_rj_battle']) {
      expect(world.quests.some((quest) => quest.id === id), id).toBe(false);
    }
  });

  it('区域解锁与子图门槛按主线推进：可见节点 5 → 10 → 15 → 18', () => {
    let state = syncQuests(base(), world.quests, { kind: 'none' }, world).state;
    expect(visibleNodes(world, state).size).toBe(5);

    const advance = (...signals: QuestSignal[]): void => {
      for (const signal of signals) {
        state = syncQuests(state, world.quests, signal, world).state;
        state = syncQuests(state, world.quests, { kind: 'none' }, world).state;
      }
    };

    advance(
      { kind: 'travel', node: 'node_rj_temple' },
      { kind: 'talk', npc: 'npc_rj_monk' },
      { kind: 'event', eventId: 'ev_rj_scripture' },
    );
    expect(state.quests[`${MAIN}03`]?.status).toBe('done');
    expect(visibleNodes(world, state).size).toBe(10);
    expect(canEnterSubmap(world, state, 'node_rj_tomb')).toBe(false);

    advance(
      { kind: 'travel', node: 'node_rj_market' },
      { kind: 'talk', npc: 'npc_rj_apothecary' },
      { kind: 'craft', item: 'item_qi_pill' },
    );
    expect(visibleNodes(world, state).size).toBe(15);

    advance(
      { kind: 'travel', node: 'node_rj_ferry' },
      { kind: 'talk', npc: 'npc_rj_boatman' },
      { kind: 'none' },
    );
    state = {
      ...state,
      inventory: [{ uid: 'furnace', defId: 'item_alchemy_furnace', quality: 'lower', affixes: [] }],
    };
    advance({ kind: 'none' });
    expect(state.quests[`${MAIN}09`]?.status).toBe('done');
    expect(visibleNodes(world, state).size).toBe(18);

    advance(
      { kind: 'travel', node: 'node_rj_battlefield' },
      { kind: 'talk', npc: 'npc_rj_general' },
      { kind: 'event', eventId: 'cf_rj_spirit' },
    );
    expect(canEnterSubmap(world, state, 'node_rj_tomb')).toBe(true);
    const atTomb: GameState = { ...state, location: 'node_rj_tomb' };
    const inside = enterSubmap(atTomb, world, 'rj_digong');
    expect(inside?.location).toBe('node_rj_palacegate');
    expect(inside?.submapId).toBe('rj_digong');
    expect(inside?.nodes.node_rj_passage?.explore).toBe('known');
  });

  it('子图目标指引：界域指入口，进入后指石门', () => {
    const task = questTasks(world.quests.find((quest) => quest.id === `${MAIN}13`)!)[0]!;
    const outside = questTaskGuidance(task, world, base());
    expect(outside?.nodeId).toBe('node_rj_tomb');
    expect(outside?.text).toBe('经「皇陵外垣」进入「陵下地宫」');

    const insideState: GameState = {
      ...base('node_rj_passage'),
      submapId: 'rj_digong',
      submapReturn: 'node_rj_tomb',
    };
    const inside = questTaskGuidance(
      questTasks(world.quests.find((quest) => quest.id === `${MAIN}14`)!)[0]!,
      world,
      insideState,
    );
    expect(inside?.nodeId).toBe('node_rj_stonedoor');
    expect(inside?.text).toContain('前往「石门」执行「探索」触发');
  });

  it('战魂：任务点名事件必遇，符纸镇魂按 art.talisman ≥ 2 显示', () => {
    const state: GameState = {
      ...base('node_rj_battlefield'),
      day: 120,
      attrs: { ...base('node_rj_battlefield').attrs, qili: 45 },
      quests: {
        [`${MAIN}10`]: { status: 'done', progress: {} },
        [`${MAIN}11`]: { status: 'done', progress: {} },
        [`${MAIN}12`]: { status: 'active', progress: {} },
      },
      flags: { rj_ready_battle: 1 },
    };
    const rolled = performAction(state, world, 'explore');
    if (!rolled.ok) throw new Error('行动失败');
    expect(rolled.pending?.def.id).toBe('cf_rj_spirit');
    expect(rolled.pending?.def.enemy?.name).toBe('残甲战魂');
    expect(rolled.pending?.view.choices.map((choice) => choice.label)).not.toContain('符纸镇魂');
    expect(rolled.pending?.view.choices.map((choice) => choice.label)).toContain('退回战场外');

    const withTalisman: GameState = { ...state, arts: { talisman: { level: 2, exp: 0 } } };
    const rolled2 = performAction(withTalisman, world, 'explore');
    if (!rolled2.ok) throw new Error('行动失败');
    expect(rolled2.pending?.view.choices.map((choice) => choice.label)).toContain('符纸镇魂');
  });
});

describe('人间 主线真实操作五章', () => {
  it.each([20261219, 20262196])('种子 %i 用真实操作走完 15 环并筑基', (seed) => {
    const state = playThrough(seed);
    expect(state.realm).toBeGreaterThanOrEqual(4);
    for (const id of MAIN_IDS) expect(state.quests[id]?.status, id).toBe('done');
    expect(state.flags.rj_foundation).toBe(1);
    expect(state.npcs.npc_rj_monk?.alive ?? false).toBe(true);
    expect(state.npcs.npc_rj_general?.alive ?? false).toBe(true);
  });

  it('关键 NPC 对话卡可抽到并结算', () => {
    const state = base('node_rj_temple');
    const card = pickDialogue(state, world, 'npc_rj_monk', Rng.create(3));
    expect(card?.npc).toBe('npc_rj_monk');
    const view = presentDialogue(state, card!, '寺中老僧', '山寺');
    expect(view.text).toContain('寺中老僧');
    const choice = view.choices[0]!;
    const resolved = resolveDialogue(state, card!, choice.index, Rng.create(3), world);
    expect(resolved.state.eventLog[card!.id]).toBeGreaterThanOrEqual(0);
  });
});

function pathBetween(state: GameState, destination: string): string[] {
  const graph: MapGraph = activeMap(world, state).graph;
  const path = shortestPath(graph, state.location, destination);
  if (!path) throw new Error(`路线不存在：${state.location} → ${destination}`);
  return path;
}

function playThrough(seed: number): GameState {
  let state = createInitialState({
    seed,
    pathId: world.pathId,
    daotuId: 'lianqi',
    startNode: world.startNode,
    knownNodes: neighbors(world.map, world.startNode),
    initial: world.initial,
    now: 0,
  });

  const sync = (signal: QuestSignal = { kind: 'none' }): void => {
    state = syncQuests(state, world.quests, signal, world).state;
  };
  const settle = (): void => {
    for (let guard = 0; guard < 140; guard++) {
      const pending = restorePending(state, world);
      if (!pending) return;
      const choice = pending.view.choices[0];
      if (!choice) throw new Error(`事件没有可用选项：${pending.def.id}`);
      const resolved = resolvePending(state, world, pending, choice.index);
      state = resolved.state;
      if (resolved.conflict && resolved.conflict.outcome === 'continue') continue;
      sync({ kind: 'event', eventId: pending.def.id });
      sync();
    }
    throw new Error('事件未收敛');
  };
  const move = (destination: string): void => {
    const path = pathBetween(state, destination);
    for (const node of path.slice(1)) {
      expect(visibleNodes(world, state).has(node), node).toBe(true);
      const moved = travelTo(state, activeWorld(world, state), node);
      if (!moved.ok) throw new Error(`旅行失败 ${node} ${moved.reason}`);
      state = moved.state;
      sync({ kind: 'travel', node });
      settle();
      sync();
    }
  };
  const talk = (npcId: string): void => {
    const npc = world.npcs.find((entry) => entry.id === npcId);
    if (!npc) throw new Error(`人物不存在 ${npcId}`);
    expect(state.location).toBe(npc.node);
    const rng = new Rng(state.rng);
    const card = pickDialogue(state, world, npcId, rng);
    if (!card) throw new Error(`无可用对话：${npcId}`);
    const view = presentDialogue(state, card, npc.name, state.location);
    const choice = view.choices[0];
    if (!choice) throw new Error(`无可用对话选项：${npcId}`);
    const resolved = resolveDialogue(state, card, choice.index, rng, world);
    state = { ...resolved.state, rng: rng.snapshot() };
    sync({ kind: 'talk', npc: npcId });
    sync();
  };
  const rest = (days: number): void => {
    state = advanceBackground(state, world, days, false).state;
    settle();
    sync();
  };
  const act = (actionId: string): void => {
    const cost = world.actions[actionId]?.qili ?? 2;
    for (let guard = 0; guard < 40 && state.attrs.qili < cost; guard++) rest(120);
    if (state.attrs.qili < cost) throw new Error(`气力不足 ${actionId}`);
    const result = performAction(state, activeWorld(world, state), actionId);
    if (!result.ok) throw new Error(`行动失败 ${actionId}：${result.reason}`);
    state = result.state;
    settle();
    sync();
  };

  sync();
  expect(state.quests[`${MAIN}01`]?.status).toBe('active');

  /** 第一章：山寺认门 → 寺中老僧 → 山寺抄经 */
  move('node_rj_temple');
  expect(state.quests[`${MAIN}01`]?.status).toBe('done');
  talk('npc_rj_monk');
  expect(state.quests[`${MAIN}02`]?.status).toBe('done');
  expect(state.flags.rj_ready_scripture).toBe(1);
  act('visit');
  expect(state.quests[`${MAIN}03`]?.status).toBe('done');

  /** 第二章：集市药摊 → 苏药婆 → 药圃种药、县城炼丹 */
  move('node_rj_market');
  talk('npc_rj_apothecary');
  for (let guard = 0; guard < 30 && state.quests[`${MAIN}06`]?.status !== 'done'; guard++) {
    if (state.location !== 'node_rj_yaopu') move('node_rj_yaopu');
    for (let tries = 0; tries < 3; tries++) {
      if (state.attrs.qili < 2) rest(120);
      const planted = plant(state, world, 'crop_qi_grass');
      if (planted.ok) {
        state = planted.state;
        break;
      }
      rest(30);
    }
    rest(30);
    const harvested = harvest(state, world, 0);
    if (!harvested.ok) continue;
    state = harvested.state;
    move('node_rj_county');
    if (state.attrs.qili < 2) rest(120);
    const result = craft(state, world, 'rc_qi_pill', 'wen');
    if (!result.ok) throw new Error(`炼丹失败：${result.reason}`);
    state = result.state;
    sync(result.item ? { kind: 'craft', item: result.item.defId } : { kind: 'none' });
    sync();
  }
  expect(state.quests[`${MAIN}06`]?.status).toBe('done');

  /** 第三章：渡口看船 → 老艄公 → 县城买炉 */
  move('node_rj_ferry');
  talk('npc_rj_boatman');
  move('node_rj_county');
  const furnace = shopRows(state, world, state.location).find((row) => row.itemId === 'item_alchemy_furnace');
  if (!furnace) throw new Error('县城缺少青铜丹炉');
  expect(state.attrs.lingshi).toBeGreaterThanOrEqual(furnace.price);
  const bought = buyItem(state, world, state.location, furnace.index);
  if (!bought.ok) throw new Error(`买炉失败：${bought.reason}`);
  state = bought.state;
  sync();
  sync();
  expect(state.quests[`${MAIN}09`]?.status).toBe('done');

  /** 第四章：古战场看残甲 → 戍边旧将 → 驱散战魂（C-012 多回合） */
  move('node_rj_battlefield');
  talk('npc_rj_general');
  for (let guard = 0; guard < 6 && state.quests[`${MAIN}12`]?.status !== 'done'; guard++) {
    act('explore');
  }
  expect(state.quests[`${MAIN}12`]?.status).toBe('done');

  /** 第五章：入陵下地宫 → 石门取前朝残卷 → 筑基 */
  move('node_rj_tomb');
  expect(canEnterSubmap(world, state, 'node_rj_tomb')).toBe(true);
  const inside = enterSubmap(state, world, 'rj_digong');
  if (!inside) throw new Error('无法进入陵下地宫');
  state = inside;
  sync({ kind: 'travel', node: state.location });
  settle();
  sync();
  expect(state.quests[`${MAIN}13`]?.status).toBe('done');

  move('node_rj_stonedoor');
  expect(state.quests[`${MAIN}14`]?.status).toBe('done');

  move('node_rj_palaceheart');
  for (let guard = 0; guard < 900; guard++) {
    if (state.realm >= 4) break;
    if (state.realm % 4 === 3 && state.xiuwei >= xiuweiNeed(state.realm)) {
      const breakthrough = attemptBreakthrough(state, world);
      state = breakthrough.state;
      settle();
      sync();
      continue;
    }
    act('seclude');
  }
  expect(state.realm).toBeGreaterThanOrEqual(4);
  sync();
  expect(state.quests[`${MAIN}15`]?.status).toBe('done');
  return state;
}
