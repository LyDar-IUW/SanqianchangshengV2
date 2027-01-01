import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { craft } from '../src/core/art';
import { xiuweiNeed } from '../src/core/balance';
import { attemptBreakthrough } from '../src/core/breakthrough';
import { fallbackDialogue, pickDialogue, presentDialogue, resolveDialogue } from '../src/core/dialogue';
import { isEventAvailable, resolveChoice } from '../src/core/event';
import { availableClues, surveyClue } from '../src/core/clues';
import { SAVE_MAGIC, checksumOf, decodeSave } from '../src/core/save';
import { questTaskGuidance } from '../src/core/guidance';
import { neighbors, shortestPath, type MapGraph } from '../src/core/map';
import { questTasks, syncQuests, type QuestSignal } from '../src/core/quest';
import { activeMap, activeWorld, canEnterSubmap, enterSubmap, exitSubmap, visibleNodes } from '../src/core/region';
import { Rng } from '../src/core/rng';
import { buyItem, shopRows } from '../src/core/shop';
import { advance, advanceBackground, performAction, resolvePending, restorePending, travelTo, type PendingEvent } from '../src/core/sim';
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

/* ============================================================================
 * 第二阶段 Task 10.1：三派分歧新分支真实操作通关、结局后差分与 v23 旧档兼容
 * ============================================================================ */

interface BranchSpec {
  key: 'guard' | 'sail' | 'abyss';
  route: number;
  introId: string;
  endingFlag: string;
  postEventId: string;
}

const BRANCHES: readonly BranchSpec[] = [
  {
    key: 'guard',
    route: 1,
    introId: 'ev_cm_branch_guard_intro',
    endingFlag: 'cm_end_guard',
    postEventId: 'ev_cm_post_guard_patrol',
  },
  {
    key: 'sail',
    route: 2,
    introId: 'ev_cm_branch_sail_intro',
    endingFlag: 'cm_end_sail',
    postEventId: 'ev_cm_post_sail_caravan',
  },
  {
    key: 'abyss',
    route: 3,
    introId: 'ev_cm_branch_abyss_intro',
    endingFlag: 'cm_end_abyss',
    postEventId: 'ev_cm_post_abyss_whisper',
  },
];

/** 跟随多幕链与安全选项把当前所有待决事件结算干净（链内优先选带 next 的推进选项） */
function makeBranchSettler(get: () => GameState, set: (s: GameState) => void) {
  const sync = (signal: QuestSignal = { kind: 'none' }): void => {
    set(syncQuests(get(), world.quests, signal, world).state);
  };
  const settle = (first?: PendingEvent | null): void => {
    let currentPending = first !== undefined ? first : restorePending(get(), world);
    for (let guard = 0; guard < 200; guard += 1) {
      if (!currentPending) return;
      const def = currentPending.def;
      const rawChoices = def.choices;
      const chainChoiceIndex = rawChoices.findIndex((c) => Boolean(c.next));
      const raw =
        chainChoiceIndex >= 0
          ? rawChoices[chainChoiceIndex]
          : rawChoices.find((c) => !c.retreat) ?? rawChoices[0];
      if (!raw) throw new Error(`事件无选项：${def.id}`);
      const idx = rawChoices.indexOf(raw);
      const resolved = resolvePending(get(), world, currentPending, idx);
      set(resolved.state);
      if (resolved.conflict?.outcome === 'continue') {
        currentPending = resolved.pending ?? restorePending(get(), world);
        continue;
      }
      sync({ kind: 'event', eventId: def.id });
      sync();
      if (resolved.chainedNext) {
        currentPending = resolved.chainedNext;
        continue;
      }
      currentPending = resolved.pending ?? restorePending(get(), world);
    }
    throw new Error('分支事件结算未收敛');
  };
  return { sync, settle };
}

function moveReal(
  get: () => GameState,
  set: (s: GameState) => void,
  destination: string,
  sync: (sig: QuestSignal) => void,
  onLeg?: () => void,
): void {
  const path = pathBetween(get(), destination);
  for (const node of path.slice(1)) {
    expect(visibleNodes(world, get()).has(node), `路线节点应可见：${node}`).toBe(true);
    const moved = travelTo(get(), activeWorld(world, get()), node);
    if (!moved.ok) throw new Error(`旅行失败：${node} ${moved.reason}`);
    set(moved.state);
    sync({ kind: 'travel', node });
    onLeg?.();
  }
}

