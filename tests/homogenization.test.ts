import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import {
  XIANDAO_SAMPLE_THRESHOLDS,
  auditWorld,
  computeCrossMapSignatures,
  taskTypeSignature,
} from '../src/core/homogenization';
import { EventDefSchema, type EventDef } from '../src/core/event';
import type { World } from '../src/core/world';

function makeEvent(id: string, overrides: Partial<EventDef> = {}): EventDef {
  return EventDefSchema.parse({
    id,
    title: id,
    pools: ['explore'],
    weight: 10,
    text: '测试正文',
    choices: [{ label: '甲' }, { label: '乙' }, { label: '丙' }],
    ...overrides,
  });
}

describe('同质化审计纯函数（Task 0）', () => {
  it('导出沧溟样板阈值常量供 Wave 3 门禁使用', () => {
    expect(XIANDAO_SAMPLE_THRESHOLDS).toEqual({
      minEndings: 3,
      minNpcArcs: 6,
      minArcSegments: 3,
      maxPureExploreCollectShare: 0.45,
      minExpeditionAffixes: 4,
    });
  });

  it('任务签名只保留步骤类型序列，忽略 id / 数值 / 物品', () => {
    const base = loadWorld('sect');
    const q = base.quests[0]!;
    const sig = taskTypeSignature(q);
    expect(sig.length).toBeGreaterThan(0);
    const q2 = {
      ...q,
      id: 'q_renamed',
      tasks: q.tasks?.map((t) => ({ ...t, id: `${t.id}_x`, count: t.count + 5 })),
    };
    expect(taskTypeSignature(q2)).toBe(sig);
  });

  it('auditWorld 正确统计步骤分布、≤2选项、tone、chainOnly、结局 flag 与远征词缀', () => {
    const base = loadWorld('sect');
    const world: World = {
      ...base,
      quests: [
        {
          id: 'q_a',
          title: '主线甲',
          summary: 's',
          chapter: 1,
          tasks: [
            { id: 't1', type: 'reach', node: base.startNode, count: 1, label: '到' },
            { id: 't2', type: 'collect', item: 'item_qi_pill', count: 2, label: '集' },
            { id: 't3', type: 'talk', npc: base.npcs[0]!.id, count: 1, label: '谈' },
            { id: 't4', type: 'event', event: 'ev_e1', count: 1, label: '事' },
          ],
          rewards: [{ target: 'flag.cm_end_alpha', op: 'set', value: 1 }],
        },
        {
          id: 'q_b',
          title: '支线乙',
          summary: 's',
          tasks: [{ id: 't1', type: 'collect', item: 'item_qi_pill', count: 1, label: '集' }],
          rewards: [],
        },
      ],
      events: [
        makeEvent('ev_e1', {
          chainOnly: true,
          choices: [{ label: '一', tone: '试探' }],
        }),
        makeEvent('ev_e2', {
          choices: [{ label: '一' }, { label: '二' }],
        }),
        makeEvent('ev_e3', {
          text: '某日谈及 elder 旧事',
          choices: [
            { label: '一', tone: '恳切', effects: [{ target: 'flag.cm_end_beta', op: 'set', value: 1 }] },
            { label: '二' },
            { label: '三' },
          ],
        }),
        makeEvent('ev_e4'),
        makeEvent('ev_weekend_noise', {
          choices: [{ label: '一', effects: [{ target: 'flag.weekend_off', op: 'set', value: 1 }] }],
        }),
      ],
      dialogues: [
        {
          id: 'd1',
          npc: base.npcs[0]!.id,
          title: '寒暄',
          text: '来了',
          weight: 10,
          choices: [{ label: '坐', tone: '随意' }, { label: '走' }],
        },
      ],
      expeditions: [
        {
          id: 'exp_t',
          pathId: base.pathId,
          name: '测试秘境',
          desc: '说明',
          entryNode: base.startNode,
          entryCost: { days: 1, qili: 1 },
          maxLayers: 1,
          layers: [{ layer: 1, nodeCount: 3, pools: ['cm_exp_l1'], rewardPool: ['item_qi_pill'] }],
          affixes: [
            { id: 'lowQi', name: '灵气逆流', text: '文' },
            { id: 'yinSha', name: '阴煞', text: '文' },
          ],
        },
      ],
    };
    const row = auditWorld(world);
    expect(row.mainlineQuestCount).toBe(1);
    expect(row.sideQuestCount).toBe(1);
    expect(row.mainlineStepTotal).toBe(4);
    expect(row.mainlineTaskTypes).toMatchObject({ reach: 1, collect: 1, talk: 1, event: 1 });
    expect(row.mainlineReachCollectCount).toBe(2);
    expect(row.mainlineReachCollectShare).toBe(0.5);
    expect(row.eventCount).toBe(5);
    expect(row.chainOnlyCount).toBe(1);
    // 非 chainOnly 4 件：ev_e2（2 选项）与 ev_weekend_noise（1 选项）≤2
    expect(row.le2ChoiceCount).toBe(2);
    expect(row.le2ChoiceShare).toBe(0.5);
    // 事件总选项 1+2+3+3+1=10，带 tone 2 个
    expect(row.eventChoiceTotal).toBe(10);
    expect(row.eventToneChoiceCount).toBe(2);
    expect(row.dialogueToneChoiceShare).toBe(0.5);
    // weekend_off 不计入结局 flag
    expect(row.endingFlags).toEqual(['cm_end_alpha', 'cm_end_beta']);
    expect(row.endingFlagCount).toBe(2);
    expect(row.expeditionAffixCount).toBe(2);
  });

  it('个人弧启发式：入口幕 + 2 张 chainOnly 经 arc:<npcId> 或 talk 关联归属为 3 段弧', () => {
    const base = loadWorld('xiandao');
    const npc = base.npcs[0]!;
    const e1 = makeEvent('ev_arc_entry_1', { pools: [`arc:${npc.id}`], choices: [{ label: '追', next: 'ev_arc_mid' }] });
    const e2 = makeEvent('ev_arc_mid', { pools: [`arc:${npc.id}`], chainOnly: true, choices: [{ label: '追', next: 'ev_arc_end' }] });
    const e3 = makeEvent('ev_arc_end', { pools: [`arc:${npc.id}`], chainOnly: true, choices: [{ label: '止' }] });
    const world: World = { ...base, events: [e1, e2, e3] };
    const row = auditWorld(world);
    const detail = row.npcArcs.find((arc) => arc.npcId === npc.id)!;
    expect(detail.arcSegments).toBe(3);
    expect(row.qualifiedNpcArcCount).toBe(1);
  });

  it('跨图签名重复率：相同类型序列在 ≥2 图出现记为重复', () => {
    const a = loadWorld('sect');
    const b = loadWorld('shijia');
    const sharedQuest = {
      id: 'q_sig',
      title: '签名',
      summary: 's',
      chapter: 1,
      tasks: [
        { id: 'a', type: 'reach' as const, node: a.startNode, count: 1, label: '到' },
        { id: 'b', type: 'event' as const, event: 'ev_x', count: 1, label: '事' },
      ],
      rewards: [],
    };
    const onlyA = {
      id: 'q_only_a',
      title: '独有',
      summary: 's',
      chapter: 1,
      tasks: [{ id: 'r', type: 'realm' as const, realm: 1, count: 1, label: '境' }],
      rewards: [],
    };
    const wa: World = { ...a, pathId: 'pa', quests: [sharedQuest, onlyA] };
    const wb: World = { ...b, pathId: 'pb', quests: [{ ...sharedQuest, id: 'q_other' }] };
    const cross = computeCrossMapSignatures([wa, wb]);
    expect(cross.mainlineRepeatByPath['pa']).toBe(0.5);
    expect(cross.mainlineRepeatByPath['pb']).toBe(1);
    expect(cross.mainlineOverallRepeatRate).toBeCloseTo(2 / 3);
  });

  it('基线实跑可返回六图指标，但本轮不断言沧溟已达标', () => {
    const worlds = (['sect', 'shijia', 'yinshi', 'sanxiu', 'xiandao', 'xingmo'] as const).map(loadWorld);
    const cross = computeCrossMapSignatures(worlds);
    const rows = worlds.map((w) => auditWorld(w, cross));
    expect(rows).toHaveLength(6);
    expect(rows.every((r) => r.mainlineQuestCount > 0 && r.eventCount > 0)).toBe(true);
  });
});
