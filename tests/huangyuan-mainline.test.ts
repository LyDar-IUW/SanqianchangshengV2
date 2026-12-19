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

/** 五图铺开 3/5：荒原联合走查——结构、门槛、目标事件必遇与五章真实可达 */
const world = loadWorld('sanxiu');
const ABBR = 'hy';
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

describe('荒原 五图铺开结构与门槛', () => {
  it('22 地点、4 区域 + 1 秘境、15 主线 + 固定配置齐全', () => {
    expect(Object.keys(world.map.nodes)).toHaveLength(18);
    expect(world.submaps).toHaveLength(1);
    const submap = world.submaps[0]!;
    expect(submap.id).toBe('hy_wanggu');
    expect(Object.keys(submap.graph.nodes)).toHaveLength(4);

    const unlocks = Object.fromEntries(world.regions.map((region) => [region.id, region.unlock ?? null]));
    expect(unlocks).toEqual({
      jizhen: null,
      sandao: 'quest.q_main_hy_03',
      lvzhou: 'quest.q_main_hy_06',
      fengbao: 'quest.q_main_hy_09',
    });
    expect(world.map.nodes.node_hy_ruin?.submap).toBe('hy_wanggu');
    expect(world.map.nodes.node_hy_ruin?.submapCond).toBe('quest.q_main_hy_12');

    const mainQuests = world.quests.filter((quest) => quest.id.startsWith(MAIN));
    expect(mainQuests).toHaveLength(15);
    for (const [index, id] of MAIN_IDS.entries()) {
      const def = world.quests.find((quest) => quest.id === id);
      expect(def, id).toBeDefined();
      expect(def?.chapter).toBe(Math.floor(index / 3) + 1);
      expect(def?.ring).toBe((index % 3) + 1);
    }
    expect(world.quests.filter((quest) => quest.hook).map((quest) => quest.hook).sort()).toEqual([
      'hk_hy_ch1',
      'hk_hy_ch2',
      'hk_hy_ch3',
      'hk_hy_ch4',
      'hk_hy_ch5',
    ]);
    expect(world.hooks.filter((hook) => hook.id.startsWith('hk_hy_'))).toHaveLength(5);
    expect(world.events.filter((event) => event.once).length).toBeGreaterThanOrEqual(6);
    expect(world.npcs).toHaveLength(8);
    for (const id of [
      'npc_hy_broker',
      'npc_hy_widow',
      'npc_hy_postmaster',
      'npc_hy_caravan',
      'npc_hy_hermit',
      'npc_hy_hunter',
      'npc_hy_smith',
      'npc_hy_guide',
    ]) {
      expect(world.npcs.some((npc) => npc.id === id), id).toBe(true);
    }
    expect(world.dialogues).toHaveLength(19);
    expect(world.quests.filter((quest) => quest.id.startsWith('q_hy_'))).toHaveLength(3);
  });

  it('旧 16 事件与旧 6 NPC 保留、旧 3 任务废弃', () => {
    const oldEvents = [
      'ev_hy_bounty', 'ev_hy_healer', 'ev_hy_post_wind', 'ev_hy_mine_glow', 'ev_hy_ruin_totem',
      'ev_hy_oasis_spring', 'ev_hy_oasis_crop', 'ev_hy_field_blight', 'ev_hy_bones_armor',
      'ev_hy_eye_thunder', 'ev_hy_camp_rumor', 'ev_hy_pass_ambush', 'ev_hy_caravan',
      'cf_hy_robber', 'cf_hy_beast', 'cf_hy_demon',
    ];
    for (const id of oldEvents) expect(world.events.some((event) => event.id === id), id).toBe(true);
    for (const id of ['q_hy_main', 'q_hy_mine', 'q_hy_oasis']) {
      expect(world.quests.some((quest) => quest.id === id), id).toBe(false);
    }
  });

  it('区域解锁与子图门槛按主线推进：可见节点 4 → 9 → 13 → 18', () => {
    let state = syncQuests(base(), world.quests, { kind: 'none' }, world).state;
    expect(visibleNodes(world, state).size).toBe(4);

    const advance = (...signals: QuestSignal[]): void => {
      for (const signal of signals) {
        state = syncQuests(state, world.quests, signal, world).state;
        state = syncQuests(state, world.quests, { kind: 'none' }, world).state;
      }
    };

    advance(
      { kind: 'travel', node: 'node_hy_xuanshangting' },
      { kind: 'talk', npc: 'npc_hy_broker' },
      { kind: 'event', eventId: 'ev_hy_bounty_take' },
    );
    expect(state.quests[`${MAIN}03`]?.status).toBe('done');
    expect(visibleNodes(world, state).size).toBe(9);
    expect(canEnterSubmap(world, state, 'node_hy_ruin')).toBe(false);

    advance(
      { kind: 'travel', node: 'node_hy_mine' },
      { kind: 'talk', npc: 'npc_hy_widow' },
      { kind: 'craft', item: 'item_qi_pill' },
    );
    expect(visibleNodes(world, state).size).toBe(13);

    advance(
      { kind: 'travel', node: 'node_hy_lvzhou_market' },
      { kind: 'talk', npc: 'npc_hy_caravan' },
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
      { kind: 'travel', node: 'node_hy_pass' },
      { kind: 'talk', npc: 'npc_hy_hunter' },
      { kind: 'event', eventId: 'cf_hy_robber' },
    );
    expect(canEnterSubmap(world, state, 'node_hy_ruin')).toBe(true);
    const atRuin: GameState = { ...state, location: 'node_hy_ruin' };
    const inside = enterSubmap(atRuin, world, 'hy_wanggu');
    expect(inside?.location).toBe('node_hy_grottomouth');
    expect(inside?.submapId).toBe('hy_wanggu');
    expect(inside?.nodes.node_hy_bonecorridor?.explore).toBe('known');
  });

  it('子图目标指引：界域指入口，进入后指祭坛', () => {
    const task = questTasks(world.quests.find((quest) => quest.id === `${MAIN}13`)!)[0]!;
    const outside = questTaskGuidance(task, world, base());
    expect(outside?.nodeId).toBe('node_hy_ruin');
    expect(outside?.text).toBe('经「妖墟」进入「万骨窟」');

    const insideState: GameState = {
      ...base('node_hy_bonecorridor'),
      submapId: 'hy_wanggu',
      submapReturn: 'node_hy_ruin',
    };
    const inside = questTaskGuidance(
      questTasks(world.quests.find((quest) => quest.id === `${MAIN}14`)!)[0]!,
      world,
      insideState,
    );
    expect(inside?.nodeId).toBe('node_hy_bonealtar');
    expect(inside?.text).toContain('前往「祭坛」执行「探索」触发');
  });

  it('劫修：任务点名事件必遇，符纸定身按 art.talisman ≥ 2 显示', () => {
    const state: GameState = {
      ...base('node_hy_pass'),
      day: 160,
      attrs: { ...base('node_hy_pass').attrs, qili: 42 },
      quests: {
        [`${MAIN}10`]: { status: 'done', progress: {} },
        [`${MAIN}11`]: { status: 'done', progress: {} },
        [`${MAIN}12`]: { status: 'active', progress: {} },
      },
      flags: { hy_ready_robber: 1 },
    };
    const rolled = performAction(state, world, 'visit');
    if (!rolled.ok) throw new Error('行动失败');
    expect(rolled.pending?.def.id).toBe('cf_hy_robber');
    expect(rolled.pending?.def.enemy?.name).toBe('劫修头目');
    expect(rolled.pending?.def.rounds).toBe(5);
    expect(rolled.pending?.view.choices.map((choice) => choice.label)).not.toContain('符纸定身');
    expect(rolled.pending?.view.choices.map((choice) => choice.label)).toContain('丢下灵石');

    const withTalisman: GameState = { ...state, arts: { talisman: { level: 2, exp: 0 } } };
    const rolled2 = performAction(withTalisman, world, 'visit');
    if (!rolled2.ok) throw new Error('行动失败');
    expect(rolled2.pending?.view.choices.map((choice) => choice.label)).toContain('符纸定身');
  });
});

