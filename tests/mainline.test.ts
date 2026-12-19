import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { syncQuests, type QuestSignal } from '../src/core/quest';
import { createInitialState, type GameState } from '../src/core/state';
import { craft, harvest, plant } from '../src/core/art';
import { pickDialogue, presentDialogue, resolveDialogue } from '../src/core/dialogue';
import { neighbors, shortestPath } from '../src/core/map';
import { activeMap, activeWorld, visibleNodes, enterSubmap } from '../src/core/region';
import { attemptBreakthrough } from '../src/core/breakthrough';
import { xiuweiNeed } from '../src/core/balance';
import { Rng } from '../src/core/rng';
import { buyItem, shopRows } from '../src/core/shop';
import { advanceBackground, performAction, resolvePending, restorePending, travelTo } from '../src/core/sim';

/** 灵山样板验收：主线必须能从第一章一路走到第五章，钩子与区域门槛按蓝图挂好 */
const world = loadWorld();
const MAIN = 'q_main_sect_';

function base(): GameState {
  return createInitialState({
    seed: 20261211,
    pathId: world.pathId,
    daotuId: 'lianqi',
    startNode: world.startNode,
    knownNodes: [],
    now: 0,
  });
}

describe('灵山样板验收', () => {
  it('主线 15 个任务串成一条链，章节与环齐全', () => {
    const quests = world.quests.filter((quest) => quest.id.startsWith(MAIN));
    expect(quests).toHaveLength(15);

    for (const quest of quests) {
      expect(quest.chapter, quest.id).toBeGreaterThanOrEqual(1);
      expect(quest.ring, quest.id).toBeGreaterThanOrEqual(1);
      expect(quest.ring, quest.id).toBeLessThanOrEqual(3);
    }

    const head = `${MAIN}01`;
    expect(quests.some((quest) => quest.next === head)).toBe(false);
  });

  it('按顺序喂信号可以从第一章走到第五章', () => {
    let state = syncQuests(base(), world.quests, { kind: 'none' }, world).state;
    expect(state.quests[`${MAIN}01`]?.status).toBe('active');

    const steps: {
      quest: string;
      signal: QuestSignal;
      prepare?: (state: GameState) => GameState;
    }[] = [
      { quest: `${MAIN}01`, signal: { kind: 'travel', node: 'node_duty' } },
      { quest: `${MAIN}02`, signal: { kind: 'talk', npc: 'npc_chen' } },
      { quest: `${MAIN}03`, signal: { kind: 'event', eventId: 'ev_ls_menial_errand' } },
      { quest: `${MAIN}04`, signal: { kind: 'travel', node: 'node_danfang' } },
      { quest: `${MAIN}05`, signal: { kind: 'talk', npc: 'npc_su' } },
      { quest: `${MAIN}06`, signal: { kind: 'craft', item: 'item_qi_pill' } },
      { quest: `${MAIN}07`, signal: { kind: 'travel', node: 'node_market' } },
      { quest: `${MAIN}08`, signal: { kind: 'talk', npc: 'npc_liu' } },
      {
        quest: `${MAIN}09`,
        signal: { kind: 'none' },
        prepare: (current) => ({
          ...current,
          inventory: [
            { uid: 'furnace', defId: 'item_alchemy_furnace', quality: 'lower', affixes: [] },
          ],
        }),
      },
      { quest: `${MAIN}10`, signal: { kind: 'travel', node: 'node_trial' } },
      { quest: `${MAIN}11`, signal: { kind: 'talk', npc: 'npc_shen' } },
      { quest: `${MAIN}12`, signal: { kind: 'event', eventId: 'cf_ls_trial_beast' } },
      { quest: `${MAIN}13`, signal: { kind: 'travel', node: 'node_mijing_spring' } },
      { quest: `${MAIN}14`, signal: { kind: 'event', eventId: 'ev_ls_spring_water' } },
      {
        quest: `${MAIN}15`,
        signal: { kind: 'none' },
        prepare: (current) => ({ ...current, realm: 4 }),
      },
    ];

    for (const step of steps) {
      expect(state.quests[step.quest]?.status, `${step.quest} 应已接受`).toBe('active');

      if (step.prepare) state = step.prepare(state);
      state = syncQuests(state, world.quests, step.signal, world).state;
      expect(state.quests[step.quest]?.status, `${step.quest} 应完成`).toBe('done');

      /** 下一次同步才解锁后继 */
      state = syncQuests(state, world.quests, { kind: 'none' }, world).state;
    }

    const remaining = world.quests
      .filter((quest) => quest.id.startsWith(MAIN) && state.quests[quest.id]?.status !== 'done')
      .map((quest) => quest.id);
    expect(remaining).toEqual([]);
  });

  it.each([20261211, 20262188, 20263165])('实际旅行、对话、种植、炼丹和买炉可走完前三章，种子 %i', (seed) => {
    playThrough(seed, 3);
  });

  it.each([20261211, 20262188])('真实操作可走完第四章与第五章，种子 %i', (seed) => {
    const state = playThrough(seed, 5);
    expect(state.realm).toBeGreaterThanOrEqual(4);
    expect(state.quests[`${MAIN}15`]?.status).toBe('done');
    expect(state.submapId).toBe('lingshan_mijing');
  });

  it('每章末环都挂了存在的钩子', () => {
    const ringThree = world.quests.filter((quest) => quest.chapter && quest.ring === 3);
    expect(ringThree).toHaveLength(5);

    for (const quest of ringThree) {
      expect(quest.hook, quest.id).toBeTruthy();
      expect(world.hooks.some((hook) => hook.id === quest.hook), quest.id).toBe(true);
    }
    expect(world.hooks).toHaveLength(5);
  });

  it('区域解锁与秘境门槛按蓝图挂好', () => {
    const unlocks: Record<string, string | undefined> = {};
    for (const region of world.regions) unlocks[region.id] = region.unlock;

    expect(unlocks.danfang).toBe('quest.q_main_sect_03');
    expect(unlocks.fangshi).toBe('quest.q_main_sect_06');
    expect(unlocks.houshan).toBe('quest.q_main_sect_09');

    expect(world.map.nodes.node_cave?.submapCond).toBe('quest.q_main_sect_12');
    expect(world.map.nodes.node_blackmarket?.unlock).toBe('flag.ls_liu_trust >= 1');
  });
});

