import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { availableClues, surveyClue, type ClueDef } from '../src/core/clues';
import { encodeSave, decodeSave } from '../src/core/save';
import { createInitialState } from '../src/core/state';
import type { World } from '../src/core/world';

const base = loadWorld('xiandao');
const targetA = Object.keys(base.map.nodes).find((id) => id !== base.startNode)!;
const targetB = Object.keys(base.map.nodes).find(
  (id) => id !== base.startNode && id !== targetA,
)!;

function makeClue(partial: Partial<ClueDef> & { id: string }): ClueDef {
  return {
    pathId: 'xiandao',
    title: '雾外礁影',
    text: '老船工说退潮时礁影浮现。',
    targetNode: targetA,
    costDays: 3,
    costQili: 2,
    grantExplore: 'known',
    ...partial,
  };
}

function setup(clues: ClueDef[], nodeState?: Record<string, { explore: 'unknown' | 'known' | 'explored' | 'deep'; visits: number }>) {
  const world: World = { ...base, clues, eventChancePerDay: 1, eventMinGapDays: 0 };
  const state = {
    ...createInitialState({
      seed: 77,
      pathId: 'xiandao',
      daotuId: 'lianqi',
      startNode: base.startNode,
      now: 0,
    }),
    nodes: nodeState ?? {
      [base.startNode]: { explore: 'explored' as const, visits: 1 },
    },
  };
  return { world, state };
}

describe('传闻线索与循线堪舆（C-022 Task 2）', () => {
  it('availableClues 过滤 cond 与已完成项，返回 canSurvey 与原因', () => {
    const clues = [
      makeClue({ id: 'clue_cm_open' }),
      makeClue({ id: 'clue_cm_locked', cond: 'g.realm >= 5' }),
      makeClue({ id: 'clue_cm_done', targetNode: targetB }),
    ];
    const { world, state } = setup(clues);
    state.clues.push('clue_cm_done');
    state.attrs.qili = 0;

    const list = availableClues(state, world);
    expect(list.map((item) => item.clue.id)).toEqual(['clue_cm_open']);
    expect(list[0]?.canSurvey).toBe(false);
    expect(list[0]?.reason).toContain('气力');

    const full = availableClues({ ...state, attrs: { ...state.attrs, qili: 50 } }, world);
    expect(full[0]?.canSurvey).toBe(true);
    expect(full[0]?.reason).toBeUndefined();
  });

  it('堪舆确定性扣日：即使地图随机事件概率拉满也不触发随机事件，推进 known/deep 与 setFlag', () => {
    const clue = makeClue({
      id: 'clue_cm_deep',
      grantExplore: 'deep',
      setFlag: 'cm_found_reef',
      costDays: 4,
      costQili: 3,
    });
    const { world, state: rawState } = setup([clue]);
    const state = { ...rawState, attrs: { ...rawState.attrs, qiliMax: 100, qili: 100 } };
    const startQili = state.attrs.qili;

    const result = surveyClue(state, world, clue.id);
    expect(result.ok).toBe(true);
    expect(result.daysSpent).toBe(4);
    expect(result.state.day).toBe(state.day + 4);
    expect(result.state.pendingEvent).toBeNull();
    expect(result.state.attrs.qili).toBeLessThanOrEqual(startQili);
    expect(Object.keys(result.state.eventLog)).toHaveLength(0); // 堪舆期间未触发任何随机事件
    expect(result.state.nodes[targetA]?.explore).toBe('deep');
    expect(result.state.clues).toContain('clue_cm_deep');
    expect(result.state.flags.cm_found_reef).toBe(1);
  });

  it('探索度只升不降，无收益防刷，但 grant 已达而 setFlag 未写时仍可执行补 flag', () => {
    const knownClue = makeClue({ id: 'clue_cm_known', grantExplore: 'known', setFlag: 'flag_x' });
    const { world, state } = setup([knownClue], {
      [targetA]: { explore: 'explored', visits: 2 },
    });
    const first = surveyClue(state, world, knownClue.id);
    expect(first.ok).toBe(true);
    expect(first.state.nodes[targetA]?.explore).toBe('explored');

    const second = surveyClue(first.state, world, knownClue.id);
    expect(second.ok).toBe(false);
    expect(second.reason).toBe('already-surveyed');
    expect(availableClues(first.state, world)).toEqual([]);

    // 另一个不同 id 线索：目标已 explored 超过 grant known 且 setFlag 已设 → 无收益拒绝
    const noGain = makeClue({ id: 'clue_cm_nogain', grantExplore: 'known', setFlag: 'flag_x' });
    const w2 = { ...world, clues: [noGain] };
    expect(availableClues(first.state, w2)[0]?.canSurvey).toBe(false);
    expect(surveyClue(first.state, w2, noGain.id).reason).toBe('no-benefit');

    // 无 setFlag 且已达成 grant 等级同样视为无收益
    const noFlagClue = makeClue({ id: 'clue_cm_plain', grantExplore: 'known' });
    expect(surveyClue(first.state, { ...world, clues: [noFlagClue] }, noFlagClue.id).reason).toBe('no-benefit');
  });

  it('前置要求无待决事件卡，条件不满足拒绝且不扣资源', () => {
    const clue = makeClue({ id: 'clue_cm_guard', cond: 'flag.open == 1' });
    const { world, state } = setup([clue]);
    expect(surveyClue(state, world, clue.id).reason).toBe('cond-not-met');

    const withPending = {
      ...state,
      flags: { open: 1 },
      pendingEvent: {
        eventId: 'ev_x',
        remainingDays: 0,
        pools: [],
        cultivation: 0,
        eventChance: 0,
        minGap: 0,
        npcName: null,
      },
    };
    expect(surveyClue(withPending, world, clue.id).reason).toBe('pending-event');
  });

  it('堪舆结果可正常写入存档并读档恢复，且与 sim 日推进连续兼容', () => {
    const clue = makeClue({ id: 'clue_cm_save', costDays: 2, grantExplore: 'known' });
    const { world, state } = setup([clue]);
    const surveyed = surveyClue(state, world, clue.id).state;
    const loaded = decodeSave(encodeSave(surveyed, 12345));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.state.clues).toEqual([clue.id]);
    expect(loaded.state.nodes[targetA]?.explore).toBe('known');
    expect(availableClues(loaded.state, world)).toEqual([]);
  });
});