describe('荒原 主线真实操作五章', () => {
  it.each([20261219, 20262196])('种子 %i 用真实操作走完 15 环并筑基', (seed) => {
    const state = playThrough(seed);
    expect(state.realm).toBeGreaterThanOrEqual(4);
    for (const id of MAIN_IDS) expect(state.quests[id]?.status, id).toBe('done');
    expect(state.flags.hy_foundation).toBe(1);
    expect(state.npcs.npc_hy_broker?.alive ?? false).toBe(true);
    expect(state.npcs.npc_hy_hunter?.alive ?? false).toBe(true);
    /** 支线：失药案在集镇触发并被完成 */
    expect(state.quests.q_hy_widow_case?.status).toBe('done');
  });

  it('关键 NPC 对话卡可抽到并结算', () => {
    const state = base('node_hy_town');
    const card = pickDialogue(state, world, 'npc_hy_broker', Rng.create(3));
    expect(card?.npc).toBe('npc_hy_broker');
    const view = presentDialogue(state, card!, '牙人老贾', '散修集镇');
    expect(view.text).toContain('牙人老贾');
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
      /** 模拟谨慎的散修：优先避开要花灵石或扣物品的选项（如买下药渣），不凭白耗掉买炉钱 */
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
      if (!row) throw new Error('集镇缺少凝气草');
      if (state.attrs.lingshi < row.price) throw new Error(`灵石不足买草：${state.attrs.lingshi} < ${row.price}`);
      const bought = buyItem(state, world, state.location, row.index);
      if (!bought.ok) throw new Error(`买草失败：${bought.reason}`);
      state = bought.state;
    }
  };

  sync();
  expect(state.quests[`${MAIN}01`]?.status).toBe('active');

  /** 第一章：悬赏亭认路 → 集镇牙人老贾 → 悬赏亭揭榜卸货 */
  move('node_hy_xuanshangting');
  expect(state.quests[`${MAIN}01`]?.status).toBe('done');
  move('node_hy_town');
  talk('npc_hy_broker');
  expect(state.quests[`${MAIN}02`]?.status).toBe('done');
  expect(state.flags.hy_ready_bounty).toBe(1);
  move('node_hy_xuanshangting');
  expect(state.quests[`${MAIN}03`]?.status).toBe('done');

  /** 第二章：废弃矿脉 → 药婆 → 集镇买草炼丹 */
  move('node_hy_mine');
  move('node_hy_town');
  talk('npc_hy_widow');
  expect(state.quests[`${MAIN}05`]?.status).toBe('done');
  /** 触发支线「失药案」并完成，同时补一点灵石 */
  act('visit');
  for (let guard = 0; guard < 30 && state.quests[`${MAIN}06`]?.status !== 'done'; guard++) {
    const need = Math.max(0, 2 - grassCount());
    if (need > 0) buyGrass(need);
    if (state.attrs.qili < 2) rest(120);
    const result = craft(state, world, 'rc_qi_pill', 'wen');
    if (!result.ok) throw new Error(`炼丹失败：${result.reason}`);
    state = result.state;
    sync(result.item ? { kind: 'craft', item: result.item.defId } : { kind: 'none' });
    sync();
  }
  expect(state.quests[`${MAIN}06`]?.status).toBe('done');

  /** 第三章：绿洲集市 → 驼队营地 → 集镇买炉 */
  move('node_hy_lvzhou_market');
  move('node_hy_camp');
  talk('npc_hy_caravan');
  move('node_hy_town');
  const furnace = shopRows(state, world, state.location).find((row) => row.itemId === 'item_alchemy_furnace');
  if (!furnace) throw new Error('集镇缺少青铜丹炉');
  expect(state.attrs.lingshi).toBeGreaterThanOrEqual(furnace.price);
  const bought = buyItem(state, world, state.location, furnace.index);
  if (!bought.ok) throw new Error(`买炉失败：${bought.reason}`);
  state = bought.state;
  sync();
  sync();
  expect(state.quests[`${MAIN}09`]?.status).toBe('done');

  /** 第四章：断崖隘口 → 古战场猎荒人 → 断崖隘口截杀劫修（C-012 多回合） */
  move('node_hy_pass');
  move('node_hy_bones');
  talk('npc_hy_hunter');
  move('node_hy_pass');
  for (let guard = 0; guard < 6 && state.quests[`${MAIN}12`]?.status !== 'done'; guard++) {
    act('visit');
  }
  expect(state.quests[`${MAIN}12`]?.status).toBe('done');

  /** 第五章：妖墟入万骨窟 → 骨廊 / 祭坛取骨灯 → 筑基 */
  move('node_hy_ruin');
  expect(canEnterSubmap(world, state, 'node_hy_ruin')).toBe(true);
  const inside = enterSubmap(state, world, 'hy_wanggu');
  if (!inside) throw new Error('无法进入万骨窟');
  state = inside;
  sync({ kind: 'travel', node: state.location });
  settle();
  sync();
  expect(state.quests[`${MAIN}13`]?.status).toBe('done');

  move('node_hy_bonealtar');
  expect(state.quests[`${MAIN}14`]?.status).toBe('done');

  move('node_hy_grottocore');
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
