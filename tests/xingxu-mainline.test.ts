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

/** 五图铺开 5/5：星墟联合走查——结构、门槛、目标事件必遇与五章真实可达 */
const world = loadWorld('xingmo');
const ABBR = 'xx';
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

describe('星墟 五图铺开结构与门槛', () => {
  it('22 地点、4 区域 + 1 秘境、15 主线 + 固定配置齐全', () => {
    expect(Object.keys(world.map.nodes)).toHaveLength(18);
    expect(world.submaps).toHaveLength(1);
    const submap = world.submaps[0]!;
    expect(submap.id).toBe('xx_xingyunxu');
    expect(Object.keys(submap.graph.nodes)).toHaveLength(4);

    const unlocks = Object.fromEntries(world.regions.map((region) => [region.id, region.unlock ?? null]));
    expect(unlocks).toEqual({
      liegu: null,
      xingdao: 'quest.q_main_xx_03',
      jitan: 'quest.q_main_xx_06',
      xinghai: 'quest.q_main_xx_09',
    });
    expect(world.map.nodes.node_xx_husk?.submap).toBe('xx_xingyunxu');
    expect(world.map.nodes.node_xx_husk?.submapCond).toBe('quest.q_main_xx_12');

    const mainQuests = world.quests.filter((quest) => quest.id.startsWith(MAIN));
    expect(mainQuests).toHaveLength(15);
    for (const [index, id] of MAIN_IDS.entries()) {
      const def = world.quests.find((quest) => quest.id === id);
      expect(def, id).toBeDefined();
      expect(def?.chapter).toBe(Math.floor(index / 3) + 1);
      expect(def?.ring).toBe((index % 3) + 1);
    }
    expect(world.quests.filter((quest) => quest.hook).map((quest) => quest.hook).sort()).toEqual([
      'hk_xx_ch1',
      'hk_xx_ch2',
      'hk_xx_ch3',
      'hk_xx_ch4',
      'hk_xx_ch5',
    ]);
    expect(world.hooks.filter((hook) => hook.id.startsWith('hk_xx_'))).toHaveLength(5);
    expect(world.events.filter((event) => event.once).length).toBeGreaterThanOrEqual(6);
    expect(world.npcs).toHaveLength(8);
    for (const id of [
      'npc_xx_watcher',
      'npc_xx_broker',
      'npc_xx_scribe',
      'npc_xx_astronomer',
      'npc_xx_farmer',
      'npc_xx_wanderer',
      'npc_xx_smith',
      'npc_xx_nightwatch',
    ]) {
      expect(world.npcs.some((npc) => npc.id === id), id).toBe(true);
    }
    expect(world.dialogues).toHaveLength(19);
    expect(world.quests.filter((quest) => quest.id.startsWith('q_xx_'))).toHaveLength(3);
  });

  it('旧 16 事件与旧 6 NPC 保留、旧 3 任务废弃', () => {
    const oldEvents = [
      'ev_xx_whisper', 'ev_xx_rift_tide', 'ev_xx_husk_core', 'ev_xx_belt_fall', 'ev_xx_road_step',
      'ev_xx_altar_will', 'ev_xx_sea_silence', 'ev_xx_market_barter', 'ev_xx_devour',
      'ev_xx_spire_watch', 'ev_xx_field_dust', 'ev_xx_field_bloom', 'ev_xx_drift',
      'cf_xx_hunter', 'cf_xx_voidbeast', 'cf_xx_will',
    ];
    for (const id of oldEvents) expect(world.events.some((event) => event.id === id), id).toBe(true);
    for (const id of ['q_xx_main', 'q_xx_husk', 'q_xx_field']) {
      expect(world.quests.some((quest) => quest.id === id), id).toBe(false);
    }
  });

  it('区域解锁与子图门槛按主线推进：可见节点 5 → 10 → 14 → 18', () => {
    let state = syncQuests(base(), world.quests, { kind: 'none' }, world).state;
    expect(visibleNodes(world, state).size).toBe(5);

    const advance = (...signals: QuestSignal[]): void => {
      for (const signal of signals) {
        state = syncQuests(state, world.quests, signal, world).state;
        state = syncQuests(state, world.quests, { kind: 'none' }, world).state;
      }
    };

    advance(
      { kind: 'travel', node: 'node_xx_shihuangying' },
      { kind: 'talk', npc: 'npc_xx_watcher' },
      { kind: 'event', eventId: 'ev_xx_gravel' },
    );
    expect(state.quests[`${MAIN}03`]?.status).toBe('done');
    expect(visibleNodes(world, state).size).toBe(10);
    expect(canEnterSubmap(world, state, 'node_xx_husk')).toBe(false);

    advance(
      { kind: 'travel', node: 'node_xx_husk' },
      { kind: 'talk', npc: 'npc_xx_farmer' },
      { kind: 'craft', item: 'item_qi_pill' },
    );
    expect(visibleNodes(world, state).size).toBe(14);

    advance(
      { kind: 'travel', node: 'node_xx_market' },
      { kind: 'talk', npc: 'npc_xx_broker' },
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
      { kind: 'travel', node: 'node_xx_chaoxingwan' },
      { kind: 'talk', npc: 'npc_xx_scribe' },
      { kind: 'event', eventId: 'cf_xx_voidbeast' },
    );
    expect(canEnterSubmap(world, state, 'node_xx_husk')).toBe(true);
    const atHusk: GameState = { ...state, location: 'node_xx_husk' };
    const inside = enterSubmap(atHusk, world, 'xx_xingyunxu');
    expect(inside?.location).toBe('node_xx_ruingate');
    expect(inside?.submapId).toBe('xx_xingyunxu');
    expect(inside?.nodes.node_xx_starcorridor?.explore).toBe('known');
  });

  it('已在目标地点的 reach 步骤随同步完成（墟市炼丹 → 墟市看行情不再要求离开再回来）', () => {
    const atMarket: GameState = {
      ...base('node_xx_market'),
      quests: {
        ...base('node_xx_market').quests,
        [`${MAIN}06`]: { status: 'done', progress: {} },
      },
    };
    const next = syncQuests(atMarket, world.quests, { kind: 'none' }, world).state;
    expect(next.quests[`${MAIN}07`]?.status).toBe('done');
    const after = syncQuests(next, world.quests, { kind: 'none' }, world).state;
    expect(after.quests[`${MAIN}08`]?.status).toBe('active');
  });

  it('子图目标指引：界域指入口，进入后指陨台', () => {
    const task = questTasks(world.quests.find((quest) => quest.id === `${MAIN}13`)!)[0]!;
    const outside = questTaskGuidance(task, world, base());
    expect(outside?.nodeId).toBe('node_xx_husk');
    expect(outside?.text).toBe('经「星辰残骸」进入「星陨墟」');

    const insideState: GameState = {
      ...base('node_xx_starcorridor'),
      submapId: 'xx_xingyunxu',
      submapReturn: 'node_xx_husk',
    };
    const inside = questTaskGuidance(
      questTasks(world.quests.find((quest) => quest.id === `${MAIN}14`)!)[0]!,
      world,
      insideState,
    );
    expect(inside?.nodeId).toBe('node_xx_meteoraltar');
    expect(inside?.text).toContain('前往「陨台」执行「探索」触发');
  });

  it('虚空兽：任务点名事件必遇，符纸定身按 art.talisman ≥ 2 显示', () => {
    const state: GameState = {
      ...base('node_xx_belt'),
      day: 160,
      attrs: { ...base('node_xx_belt').attrs, qili: 42 },
      quests: {
        [`${MAIN}10`]: { status: 'done', progress: {} },
        [`${MAIN}11`]: { status: 'done', progress: {} },
        [`${MAIN}12`]: { status: 'active', progress: {} },
      },
      flags: { xx_ready_beast: 1 },
    };
    const rolled = performAction(state, world, 'gather');
    if (!rolled.ok) throw new Error('行动失败');
    expect(rolled.pending?.def.id).toBe('cf_xx_voidbeast');
    expect(rolled.pending?.def.enemy?.name).toBe('无相虚空兽');
    expect(rolled.pending?.def.rounds).toBe(5);
    expect(rolled.pending?.view.choices.map((choice) => choice.label)).not.toContain('符纸定身');
    expect(rolled.pending?.view.choices.map((choice) => choice.label)).toContain('退到浮石后');

    const withTalisman: GameState = { ...state, arts: { talisman: { level: 2, exp: 0 } } };
    const rolled2 = performAction(withTalisman, world, 'gather');
    if (!rolled2.ok) throw new Error('行动失败');
    expect(rolled2.pending?.view.choices.map((choice) => choice.label)).toContain('符纸定身');
  });
});