function talkReal(
  get: () => GameState,
  set: (s: GameState) => void,
  npcId: string,
  sync: (sig: QuestSignal) => void,
  onLeg?: () => void,
): void {
  const npc = world.npcs.find((n) => n.id === npcId)!;
  moveReal(get, set, npc.node, sync, onLeg);
  const rng = new Rng(get().rng);
  const card = pickDialogue(get(), world, npcId, rng) ?? fallbackDialogue(npcId, npc.name);
  const resolved = resolveDialogue(get(), card, 0, rng, world);
  set({ ...resolved.state, rng: rng.snapshot() });
  sync({ kind: 'talk', npc: npcId });
  sync({ kind: 'none' });
}

/** 在 state 上抽到指定池的指定普通事件（用 100% 日事件检定跑真实 selectEvent 抽池，结算沿途其它事件） */
function drawEventFromPool(
  get: () => GameState,
  set: (s: GameState) => void,
  pool: string,
  eventId: string,
  sync: (sig: QuestSignal) => void,
  settle: (p?: PendingEvent | null) => void,
  maxDays = 90,
): PendingEvent {
  const recentIds: string[] = [];
  for (let i = 0; i < maxDays; i += 1) {
    const rng = new Rng(get().rng);
    const adv = advance(get(), activeWorld(world, get()), 1, [pool], 0, rng, {
      eventChance: 1,
      minGap: 0,
    });
    set({ ...adv.state, rng: rng.snapshot() });
    recentIds.push(adv.pending?.def.id ?? 'none');
    if (adv.pending && adv.pending.def.id === eventId) return adv.pending;
    settle(adv.pending);
    sync({ kind: 'none' });
  }
  throw new Error(`在池 ${pool} 中 ${maxDays} 日内未抽到目标事件 ${eventId}（近期抽到=${recentIds.slice(0, 12).join(',')}；flags=${JSON.stringify(get().flags)}）`);
}

