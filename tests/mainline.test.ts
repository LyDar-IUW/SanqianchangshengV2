import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { syncQuests, type QuestSignal } from '../src/core/quest';
import { createInitialState, type GameState } from '../src/core/state';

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
