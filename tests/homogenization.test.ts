import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import {
  XIANDAO_SAMPLE_THRESHOLDS,
  auditWorld,
  computeCrossMapSignatures,
  renderAcceptanceMarkdown,
  taskTypeSignature,
} from '../src/core/homogenization';
import { questTasks } from '../src/core/quest';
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

  it('六图审计均可返回指标，且验收报告渲染包含六图与门禁结论', () => {
    const worlds = (['sect', 'shijia', 'yinshi', 'sanxiu', 'xiandao', 'xingmo'] as const).map(loadWorld);
    const cross = computeCrossMapSignatures(worlds);
    const rows = worlds.map((w) => auditWorld(w, cross));
    expect(rows).toHaveLength(6);
    expect(rows.every((r) => r.mainlineQuestCount > 0 && r.eventCount > 0)).toBe(true);
    const md = renderAcceptanceMarkdown(rows, cross);
    expect(md).toContain('同质化验收对比报告');
    expect(md).toContain('门禁总评');
  });
});

describe('第二阶段 Task 11.1：同质化验收门禁（沧溟样板硬阈值）', () => {
  const pathIds = ['sect', 'shijia', 'yinshi', 'sanxiu', 'xiandao', 'xingmo'] as const;
  const worlds = pathIds.map((id) => loadWorld(id));
  const cross = computeCrossMapSignatures(worlds);
  const rows = worlds.map((w) => auditWorld(w, cross));
  const sample = rows.find((r) => r.pathId === 'xiandao')!;
  const sampleWorld = worlds.find((w) => w.pathId === 'xiandao')!;
  const t = XIANDAO_SAMPLE_THRESHOLDS;

  it('结局 flag 数 ≥3 且对应三派独立 flag', () => {
    expect(sample.endingFlagCount).toBeGreaterThanOrEqual(t.minEndings);
    expect(sample.endingFlags).toEqual(expect.arrayContaining(['cm_end_guard', 'cm_end_sail', 'cm_end_abyss']));
  });

  it('核心 NPC 个人弧 ≥6 位且每位 ≥3 段', () => {
    expect(sample.qualifiedNpcArcCount).toBeGreaterThanOrEqual(t.minNpcArcs);
    const perNpc = sample.npcArcs.filter((arc) => arc.arcSegments >= t.minArcSegments);
    expect(perNpc.length).toBeGreaterThanOrEqual(t.minNpcArcs);
  });

  it('纯探索/采集步骤占比 ≤45%（主线、全任务与新增任务步骤三重核对）', () => {
    expect(sample.mainlineReachCollectShare).toBeLessThanOrEqual(t.maxPureExploreCollectShare);
    expect(sample.allQuestReachCollectShare).toBeLessThanOrEqual(t.maxPureExploreCollectShare);

    const addedTasks = sampleWorld.quests
      .filter((q) => q.id.startsWith('q_cm2_'))
      .flatMap((q) => questTasks(q));
    expect(addedTasks.length).toBeGreaterThan(0);
    const addedPure = addedTasks.filter((task) => task.type === 'reach' || task.type === 'collect').length;
    expect(addedPure / addedTasks.length).toBeLessThanOrEqual(t.maxPureExploreCollectShare);
  });

  it('远航秘境词缀 ≥4 种且 chainOnly / 线索规模达标', () => {
    expect(sample.expeditionAffixCount).toBeGreaterThanOrEqual(t.minExpeditionAffixes);
    expect(sample.chainOnlyCount).toBeGreaterThanOrEqual(12);
    expect((sampleWorld.clues ?? []).length).toBeGreaterThanOrEqual(8);
  });

  it('无跨图模板签名超标：沧溟全任务跨图签名重复率显著低于旧模板与其余五图', () => {
    const others = rows.filter((r) => r.pathId !== 'xiandao');
    const minOther = Math.min(...others.map((r) => r.allQuestSignatureRepeatRate));
    // 基线时沧溟全任务签名重复率为 100%，样板新增分支后应降到 0.75 以下且严格低于其余未改图最低值
    expect(sample.allQuestSignatureRepeatRate).toBeLessThan(0.75);
    expect(sample.allQuestSignatureRepeatRate).toBeLessThan(minOther);
  });

  it('其余五图不设新门槛但保持完整可审计', () => {
    for (const row of rows.filter((r) => r.pathId !== 'xiandao')) {
      expect(row.eventCount).toBeGreaterThan(0);
      expect(row.mainlineQuestCount).toBeGreaterThan(0);
    }
  });
});