function playNewBranch(seed: number, branch: BranchSpec): GameState {
  // 先走真实旧五章主线拿到「旧主链全通」档（末段在归墟子图内），退出子图回主图后开新三派分支
  let state = playThrough(seed);
  if (state.submapId) {
    const exited = exitSubmap(state, world);
    if (exited) state = exited;
  }
  const sync = (signal: QuestSignal = { kind: 'none' }): void => {
    state = syncQuests(state, world.quests, signal, world).state;
  };
  const { settle } = makeBranchSettler(() => state, (s) => { state = s; });
  const get = () => state;
  const set = (s: GameState) => { state = s; };
  const onLeg = () => settle();

  // 旧主线已完成的档起初不应已经锁定三派路线
  expect(state.flags.cm_route, '旧主线通关档不应预设新分支路线').toBeUndefined();

  moveReal(get, set, 'node_cm_harbor', sync);
  const choicePending = drawEventFromPool(get, set, 'cm_harbor', 'ev_cm_branch_choice', sync, settle);
  const routeChoice = choicePending.def.choices.findIndex((c) =>
    (c.effects ?? []).some((e) => e.target === 'flag.cm_route' && e.value === branch.route),
  );
  expect(routeChoice, `选路事件应有写入 cm_route=${branch.route} 的选项`).toBeGreaterThanOrEqual(0);
  const afterChoice = resolvePending(state, world, choicePending, routeChoice);
  state = afterChoice.state;
  sync({ kind: 'none' });
  settle(afterChoice.chainedNext ?? afterChoice.pending);

  expect(state.flags.cm_route).toBe(branch.route);
  const prefix = `q_cm2_${branch.key}_`;
  expect(state.quests[`${prefix}01`]?.status).toBe('active');
  for (const other of BRANCHES.filter((b) => b.key !== branch.key)) {
    expect(state.quests[`q_cm2_${other.key}_01`], '未选路线不应接取首环').toBeUndefined();
  }

  // 按 01 → 05 顺序真实执行各环步骤（talk / event / flag 仪式链）
  for (let step = 1; step <= 5; step += 1) {
    const qid = `${prefix}0${step}`;
    const quest = world.quests.find((q) => q.id === qid)!;
    const tasks = questTasks(quest);

    for (let guard = 0; guard < 30 && state.quests[qid]?.status !== 'done'; guard += 1) {
      const progress = state.quests[qid]?.progress ?? {};
      const pendingTask = tasks.find((t) => (progress[t.id] ?? 0) < t.count);
      if (!pendingTask) {
        sync({ kind: 'none' });
        continue;
      }

      if (pendingTask.type === 'talk' && pendingTask.npc) {
        talkReal(get, set, pendingTask.npc, sync, onLeg);
      } else if (pendingTask.type === 'event' && pendingTask.event) {
        const target = world.events.find((e) => e.id === pendingTask.event)!;
        // 任务的 flag 前置（如第 5 环要求仪式完成）若已由前环就绪则直接触发目标事件
        expect(isEventAvailable(state, target, world.tide?.periodDays), `目标事件 cond 应满足：${target.id}`).toBe(true);
        if (pendingTask.node && world.map.nodes[pendingTask.node]) {
          moveReal(get, set, pendingTask.node, sync, onLeg);
        }
        // 旅途中若已触发并结算过该目标事件，此处复核进度避免对 once 事件重复拉取
        sync({ kind: 'none' });
        const latest = state.quests[qid];
        if (!latest || latest.status === 'done' || (latest.progress[pendingTask.id] ?? 0) >= pendingTask.count) {
          continue;
        }
        // 通过目标事件所在池触发（若池内还有其他未完成任务目标先结算它们也推进任务）
        const pool = target.pools[0]!;
        const p = drawEventFromPool(get, set, pool, target.id, sync, settle);
        expect(p.def.id).toBe(target.id);
        settle(p);
        sync({ kind: 'none' });
      } else if (pendingTask.type === 'flag' && pendingTask.flag) {
        const intro = world.events.find((e) => e.id === branch.introId)!;
        const introNode = intro.pools.includes('cm_harbor') ? 'node_cm_harbor' : intro.pools.includes('cm_eye') ? 'node_cm_eye' : 'node_cm_pagoda';
        moveReal(get, set, introNode, sync, onLeg);
        const introPending = drawEventFromPool(
          get,
          set,
          intro.pools[0]!,
          intro.id,
          sync,
          settle,
        );
        // 选第 0 个带 next 的选项进入多幕链
        const startIdx = introPending.def.choices.findIndex((c) => Boolean(c.next));
        expect(startIdx).toBeGreaterThanOrEqual(0);
        const first = resolvePending(state, world, introPending, startIdx);
        state = first.state;
        settle(first.chainedNext ?? first.pending);
        sync({ kind: 'none' });
        expect(state.flags[pendingTask.flag] ?? 0, `仪式链应写入 ${pendingTask.flag}`).toBeGreaterThanOrEqual(pendingTask.count);
      } else if (pendingTask.type === 'reach' && pendingTask.node) {
        moveReal(get, set, pendingTask.node, sync);
      } else {
        throw new Error(`未覆盖的任务步骤类型：${pendingTask.type}`);
      }
      sync({ kind: 'none' });
    }

    expect(state.quests[qid]?.status, `分支任务应完成：${qid}`).toBe('done');
  }

  settle();
  expect(state.pendingEvent).toBeNull();
  return state;
}

