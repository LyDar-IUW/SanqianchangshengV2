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
import {
  advanceBackground,
  performAction,
  resolvePending,
  restorePending,
  travelTo,
} from '../src/core/sim';
import { createInitialState, type GameState } from '../src/core/state';

/** 五图铺开 1/5：灵山·世家联合走查——结构、门槛、目标事件必遇与五章真实可达 */
const world = loadWorld('shijia');
const ABBR = 'sj';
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

describe('灵山·世家 五图铺开结构与门槛', () => {
  it('22 地点、4 区域 + 1 秘境、15 主线 + 固定配置齐全', () => {
    expect(Object.keys(world.map.nodes)).toHaveLength(18);
    expect(world.submaps).toHaveLength(1);
    const submap = world.submaps[0]!;
    expect(submap.id).toBe('sj_guihunzhong');
    expect(Object.keys(submap.graph.nodes)).toHaveLength(4);

    const unlocks = Object.fromEntries(world.regions.map((region) => [region.id, region.unlock ?? null]));
    expect(unlocks).toEqual({
      neiyuan: null,
      yaogu: 'quest.q_main_sj_03',
      shanfang: 'quest.q_main_sj_06',
      jindi: 'quest.q_main_sj_09',
    });
    expect(world.map.nodes.node_sj_ruin?.submap).toBe('sj_guihunzhong');
    expect(world.map.nodes.node_sj_ruin?.submapCond).toBe('quest.q_main_sj_12');

    const mainQuests = world.quests.filter((quest) => quest.id.startsWith(MAIN));
    expect(mainQuests).toHaveLength(15);
    for (const [index, id] of MAIN_IDS.entries()) {
      const def = world.quests.find((quest) => quest.id === id);
      expect(def, id).toBeDefined();
      expect(def?.chapter).toBe(Math.floor(index / 3) + 1);
      expect(def?.ring).toBe((index % 3) + 1);
    }
    expect(world.quests.filter((quest) => quest.hook).map((quest) => quest.hook).sort()).toEqual([
      'hk_sj_ch1',
      'hk_sj_ch2',
      'hk_sj_ch3',
      'hk_sj_ch4',
      'hk_sj_ch5',
    ]);
    expect(world.hooks.filter((hook) => hook.id.startsWith('hk_sj_'))).toHaveLength(5);

    /** 6 条 once、6 位旧 NPC 保留、8 位 NPC、19 张对话卡 */
    expect(world.events.filter((event) => event.once).length).toBeGreaterThanOrEqual(6);
    expect(world.npcs).toHaveLength(8);
    for (const id of [
      'npc_sj_elder',
      'npc_sj_teacher',
      'npc_sj_sister',
      'npc_sj_steward',
      'npc_sj_guest',
      'npc_sj_keeper',
    ]) {
      expect(world.npcs.some((npc) => npc.id === id), id).toBe(true);
    }
    expect(world.dialogues).toHaveLength(19);
  });

  it('旧 16 事件保留、旧 3 任务废弃、旧事件池仍可承载', () => {
    const oldEvents = [
      'cf_sj_beast', 'cf_sj_duel', 'cf_sj_ward', 'ev_sj_allowance', 'ev_sj_caravan',
      'ev_sj_cold', 'ev_sj_elders', 'ev_sj_exam', 'ev_sj_fair', 'ev_sj_guest',
      'ev_sj_harvest', 'ev_sj_herb', 'ev_sj_ledger', 'ev_sj_shadow', 'ev_sj_tablet',
      'ev_sj_view',
    ];
    for (const id of oldEvents) expect(world.events.some((event) => event.id === id), id).toBe(true);
    for (const id of ['q_sj_main', 'q_sj_garden', 'q_sj_ruin']) {
      expect(world.quests.some((quest) => quest.id === id), id).toBe(false);
    }
    expect(world.quests.filter((quest) => quest.id.startsWith('q_sj_'))).toHaveLength(3);
  });

  it('区域解锁与子图门槛按主线推进：可见节点 5 → 9 → 13 → 18', () => {
    let state = syncQuests(base(), world.quests, { kind: 'none' }, world).state;
    expect(visibleNodes(world, state).size).toBe(5);

    const advance = (...signals: QuestSignal[]): void => {
      for (const signal of signals) {
        state = syncQuests(state, world.quests, signal, world).state;
        state = syncQuests(state, world.quests, { kind: 'none' }, world).state;
      }
    };

    advance(
      { kind: 'travel', node: 'node_sj_school' },
      { kind: 'talk', npc: 'npc_sj_teacher' },
      { kind: 'event', eventId: 'ev_sj_exam' },
    );
    expect(state.quests[`${MAIN}03`]?.status).toBe('done');
    expect(visibleNodes(world, state).size).toBe(9);
    expect(canEnterSubmap(world, state, 'node_sj_ruin')).toBe(false);

    advance(
      { kind: 'travel', node: 'node_sj_garden' },
      { kind: 'talk', npc: 'npc_sj_sister' },
      { kind: 'craft', item: 'item_qi_pill' },
    );
    expect(visibleNodes(world, state).size).toBe(13);

    advance(
      { kind: 'travel', node: 'node_sj_villa' },
      { kind: 'talk', npc: 'npc_sj_steward' },
      { kind: 'none' },
    );
    // 买炉为 collect：用持有量直接满足
    state = {
      ...state,
      inventory: [{ uid: 'furnace', defId: 'item_alchemy_furnace', quality: 'lower', affixes: [] }],
    };
    advance({ kind: 'none' });
    expect(state.quests[`${MAIN}09`]?.status).toBe('done');
    expect(visibleNodes(world, state).size).toBe(18);

    advance(
      { kind: 'travel', node: 'node_sj_yangwu' },
      { kind: 'talk', npc: 'npc_sj_guest' },
      { kind: 'event', eventId: 'cf_sj_beast' },
    );
    expect(canEnterSubmap(world, state, 'node_sj_ruin')).toBe(true);
    const atRuin: GameState = { ...state, location: 'node_sj_ruin' };
    const inside = enterSubmap(atRuin, world, 'sj_guihunzhong');
    expect(inside?.location).toBe('node_sj_tombgate');
    expect(inside?.submapId).toBe('sj_guihunzhong');
    /** 进入秘境即揭示起始点相邻节点，玩家才能继续走到石室 / 族碑 / 冢心 */
    expect(inside?.nodes.node_sj_tombchamber?.explore).toBe('known');
  });

  it('子图目标指引：界域指入口，进入后指节点', () => {
    const task = questTasks(world.quests.find((quest) => quest.id === `${MAIN}13`)!)[0]!;
    const outside = questTaskGuidance(task, world, base());
    expect(outside?.nodeId).toBe('node_sj_ruin');
    expect(outside?.text).toBe('经「旧族陵」进入「归魂冢」');

    const insideState: GameState = {
      ...base('node_sj_tombgate'),
      submapId: 'sj_guihunzhong',
      submapReturn: 'node_sj_ruin',
    };
    const inside = questTaskGuidance(
      questTasks(world.quests.find((quest) => quest.id === `${MAIN}14`)!)[0]!,
      world,
      insideState,
    );
    expect(inside?.nodeId).toBe('node_sj_tombtablet');
    expect(inside?.text).toContain('执行「探索」触发');
  });

  it('禁地妖兽：任务点名事件必遇，符纸定身按 art.talisman ≥ 2 显示', () => {
    const state: GameState = {
      ...base('node_sj_backhill'),
      day: 120,
      attrs: { ...base('node_sj_backhill').attrs, qili: 40 },
      quests: {
        [`${MAIN}10`]: { status: 'done', progress: {} },
        [`${MAIN}11`]: { status: 'done', progress: {} },
        [`${MAIN}12`]: { status: 'active', progress: {} },
      },
      flags: { sj_trial_ready: 1 },
    };
    const rolled = performAction(state, world, 'gather');
    expect(rolled.ok).toBe(true);
    if (!rolled.ok) return;
    expect(rolled.pending?.def.id).toBe('cf_sj_beast');
    expect(rolled.pending?.def.enemy?.name).toBe('骨刺山魈');
    expect(rolled.pending?.view.choices.map((choice) => choice.label)).not.toContain('符纸定身');
    expect(rolled.pending?.view.choices.map((choice) => choice.label)).toContain('退守石牌');

    const withTalisman: GameState = { ...state, arts: { talisman: { level: 2, exp: 0 } } };
    const rolled2 = performAction(withTalisman, world, 'gather');
    if (!rolled2.ok) throw new Error('行动失败');
    expect(rolled2.pending?.view.choices.map((choice) => choice.label)).toContain('符纸定身');
  });
});

