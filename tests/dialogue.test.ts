import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import {
  asEvent,
  availableDialogues,
  fallbackDialogue,
  pickDialogue,
  presentDialogue,
  resolveDialogue,
  type DialogueDef,
} from '../src/core/dialogue';
import { Rng } from '../src/core/rng';
import { createInitialState, type GameState } from '../src/core/state';
import type { World } from '../src/core/world';

const base = loadWorld();

const cards: DialogueDef[] = [
  {
    id: 'dlg_t_chen_01',
    npc: 'npc_chen',
    title: '验牌',
    text: '{npc}在{place}抬眼看了你一下。',
    weight: 10,
    once: true,
    choices: [{ label: '递上腰牌', effects: [{ target: 'flag.t_met', op: 'set', value: 1 }] }],
  },
  {
    id: 'dlg_t_chen_02',
    npc: 'npc_chen',
    title: '旧事',
    text: '他把名册合上。',
    weight: 5,
    cond: 'flag.t_met == 1',
    choices: [{ label: '不接话', effects: [{ target: 'g.attrs.xinjing', op: 'add', value: 1 }] }],
  },
  {
    id: 'dlg_t_zhou_01',
    npc: 'npc_zhou',
    title: '消息',
    text: '货郎压低声音。',
    weight: 8,
    choices: [
      {
        label: '买下消息',
        check: { attr: 'xinjing', dc: 40 },
        success: [{ target: 'g.attrs.xinjing', op: 'add', value: 1 }],
        failure: [{ target: 'g.attrs.xinmo', op: 'add', value: 2 }],
      },
    ],
  },
];

const world: World = { ...base, dialogues: cards };

function baseState(): GameState {
  return createInitialState({
    seed: 20261211,
    pathId: world.pathId,
    daotuId: 'lianqi',
    startNode: world.startNode,
    knownNodes: [],
    now: 0,
  });
}

describe('对话卡', () => {
  it('折成事件时按人物建 talk 池', () => {
    const event = asEvent(cards[0]!);
    expect(event.pools).toEqual(['talk:npc_chen']);
    expect(event.weight).toBe(10);
    expect(event.once).toBe(true);
    expect(event.choices).toHaveLength(1);
  });

  it('只列出该人物当前可说的对话', () => {
    const state = baseState();
    expect(availableDialogues(state, world, 'npc_chen').map((def) => def.id)).toEqual([
      'dlg_t_chen_01',
    ]);
    expect(availableDialogues(state, world, 'npc_zhou').map((def) => def.id)).toEqual([
      'dlg_t_zhou_01',
    ]);
  });

  it('条件满足后解锁后续对话', () => {
    const state: GameState = { ...baseState(), flags: { t_met: 1 } };
    expect(availableDialogues(state, world, 'npc_chen').map((def) => def.id)).toEqual([
      'dlg_t_chen_01',
      'dlg_t_chen_02',
    ]);
  });

  it('once 用掉的对话不再出现', () => {
    const state: GameState = { ...baseState(), eventLog: { dlg_t_chen_01: 3 } };
    expect(availableDialogues(state, world, 'npc_chen')).toEqual([]);
  });

  it('没有可用对话时返回 null', () => {
    expect(pickDialogue(baseState(), world, 'npc_su', Rng.create(1))).toBeNull();
  });

  it('同一随机种子抽到同一张卡', () => {
    const state = baseState();
    const first = pickDialogue(state, world, 'npc_zhou', Rng.create(7));
    const second = pickDialogue(state, world, 'npc_zhou', Rng.create(7));
    expect(first?.id).toBe('dlg_t_zhou_01');
    expect(second?.id).toBe(first?.id);
  });

  it('展示时替换人物与地点占位符', () => {
    const view = presentDialogue(baseState(), cards[0]!, '陈执事', '山门');
    expect(view.text).toBe('陈执事在山门抬眼看了你一下。');
    expect(view.choices[0]?.label).toBe('递上腰牌');
  });

  it('结算选项后写入效果与事件记录', () => {
    const state = baseState();
    const result = resolveDialogue(state, cards[0]!, 0, Rng.create(3), world);
    expect(result.state.flags.t_met).toBe(1);
    expect(result.state.eventLog.dlg_t_chen_01).toBe(0);
    expect(result.deltas.length).toBeGreaterThan(0);
    expect(state.flags.t_met).toBeUndefined();
  });

  it('兜底寒暄：无可用对话时仍能当面说话，不会被 once 卡死', () => {
    const exhausted: GameState = { ...baseState(), eventLog: { dlg_t_chen_01: 3 } };
    expect(availableDialogues(exhausted, world, 'npc_chen')).toEqual([]);
    expect(pickDialogue(exhausted, world, 'npc_chen', Rng.create(1))).toBeNull();

    const fallback = fallbackDialogue('npc_chen', '陈执事');
    const view = presentDialogue(exhausted, fallback, '陈执事', '青云山门');
    expect(view.title).toBe('陈执事');
    expect(view.text).toContain('陈执事');
    expect(view.choices.map((choice) => choice.label)).toEqual(['告辞']);

    const result = resolveDialogue(exhausted, fallback, 0, Rng.create(1), world);
    expect(result.state.eventLog.dlg_fallback_npc_chen).toBeGreaterThanOrEqual(0);
    expect(result.state.attrs.xianli).toBe(exhausted.attrs.xianli);
  });
});