describe('第二阶段 Task 10.1：三派新分支主链与结局后差分、旧档兼容', () => {
  for (const branch of BRANCHES) {
    it(`路线 ${branch.key}（cm_route=${branch.route}）真实操作完成 5 环，写入唯一结局 flag 并激活结局后差分内容`, () => {
      const before = playThrough(20261219);
      const renownBefore = before.localRenown['cm_sea'] ?? 0;
      const state = playNewBranch(20261219 + branch.route, branch);

      expect(state.flags[branch.endingFlag]).toBe(1);
      for (const other of BRANCHES.filter((b) => b.key !== branch.key)) {
        expect(state.flags[other.endingFlag], '不同分支结局 flag 互斥').toBeUndefined();
      }
      expect(state.localRenown['cm_sea'] ?? 0, '结局声望奖励生效').toBeGreaterThan(renownBefore);

      // 差分 1：结局后专属世界事件（15 日冷却池）结局前不可用、结局后可用且能结算
      const postEvent = world.events.find((e) => e.id === branch.postEventId)!;
      expect(postEvent.cooldown).toBe(15);
      expect(isEventAvailable(state, postEvent, world.tide?.periodDays)).toBe(true);
      const withoutEnding: GameState = {
        ...state,
        flags: Object.fromEntries(Object.entries(state.flags).filter(([k]) => k !== branch.endingFlag)),
      };
      expect(isEventAvailable(withoutEnding, postEvent, world.tide?.periodDays)).toBe(false);
      const postResolved = resolveChoice(state, postEvent, 0, Rng.create(99), world);
      expect(postResolved.state.eventLog[postEvent.id]).toBe(state.day);

      // 差分 2：结局后专属线索浮现且可真实执行堪舆
      const postClues = (world.clues ?? []).filter((c) => (c.cond ?? '').includes(branch.endingFlag));
      expect(postClues.length, '每个结局至少配 1 条结局后专属线索').toBeGreaterThanOrEqual(1);
      const refreshed = availableClues(
        { ...state, attrs: { ...state.attrs, qili: state.attrs.qiliMax } },
        world,
      );
      const targetClue = postClues[0]!;
      const item = refreshed.find((i) => i.clue.id === targetClue.id);
      expect(item, `结局后线索应出现在传闻列表：${targetClue.id}`).toBeDefined();
      const surveyed = surveyClue(
        { ...state, attrs: { ...state.attrs, qili: state.attrs.qiliMax } },
        world,
        targetClue.id,
      );
      expect(surveyed.ok, `结局后线索可堪舆：${surveyed.reason ?? ''}`).toBe(true);
    });
  }

  it('v23 旧档（旧主线做到第 11 环）迁移到 v24 不丢进度、补默认三字段，且可直接接三派新分支', () => {
    const oldDone = MAIN_IDS.slice(0, 11);
    const legacy: Record<string, unknown> = {
      ...base('node_cm_harbor'),
      version: 23,
      quests: {
        ...Object.fromEntries(oldDone.map((id) => [id, { status: 'done', progress: {} }])),
        [`${MAIN}12`]: { status: 'active', progress: {} },
      },
    };
    delete legacy.clues;
    delete legacy.expedition;
    delete legacy.strategy;
    const payload = JSON.stringify(legacy);
    const text = JSON.stringify({
      magic: SAVE_MAGIC,
      version: 23,
      checksum: checksumOf(payload),
      payload,
    });
    const loaded = decodeSave(text);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    expect(loaded.state.version).toBe(24);
    expect(loaded.state.clues).toEqual([]);
    expect(loaded.state.expedition).toBeNull();
    expect(loaded.state.strategy).toEqual({ enabled: false, rules: [] });
    for (const id of oldDone) expect(loaded.state.quests[id]?.status).toBe('done');

    // 继续推进旧第 12 环任务目标事件，不丢旧进度且可完成
    let next = loaded.state;
    const sig = syncQuests(next, world.quests, { kind: 'event', eventId: 'cf_cm_serpent' }, world);
    next = sig.state;
    expect(next.quests[`${MAIN}12`]?.status).toBe('done');

    // 旧档可直接触发选路事件开启新分支（无需重开仙途）
    const rng = new Rng(next.rng);
    let picked: PendingEvent | null = null;
    for (let i = 0; i < 60 && !picked; i += 1) {
      const r = advance(next, world, 1, ['cm_harbor'], 0, rng, { eventChance: 1, minGap: 0 });
      next = r.state;
      if (r.pending?.def.id === 'ev_cm_branch_choice') picked = r.pending;
      else if (r.pending) next = resolvePending(next, world, r.pending, 0).state;
    }
    expect(picked, 'v23 迁移旧档可抽到三派选路事件').not.toBeNull();
    const afterRoute = resolvePending(next, world, picked!, 0);
    const routed = syncQuests(afterRoute.state, world.quests, { kind: 'none' }, world).state;
    expect(routed.flags.cm_route).toBe(1);
    expect(routed.quests['q_cm2_guard_01']?.status).toBe('active');
  });
});