describe('灵山·世家 主线真实操作五章', () => {
  it.each([20261219, 20262196])('种子 %i 用真实操作走完 15 环并筑基', (seed) => {
    const state = playThrough(seed);
    expect(state.realm).toBeGreaterThanOrEqual(4);
    for (const id of MAIN_IDS) expect(state.quests[id]?.status, id).toBe('done');
    expect(state.flags.sj_foundation).toBe(1);
    expect(state.npcs.npc_sj_teacher?.alive ?? false).toBe(true);
    expect(state.npcs.npc_sj_sister?.alive ?? false).toBe(true);
    /** 支线：药园私账与旁支月例在主线途中被任务点名事件自然触发完成 */
    expect(state.quests.q_sj_sister_ledger?.status).toBe('done');
    expect(state.quests.q_sj_kin_stipend?.status).toBe('done');
  });

  it('关键 NPC 对话卡可抽到，且 once 耗尽后由兜底寒暄补位', () => {
    const state = base('node_sj_school');
    const card = pickDialogue(state, world, 'npc_sj_teacher', Rng.create(3));
    expect(card?.npc).toBe('npc_sj_teacher');
    const view = presentDialogue(state, card!, '沈教习', '族学');
    expect(view.text).toContain('沈教习');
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
      /** 多回合冲突的中间回合不派发任务事件信号 */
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

  /** 第一章：族学认路 → 沈教习 → 族学月考 */
  move('node_sj_school');
  expect(state.quests[`${MAIN}01`]?.status).toBe('done');
  talk('npc_sj_teacher');
  expect(state.quests[`${MAIN}02`]?.status).toBe('done');
  expect(state.flags.sj_ready_exam).toBe(1);
  act('visit');
  expect(state.quests[`${MAIN}03`]?.status).toBe('done');

  /** 第二章：药园报到 → 陈清漪 → 种药炼丹 */
  move('node_sj_garden');
  talk('npc_sj_sister');
  for (let guard = 0; guard < 30 && state.quests[`${MAIN}06`]?.status !== 'done'; guard++) {
    if (state.location !== 'node_sj_garden') move('node_sj_garden');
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
    move('node_sj_yaolu');
    if (state.attrs.qili < 2) rest(120);
    const result = craft(state, world, 'rc_qi_pill', 'wen');
    if (!result.ok) throw new Error(`炼丹失败：${result.reason}`);
    state = result.state;
    sync(result.item ? { kind: 'craft', item: result.item.defId } : { kind: 'none' });
    sync();
  }
  expect(state.quests[`${MAIN}06`]?.status).toBe('done');

  /** 第三章：山脚别业 → 藏库对账 → 买炉 */
  move('node_sj_villa');
  move('node_sj_vault');
  talk('npc_sj_steward');
  move('node_sj_villa');
  const furnace = shopRows(state, world, state.location).find((row) => row.itemId === 'item_alchemy_furnace');
  if (!furnace) throw new Error('山脚别业缺少青铜丹炉');
  expect(state.attrs.lingshi).toBeGreaterThanOrEqual(furnace.price);
  const bought = buyItem(state, world, state.location, furnace.index);
  if (!bought.ok) throw new Error(`买炉失败：${bought.reason}`);
  state = bought.state;
  sync();
  sync();
  expect(state.quests[`${MAIN}09`]?.status).toBe('done');

  /** 第四章：演武堂 → 客卿院 → 禁地妖兽（C-012 多回合） */
  move('node_sj_yangwu');
  move('node_sj_guest');
  talk('npc_sj_guest');
  move('node_sj_backhill');
  for (let guard = 0; guard < 6 && state.quests[`${MAIN}12`]?.status !== 'done'; guard++) {
    act('gather');
  }
  expect(state.quests[`${MAIN}12`]?.status).toBe('done');

  /** 第五章：入归魂冢 → 族碑拓文 → 筑基 */
  move('node_sj_ruin');
  expect(canEnterSubmap(world, state, 'node_sj_ruin')).toBe(true);
  const inside = enterSubmap(state, world, 'sj_guihunzhong');
  if (!inside) throw new Error('无法进入归魂冢');
  state = inside;
  sync({ kind: 'travel', node: state.location });
  settle();
  sync();
  expect(state.quests[`${MAIN}13`]?.status).toBe('done');

  move('node_sj_tombtablet');
  act('explore');
  expect(state.quests[`${MAIN}14`]?.status).toBe('done');

  move('node_sj_tombheart');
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
