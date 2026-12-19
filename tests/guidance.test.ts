import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { nodePlaceLabel, questTaskGuidance } from '../src/core/guidance';
import { questTasks, type QuestTask } from '../src/core/quest';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld('sect');

function taskOf(questId: string, taskId: string): QuestTask {
  const def = world.quests.find((quest) => quest.id === questId);
  const task = def ? questTasks(def).find((candidate) => candidate.id === taskId) : undefined;
  if (!task) throw new Error(`灵山缺少任务步骤 ${questId}#${taskId}`);
  return task;
}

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

describe('任务步骤指引（灵山真实任务）', () => {
  it('reach：指向目标地点，并区分是否已在此地', () => {
    const task = taskOf('q_main_sect_01', 'reach_duty');
    const away = questTaskGuidance(task, world, base());
    expect(away).toEqual({ nodeId: 'node_duty', npcId: null, text: '前往「杂役院」' });

    const here = questTaskGuidance(task, world, base('node_duty'));
    expect(here?.text).toBe('已在「杂役院」');
  });

  it('talk：指向人物所在地点，玩家在此地时提示当面交谈', () => {
    const task = taskOf('q_main_sect_02', 'talk_chen');
    const away = questTaskGuidance(task, world, base('node_duty'));
    expect(away).toMatchObject({ nodeId: 'node_gate', npcId: 'npc_chen' });
    expect(away?.text).toContain('陈执事');
    expect(away?.text).toContain('青云山门');

    const here = questTaskGuidance(task, world, base('node_gate'));
    expect(here?.nodeId).toBe('node_gate');
    expect(here?.text).toContain('就在此地');
  });

  it('event：按任务文案优先匹配地点，子图人物指向秘境入口', () => {
    const eventTask = taskOf('q_main_sect_03', 'errand');
    const here = questTaskGuidance(eventTask, world, base('node_duty'));
    expect(here?.nodeId).toBe('node_duty');
    expect(here?.text).toContain('此地');

    const away = questTaskGuidance(eventTask, world, base('node_gate'));
    expect(away?.nodeId).toBe('node_duty');
    expect(away?.text).toContain('杂役院');

    /** 后山除妖：地点池命中但无专门行动池时，给出该地点可执行的行动名 */
    const trial = questTaskGuidance(taskOf('q_main_sect_12', 'slay_beast'), world, base('node_backhill'));
    expect(trial?.nodeId).toBe('node_backhill');
    expect(trial?.text).toBe('在此地执行「采集」触发');

    const trialAway = questTaskGuidance(taskOf('q_main_sect_12', 'slay_beast'), world, base('node_gate'));
    expect(trialAway?.text).toBe('前往「后山」执行「采集」触发');

    /** 取灵泉：身处秘境时指向当前秘境节点，秘境之外则指向入口 */
    const inside = questTaskGuidance(
      taskOf('q_main_sect_14', 'take_water'),
      world,
      { ...base('node_mijing_spring'), submapId: 'lingshan_mijing', submapReturn: 'node_cave' },
    );
    expect(inside?.nodeId).toBe('node_mijing_spring');
    expect(inside?.text).toBe('在此地执行「采集」触发');

    const outside = questTaskGuidance(taskOf('q_main_sect_14', 'take_water'), world, base('node_gate'));
    expect(outside?.nodeId).toBe('node_cave');
    expect(outside?.text).toContain('进入「灵泉秘境」');

    /** 泉底人在秘境深处，指引应指向灵泉洞入口而非秘境内部节点 */
    const hiddenNpc = world.npcs.find((npc) => npc.id === 'npc_quan');
    expect(hiddenNpc).toBeDefined();
    const submap = world.submaps.find((candidate) => candidate.graph.nodes[hiddenNpc!.node]);
    const entry = Object.values(world.map.nodes).find((node) => node.submap === submap?.id);
    const talk = questTaskGuidance(
      { id: 't', type: 'talk', label: '找泉底人', count: 1, npc: 'npc_quan' },
      world,
      base(),
    );
    expect(talk?.nodeId).toBe(entry?.id);
    expect(talk?.text).toContain('进入');
    expect(talk?.text).toContain('泉底人');
  });

  it('craft / collect：给出设施地点与购得地点', () => {
    const craft = questTaskGuidance(taskOf('q_main_sect_06', 'craft_pill'), world, base('node_gate'));
    expect(craft?.nodeId).toBe('node_gate');
    expect(craft?.text).toContain('炼丹');
    expect(craft?.text).toContain('聚气丹');

    const collect = questTaskGuidance(taskOf('q_main_sect_09', 'buy_furnace'), world, base('node_gate'));
    expect(collect?.nodeId).toBe('node_market');
    expect(collect?.text).toContain('青铜丹炉');
    expect(collect?.text).toContain('山下坊市');
  });

  it('realm / flag 类步骤没有地点指引', () => {
    expect(questTaskGuidance(taskOf('q_main_sect_15', 'breakthrough'), world, base())).toBeNull();
    expect(
      questTaskGuidance(
        { id: 'f', type: 'flag', label: '等待时机', count: 1, flag: 'ls_arrived' },
        world,
        base(),
      ),
    ).toBeNull();
  });

  it('地点显示名：界域节点与秘境节点都能读出', () => {
    expect(nodePlaceLabel(world, 'node_gate')).toBe('青云山门');
    const submap = world.submaps[0];
    const subNode = Object.keys(submap?.graph.nodes ?? {})[0];
    if (submap && subNode) {
      const label = nodePlaceLabel(world, subNode);
      expect(label).toContain(submap.name);
    }
  });
});