describe('星墟 主线真实操作五章', () => {
  it.each([20261219, 20262196])('种子 %i 用真实操作走完 15 环并筑基', (seed) => {
    const state = playThrough(seed);
    expect(state.realm).toBeGreaterThanOrEqual(4);
    for (const id of MAIN_IDS) expect(state.quests[id]?.status, id).toBe('done');
    expect(state.flags.xx_foundation).toBe(1);
    expect(state.npcs.npc_xx_watcher?.alive ?? false).toBe(true);
    expect(state.npcs.npc_xx_broker?.alive ?? false).toBe(true);
  });

  it('关键 NPC 对话卡可抽到并结算', () => {
    const state = base('node_xx_rift');
    const card = pickDialogue(state, world, 'npc_xx_watcher', Rng.create(3));
    expect(card?.npc).toBe('npc_xx_watcher');
    const view = presentDialogue(state, card!, '裂隙守望者', '虚空裂隙');
    expect(view.text).toContain('裂隙守望者');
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
      if (!row) throw new Error('墟市缺少凝气草');
      if (state.attrs.lingshi < row.price) throw new Error(`灵石不足买草：${state.attrs.lingshi} < ${row.price}`);
      const bought = buyItem(state, world, state.location, row.index);
      if (!bought.ok) throw new Error(`买草失败：${bought.reason}`);
      state = bought.state;
    }
  };

  sync();
  expect(state.quests[`${MAIN}01`]?.status).toBe('active');

  /** 第一章：拾荒营认路 → 虚空裂隙守望者 → 虚空裂隙拾砂 */
  move('node_xx_shihuangying');
  expect(state.quests[`${MAIN}01`]?.status).toBe('done');
  move('node_xx_rift');
  talk('npc_xx_watcher');
  expect(state.quests[`${MAIN}02`]?.status).toBe('done');
  expect(state.flags.xx_ready_gravel).toBe(1);
  act('visit');
  expect(state.quests[`${MAIN}03`]?.status).toBe('done');

  /** 第二章：星辰残骸 → 星尘田农人 → 墟市买草炼丹 */
  move('node_xx_husk');
  move('node_xx_field');
  talk('npc_xx_farmer');
  expect(state.quests[`${MAIN}05`]?.status).toBe('done');
  move('node_xx_market');
  for (let guard = 0; guard < 30 && state.quests[`${MAIN}06`]?.status !== 'done'; guard++) {
    if (grassCount() < 2) buyGrass(2 - grassCount());
    if (state.attrs.qili < 2) rest(120);
    const result = craft(state, world, 'rc_qi_pill', 'wen');
    if (!result.ok) throw new Error(`炼丹失败：${result.reason}`);
    state = result.state;
    sync(result.item ? { kind: 'craft', item: result.item.defId } : { kind: 'none' });
    sync();
  }
  expect(state.quests[`${MAIN}06`]?.status).toBe('done');

  /** 第三章：墟市看行情（就在墟市，自动衔接）→ 墟市牙人 → 买炉 */
  expect(state.quests[`${MAIN}07`]?.status).toBe('done');
  talk('npc_xx_broker');
  expect(state.quests[`${MAIN}08`]?.status).toBe('done');
  const furnace = shopRows(state, world, state.location).find((row) => row.itemId === 'item_alchemy_furnace');
  if (!furnace) throw new Error('墟市缺少青铜丹炉');
  expect(state.attrs.lingshi).toBeGreaterThanOrEqual(furnace.price);
  const bought = buyItem(state, world, state.location, furnace.index);
  if (!bought.ok) throw new Error(`买炉失败：${bought.reason}`);
  state = bought.state;
  sync();
  sync();
  expect(state.quests[`${MAIN}09`]?.status).toBe('done');

  /** 第四章：潮星湾探路 → 星骸祭坛抄经人 → 陨星带追猎虚空兽（C-012 多回合） */
  move('node_xx_chaoxingwan');
  move('node_xx_altar');
  talk('npc_xx_scribe');
  move('node_xx_belt');
  for (let guard = 0; guard < 6 && state.quests[`${MAIN}12`]?.status !== 'done'; guard++) {
    act('gather');
  }
  expect(state.quests[`${MAIN}12`]?.status).toBe('done');

  /** 第五章：星辰残骸入星陨墟 → 陨台取星图残页 → 筑基 */
  move('node_xx_husk');
  expect(canEnterSubmap(world, state, 'node_xx_husk')).toBe(true);
  const inside = enterSubmap(state, world, 'xx_xingyunxu');
  if (!inside) throw new Error('无法进入星陨墟');
  state = inside;
  sync({ kind: 'travel', node: state.location });
  settle();
  sync();
  expect(state.quests[`${MAIN}13`]?.status).toBe('done');

  move('node_xx_meteoraltar');
  expect(state.quests[`${MAIN}14`]?.status).toBe('done');

  move('node_xx_ruinheart');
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