/**
 * 从新开局一路真实操作：旅行、对话、种植、炼丹、买炉，可选继续走第四、五章
 * （除妖事件、入秘境、取灵泉、练气圆满后突破筑基）。
 */
function playThrough(seed: number, endChapter: 3 | 5): GameState {
  let state = createInitialState({
    seed,
    pathId: world.pathId,
    daotuId: 'dandu',
    startNode: world.startNode,
    knownNodes: neighbors(world.map, world.startNode),
    initial: world.initial,
    now: 0,
  });

  const sync = (signal: QuestSignal = { kind: 'none' }) => {
    state = syncQuests(state, world.quests, signal, world).state;
  };
  const settle = () => {
    for (let guard = 0; guard < 100; guard++) {
      const pending = restorePending(state, world);
      if (!pending) return;
      const choice = pending.view.choices[0];
      if (!choice) throw new Error('事件没有可用选项');
      state = resolvePending(state, world, pending, choice.index).state;
      sync({ kind: 'event', eventId: pending.def.id });
    }
    throw new Error('事件未收敛');
  };
  const move = (destination: string) => {
    const path = shortestPath(activeMap(world, state).graph, state.location, destination);
    if (!path) throw new Error('路线不存在');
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
  const talk = (npcId: string) => {
    const npc = world.npcs.find((entry) => entry.id === npcId);
    if (!npc) throw new Error('人物不存在');
    expect(state.location).toBe(npc.node);
    const rng = new Rng(state.rng);
    const card = pickDialogue(state, world, npcId, rng);
    if (!card) throw new Error('无可用对话');
    const view = presentDialogue(state, card, npc.name, state.location);
    const choice = view.choices[0];
    if (!choice) throw new Error('无可用对话选项');
    state = { ...resolveDialogue(state, card, choice.index, rng, world).state, rng: rng.snapshot() };
    sync({ kind: 'talk', npc: npcId });
    sync();
  };
  const rest = (days: number) => {
    state = advanceBackground(state, world, days, false).state;
    settle();
    sync();
  };
  const act = (actionId: string) => {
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
  move('node_duty');
  expect(state.quests[`${MAIN}01`]?.status).toBe('done');
  move('node_gate');
  talk('npc_chen');
  move('node_duty');
  for (let guard = 0; guard < 300 && state.quests[`${MAIN}03`]?.status !== 'done'; guard++) {
    act('visit');
  }
  expect(state.quests[`${MAIN}03`]?.status).toBe('done');

  move('node_danfang');
  talk('npc_su');
  for (let guard = 0; guard < 30 && state.quests[`${MAIN}06`]?.status !== 'done'; guard++) {
    move('node_field');
    if (state.attrs.qili < 2) rest(60);
    const planted = plant(state, world, 'crop_qi_grass');
    if (!planted.ok) throw new Error(`播种失败 ${planted.reason}`);
    state = planted.state;
    rest(30);
    const harvested = harvest(state, world, 0);
    if (!harvested.ok) throw new Error(`收获失败 ${harvested.reason}`);
    state = harvested.state;
    move('node_danfang');
    expect(world.map.nodes[state.location]?.facilities).toContain('alchemy');
    if (state.attrs.qili < 2) rest(60);
    const result = craft(state, world, 'rc_qi_pill', 'wen');
    if (!result.ok) throw new Error(`炼丹失败 ${result.reason}`);
    state = result.state;
    sync(result.item ? { kind: 'craft', item: result.item.defId } : { kind: 'none' });
    sync();
  }
  expect(state.quests[`${MAIN}06`]?.status).toBe('done');

  move('node_market');
  talk('npc_liu');
  const furnace = shopRows(state, world, state.location).find((row) => row.itemId === 'item_alchemy_furnace');
  if (!furnace) throw new Error('丹炉无货架');
  expect(state.attrs.lingshi).toBeGreaterThanOrEqual(furnace.price);
  const bought = buyItem(state, world, state.location, furnace.index);
  if (!bought.ok) throw new Error(`买炉失败 ${bought.reason}`);
  state = bought.state;
  sync();
  expect(state.quests[`${MAIN}09`]?.status).toBe('done');
  expect(state.inventory.some((item) => item.defId === 'item_alchemy_furnace')).toBe(true);
  expect(state.attrs.xianli).toBeGreaterThan(0);
  expect(state.attrs.lingshi).toBeGreaterThanOrEqual(0);
  expect(state.day).toBeGreaterThan(0);

  if (endChapter === 3) return state;

  /** 第四章：报名、见沈师姐、后山除妖 */
  move('node_trial');
  expect(state.quests[`${MAIN}10`]?.status).toBe('done');
  move('node_sword');
  talk('npc_shen');
  expect(state.quests[`${MAIN}11`]?.status).toBe('done');

  move('node_trial');
  for (let guard = 0; guard < 400 && state.quests[`${MAIN}12`]?.status !== 'done'; guard++) {
    act('explore');
  }
  expect(state.quests[`${MAIN}12`]?.status).toBe('done');

  /** 第五章：入灵泉秘境、取水、筑基 */
  move('node_cave');
  const inside = enterSubmap(state, world, 'lingshan_mijing');
  if (!inside) throw new Error('无法进入灵泉秘境');
  state = inside;
  /** 与 main.ts 一致：进入秘境视作抵达落地点 */
  sync({ kind: 'travel', node: state.location });
  settle();
  sync();
  expect(state.quests[`${MAIN}13`]?.status).toBe('done');

  for (let guard = 0; guard < 400 && state.quests[`${MAIN}14`]?.status !== 'done'; guard++) {
    act('gather');
  }
  expect(state.quests[`${MAIN}14`]?.status).toBe('done');

  for (let guard = 0; guard < 600 && state.realm < 4; guard++) {
    if (state.realm % 4 === 3 && state.xiuwei >= xiuweiNeed(state.realm)) {
      state = attemptBreakthrough(state, world).state;
      settle();
      sync();
      continue;
    }
    act('seclude');
  }
  expect(state.realm).toBeGreaterThanOrEqual(4);
  expect(state.quests[`${MAIN}15`]?.status).toBe('done');

  return state;
}
