import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { craft } from '../src/core/art';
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

/** 五图铺开 4/5：沧溟联合走查——结构、门槛、目标事件必遇与五章真实可达 */
const world = loadWorld('xiandao');
const ABBR = 'cm';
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

describe('沧溟 五图铺开结构与门槛', () => {
  it('22 地点、4 区域 + 1 秘境、15 主线 + 固定配置齐全', () => {
    expect(Object.keys(world.map.nodes)).toHaveLength(18);
    expect(world.submaps).toHaveLength(1);
    const submap = world.submaps[0]!;
    expect(submap.id).toBe('cm_guixu');
    expect(Object.keys(submap.graph.nodes)).toHaveLength(4);

    const unlocks = Object.fromEntries(world.regions.map((region) => [region.id, region.unlock ?? null]));
    expect(unlocks).toEqual({
      xiancheng: null,
      hangdao: 'quest.q_main_cm_03',
      haishi: 'quest.q_main_cm_06',
      haiyan: 'quest.q_main_cm_09',
    });
    expect(world.map.nodes.node_cm_eye?.submap).toBe('cm_guixu');
    expect(world.map.nodes.node_cm_eye?.submapCond).toBe('quest.q_main_cm_12');

    const mainQuests = world.quests.filter((quest) => quest.id.startsWith(MAIN));
    expect(mainQuests).toHaveLength(15);
    for (const [index, id] of MAIN_IDS.entries()) {
      const def = world.quests.find((quest) => quest.id === id);
      expect(def, id).toBeDefined();
      expect(def?.chapter).toBe(Math.floor(index / 3) + 1);
      expect(def?.ring).toBe((index % 3) + 1);
    }
    expect(world.quests.filter((quest) => quest.hook).map((quest) => quest.hook).sort()).toEqual([
      'hk_cm_ch1',
      'hk_cm_ch2',
      'hk_cm_ch3',
      'hk_cm_ch4',
      'hk_cm_ch5',
    ]);
    expect(world.hooks.filter((hook) => hook.id.startsWith('hk_cm_'))).toHaveLength(5);
    expect(world.events.filter((event) => event.once).length).toBeGreaterThanOrEqual(6);
    expect(world.npcs).toHaveLength(8);
    for (const id of [
      'npc_cm_elder',
      'npc_cm_harbormaster',
      'npc_cm_diver',
      'npc_cm_merchant',
      'npc_cm_keeper',
      'npc_cm_fisher',
      'npc_cm_alchemist',
      'npc_cm_shipwright',
    ]) {
      expect(world.npcs.some((npc) => npc.id === id), id).toBe(true);
    }
    // 保留原 19 条对话卡；第二阶段 Task 8.2 对话 2.0 允许新增样板对话
    expect(world.dialogues.length).toBeGreaterThanOrEqual(19);
    expect(world.quests.filter((quest) => quest.id.startsWith('q_cm_')).length).toBeGreaterThanOrEqual(3);
  });

  it('旧 16 事件与旧 6 NPC 保留、旧 3 任务废弃', () => {
    const oldEvents = [
      'ev_cm_immortal', 'ev_cm_city_rule', 'ev_cm_tide', 'ev_cm_reef_pearl', 'ev_cm_fair_trade',
      'ev_cm_wreck_hold', 'ev_cm_eye_whisper', 'ev_cm_terrace_salt', 'ev_cm_terrace_pest',
      'ev_cm_pagoda_script', 'ev_cm_peak_tide', 'ev_cm_village_net', 'ev_cm_voyage',
      'cf_cm_pirate', 'cf_cm_serpent', 'cf_cm_eye_ward',
    ];
    for (const id of oldEvents) expect(world.events.some((event) => event.id === id), id).toBe(true);
    for (const id of ['q_cm_main', 'q_cm_wreck', 'q_cm_terrace']) {
      expect(world.quests.some((quest) => quest.id === id), id).toBe(false);
    }
  });

  it('区域解锁与子图门槛按主线推进：可见节点 5 → 11 → 15 → 18', () => {
    let state = syncQuests(base(), world.quests, { kind: 'none' }, world).state;
    expect(visibleNodes(world, state).size).toBe(5);

    const advance = (...signals: QuestSignal[]): void => {
      for (const signal of signals) {
        state = syncQuests(state, world.quests, signal, world).state;
        state = syncQuests(state, world.quests, { kind: 'none' }, world).state;
      }
    };

    advance(
      { kind: 'travel', node: 'node_cm_jiangjing' },
      { kind: 'talk', npc: 'npc_cm_keeper' },
      { kind: 'event', eventId: 'ev_cm_tide_class' },
    );
    expect(state.quests[`${MAIN}03`]?.status).toBe('done');
    expect(visibleNodes(world, state).size).toBe(11);
    expect(canEnterSubmap(world, state, 'node_cm_eye')).toBe(false);

    advance(
      { kind: 'travel', node: 'node_cm_terrace' },
      { kind: 'talk', npc: 'npc_cm_diver' },
      { kind: 'craft', item: 'item_qi_pill' },
    );
    expect(visibleNodes(world, state).size).toBe(15);

    advance(
      { kind: 'travel', node: 'node_cm_fair' },
      { kind: 'talk', npc: 'npc_cm_merchant' },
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
      { kind: 'travel', node: 'node_cm_anjao' },
      { kind: 'talk', npc: 'npc_cm_harbormaster' },
      { kind: 'event', eventId: 'cf_cm_serpent' },
    );
    expect(canEnterSubmap(world, state, 'node_cm_eye')).toBe(true);
    const atEye: GameState = { ...state, location: 'node_cm_eye' };
    const inside = enterSubmap(atEye, world, 'cm_guixu');
    expect(inside?.location).toBe('node_cm_tidgate');
    expect(inside?.submapId).toBe('cm_guixu');
    expect(inside?.nodes.node_cm_pearlcorridor?.explore).toBe('known');
  });

  it('子图目标指引：界域指入口，进入后指潮祭坛', () => {
    const task = questTasks(world.quests.find((quest) => quest.id === `${MAIN}13`)!)[0]!;
    const outside = questTaskGuidance(task, world, base());
    expect(outside?.nodeId).toBe('node_cm_eye');
    expect(outside?.text).toBe('经「海眼」进入「归墟海眼」');

    const insideState: GameState = {
      ...base('node_cm_pearlcorridor'),
      submapId: 'cm_guixu',
      submapReturn: 'node_cm_eye',
    };
    const inside = questTaskGuidance(
      questTasks(world.quests.find((quest) => quest.id === `${MAIN}14`)!)[0]!,
      world,
      insideState,
    );
    expect(inside?.nodeId).toBe('node_cm_tidealtar');
    expect(inside?.text).toContain('前往「潮祭坛」执行「探索」触发');
  });

  it('海蛇：任务点名事件必遇，符纸定身按 art.talisman ≥ 2 显示', () => {
    const state: GameState = {
      ...base('node_cm_anjao'),
      day: 160,
      attrs: { ...base('node_cm_anjao').attrs, qili: 42 },
      quests: {
        [`${MAIN}10`]: { status: 'done', progress: {} },
        [`${MAIN}11`]: { status: 'done', progress: {} },
        [`${MAIN}12`]: { status: 'active', progress: {} },
      },
      flags: { cm_ready_serpent: 1 },
    };
    const rolled = performAction(state, world, 'gather');
    if (!rolled.ok) throw new Error('行动失败');
    expect(rolled.pending?.def.id).toBe('cf_cm_serpent');
    expect(rolled.pending?.def.enemy?.name).toBe('青鳞海蛇');
    expect(rolled.pending?.def.rounds).toBe(5);
    expect(rolled.pending?.view.choices.map((choice) => choice.label)).not.toContain('符纸定身');
    expect(rolled.pending?.view.choices.map((choice) => choice.label)).toContain('缓缓后退');

    const withTalisman: GameState = { ...state, arts: { talisman: { level: 2, exp: 0 } } };
    const rolled2 = performAction(withTalisman, world, 'gather');
    if (!rolled2.ok) throw new Error('行动失败');
    expect(rolled2.pending?.view.choices.map((choice) => choice.label)).toContain('符纸定身');
  });
});

describe('沧溟 主线真实操作五章', () => {
  it.each([20261219, 20262196])('种子 %i 用真实操作走完 15 环并筑基', (seed) => {
    const state = playThrough(seed);
    expect(state.realm).toBeGreaterThanOrEqual(4);
    for (const id of MAIN_IDS) expect(state.quests[id]?.status, id).toBe('done');
    expect(state.flags.cm_foundation).toBe(1);
    expect(state.npcs.npc_cm_keeper?.alive ?? false).toBe(true);
    expect(state.npcs.npc_cm_merchant?.alive ?? false).toBe(true);
  });

  it('关键 NPC 对话卡可抽到并结算', () => {
    const state = base('node_cm_pagoda');
    const card = pickDialogue(state, world, 'npc_cm_keeper', Rng.create(3));
    expect(card?.npc).toBe('npc_cm_keeper');
    const view = presentDialogue(state, card!, '守塔人', '镇海塔');
    expect(view.text).toContain('守塔人');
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
    daotuId: 'dandu',
    startNode: world.startNode,
    knownNodes: neighbors(world.map, world.startNode),
    initial: world.initial,
    now: 0,
  });

  const sync = (signal: QuestSignal = { kind: 'none' }): void => {
    state = syncQuests(state, world.quests, signal, world).state;
  };
  const settle = (): void => {
    for (let guard = 0; guard < 160; guard++) {
      const pending = restorePending(state, world);
      if (!pending) return;
      /** 谨慎散修：避开扣灵石 / 扣物品的选项 */
      const drains = (effect: { target: string; op: string }): boolean =>
        effect.op === 'sub' && (effect.target === 'g.attrs.lingshi' || effect.target.startsWith('item.'));
      const safeChoice = pending.view.choices.find((candidate) => {
        const raw = pending.def.choices[candidate.index];
        const all = [
          ...(raw?.cost ?? []),
          ...(raw?.effects ?? []),
          ...(raw?.success ?? []),
          ...(raw?.failure ?? []),
        ];
        return !all.some(drains);
      });
      const choice = safeChoice ?? pending.view.choices[0];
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
  const grassCount = (): number => state.inventory.filter((item) => item.defId === 'item_qi_grass').length;
  const buyGrass = (count: number): void => {
    for (let index = 0; index < count; index++) {
      const row = shopRows(state, world, state.location).find((entry) => entry.itemId === 'item_qi_grass');
      if (!row) throw new Error('仙城缺少凝气草');
      if (state.attrs.lingshi < row.price) throw new Error(`灵石不足买草：${state.attrs.lingshi} < ${row.price}`);
      const bought = buyItem(state, world, state.location, row.index);
      if (!bought.ok) throw new Error(`买草失败：${bought.reason}`);
      state = bought.state;
    }
  };

  sync();
  expect(state.quests[`${MAIN}01`]?.status).toBe('active');

  /** 第一章：讲经台认门 → 镇海塔守塔人 → 讲经台听潮课抄录 */
  move('node_cm_jiangjing');
  expect(state.quests[`${MAIN}01`]?.status).toBe('done');
  move('node_cm_pagoda');
  talk('npc_cm_keeper');
  expect(state.quests[`${MAIN}02`]?.status).toBe('done');
  expect(state.flags.cm_ready_lecture).toBe(1);
  move('node_cm_jiangjing');
  expect(state.quests[`${MAIN}03`]?.status).toBe('done');

  /** 第二章：灵田岛 → 珊瑚礁采珠女 → 仙城买草、丹楼炼丹 */
  move('node_cm_terrace');
  move('node_cm_reef');
  talk('npc_cm_diver');
  expect(state.quests[`${MAIN}05`]?.status).toBe('done');
  for (let guard = 0; guard < 30 && state.quests[`${MAIN}06`]?.status !== 'done'; guard++) {
    if (grassCount() < 2) {
      if (state.location !== 'node_cm_city') move('node_cm_city');
      buyGrass(2 - grassCount());
    }
    if (state.location !== 'node_cm_danlou') move('node_cm_danlou');
    if (state.attrs.qili < 2) rest(120);
    const result = craft(state, world, 'rc_qi_pill', 'wen');
    if (!result.ok) throw new Error(`炼丹失败：${result.reason}`);
    state = result.state;
    sync(result.item ? { kind: 'craft', item: result.item.defId } : { kind: 'none' });
    sync();
  }
  expect(state.quests[`${MAIN}06`]?.status).toBe('done');

  /** 第三章：海市行价 → 海市行商 → 海市买炉 */
  move('node_cm_fair');
  talk('npc_cm_merchant');
  const furnace = shopRows(state, world, state.location).find((row) => row.itemId === 'item_alchemy_furnace');
  if (!furnace) throw new Error('海市缺少青铜丹炉');
  expect(state.attrs.lingshi).toBeGreaterThanOrEqual(furnace.price);
  const bought = buyItem(state, world, state.location, furnace.index);
  if (!bought.ok) throw new Error(`买炉失败：${bought.reason}`);
  state = bought.state;
  sync();
  sync();
  expect(state.quests[`${MAIN}09`]?.status).toBe('done');

  /** 第四章：暗礁探路 → 港务问潮 → 暗礁湾斩潮蛇（C-012 多回合） */
  move('node_cm_anjao');
  move('node_cm_harbor');
  talk('npc_cm_harbormaster');
  move('node_cm_anjao');
  for (let guard = 0; guard < 6 && state.quests[`${MAIN}12`]?.status !== 'done'; guard++) {
    act('gather');
  }
  expect(state.quests[`${MAIN}12`]?.status).toBe('done');

  /** 第五章：海眼入归墟海眼 → 潮祭坛取潮珠 → 筑基 */
  move('node_cm_eye');
  expect(canEnterSubmap(world, state, 'node_cm_eye')).toBe(true);
  const inside = enterSubmap(state, world, 'cm_guixu');
  if (!inside) throw new Error('无法进入归墟海眼');
  state = inside;
  sync({ kind: 'travel', node: state.location });
  settle();
  sync();
  expect(state.quests[`${MAIN}13`]?.status).toBe('done');

  move('node_cm_tidealtar');
  expect(state.quests[`${MAIN}14`]?.status).toBe('done');

  move('node_cm_ruinheart');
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
