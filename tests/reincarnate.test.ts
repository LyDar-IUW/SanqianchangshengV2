import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { codexProgress, registerEvent, registerItem, registerNode } from '../src/core/codex';
import { createInstance } from '../src/core/item';
import { isDead, reincarnate, summarizeLife } from '../src/core/reincarnate';
import { Rng } from '../src/core/rng';
import { advance } from '../src/core/sim';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld();

function base(): GameState {
  return createInitialState({
    seed: 31,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: world.startNode,
    now: 0,
  });
}

describe('图鉴', () => {
  it('首次获得即登记，重复获得不重复登记', () => {
    const first = createInstance(base(), 'item_qi_pill', 'lower', [{ id: 'af_spirit', tier: 1 }]);
    const second = createInstance(first.state, 'item_qi_pill', 'upper', [{ id: 'af_steady', tier: 2 }]);

    const registered = registerItem(registerItem(base(), first.item), second.item);
    const entry = registered.codex.items.item_qi_pill;

    expect(entry?.qualities).toEqual(['lower', 'upper']);
    expect(entry?.affixes).toEqual(['af_spirit', 'af_steady']);
  });

  it('地点与事件只登记一次', () => {
    const once = registerNode(registerNode(base(), 'node_gate'), 'node_gate');
    expect(once.codex.nodes).toEqual(['node_gate']);

    const event = registerEvent(registerEvent(once, 'ev_sect_errand'), 'ev_sect_errand');
    expect(event.codex.events).toEqual(['ev_sect_errand']);
  });

  it('完成度按已发现与总数统计', () => {
    const state = registerNode(
      registerEvent(registerItem(base(), createInstance(base(), 'item_qi_pill', 'lower', []).item), 'ev_sect_errand'),
      'node_gate',
    );

    const progress = codexProgress(state, world);
    expect(progress.items.found).toBe(1);
    expect(progress.items.total).toBe(Object.keys(world.items).length);
    expect(progress.nodes.found).toBe(1);
    expect(progress.events.found).toBe(1);
    expect(progress.affixes.total).toBe(world.affixes.length);
  });
});

describe('死亡与转世', () => {
  it('仙力归零即死亡', () => {
    expect(isDead(base())).toBe(false);
    const dying = { ...base(), attrs: { ...base().attrs, xianli: 0 } };
    expect(isDead(dying)).toBe(true);
  });

  it('推进在死亡时停止', () => {
    const dying = { ...base(), attrs: { ...base().attrs, xianli: 0 } };
    const result = advance(dying, world, 10, [], 0, Rng.create(1));
    expect(result.state.day).toBe(dying.day);
  });

  it('转世保留本源、前世录与图鉴，清除其余进度', () => {
    let state = base();
    state = registerNode(state, 'node_gate');
    const created = createInstance(state, 'item_qi_pill', 'lower', []);
    state = registerItem(created.state, created.item);
    state = { ...state, realm: 6, xiuwei: 500, day: 900, eventLog: { ev_sect_errand: 10 } };

    const result = reincarnate(state, world, '仙力枯竭', 1000);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const next = result.state;
    expect(next.origin).toBe(state.origin - 1);
    expect(next.life).toBe(state.life + 1);
    expect(next.pastLives).toHaveLength(1);
    expect(next.codex.nodes).toEqual(['node_gate']);
    expect(next.codex.items.item_qi_pill).toBeDefined();

    expect(next.realm).toBe(0);
    expect(next.xiuwei).toBe(0);
    expect(next.day).toBe(0);
    expect(next.inventory).toHaveLength(0);
    expect(next.eventLog).toEqual({});
    expect(next.npcs).toEqual({});
  });

  it('前世录记录境界、寿元与死因', () => {
    const state = { ...base(), realm: 5, day: 720, eventLog: { a: 1, b: 2 } };
    const summary = summarizeLife(state, '走火入魔');

    expect(summary).toEqual({
      life: 1,
      realm: 5,
      days: 720,
      cause: '走火入魔',
      events: 2,
      npcs: 0,
    });
  });

  it('转世保留大道印记', () => {
    const state = { ...base(), marks: ['mark_cycle'] };
    const result = reincarnate(state, world, '仙力枯竭', 1000);
    if (!result.ok) throw new Error('应可转世');
    expect(result.state.marks).toEqual(['mark_cycle']);
  });

  it('转世保留道途，清空本命法器并重置改修机会', () => {
    const state: GameState = {
      ...base(),
      daotuId: 'dandu',
      daotuSwitchRealm: 3,
      bonded: { uid: 'i9', nurture: 12 },
    };
    const result = reincarnate(state, world, '仙力枯竭', 1000);
    if (!result.ok) throw new Error('应可转世');
    expect(result.state.daotuId).toBe('dandu');
    expect(result.state.bonded).toBeNull();
    expect(result.state.daotuSwitchRealm).toBe(-1);
  });

  it('道途带 crossLifeInsight 时转世保留已学功法，否则清空', () => {
    const customWorld = {
      ...world,
      daotu: [
        ...world.daotu,
        {
          id: 'insight_test',
          name: '仙法测试',
          description: '跨世保留功法。',
          modifiers: [],
          traits: { crossLifeInsight: true },
        },
      ],
    };
    const state: GameState = {
      ...base(),
      daotuId: 'insight_test',
      techniques: ['tech_qi_flow', 'tech_sword_heart'],
    };
    const kept = reincarnate(state, customWorld, '坐化', 200);
    expect(kept.ok).toBe(true);
    if (!kept.ok) return;
    expect(kept.state.daotuId).toBe('insight_test');
    expect(kept.state.techniques).toEqual(['tech_qi_flow', 'tech_sword_heart']);

    const lost = reincarnate({ ...state, daotuId: 'lianqi' }, customWorld, '坐化', 200);
    expect(lost.ok).toBe(true);
    if (!lost.ok) return;
    expect(lost.state.techniques).toEqual([]);
  });

  it('本源耗尽时无法转世', () => {
    const state = { ...base(), origin: 0 };
    expect(reincarnate(state, world, '仙力枯竭', 1000)).toEqual({ ok: false, reason: 'no-origin' });
  });

  it('转世不修改传入的状态', () => {
    const state = { ...base(), realm: 3 };
    const before = JSON.stringify(state);
    reincarnate(state, world, '仙力枯竭', 1000);
    expect(JSON.stringify(state)).toBe(before);
  });

  it('转世清空 clues 与 expedition（丢弃 stash），保留 strategy.rules 但 enabled 重置 false（v24）', () => {
    const rules = [
      {
        id: 'sr_dandu',
        enabled: true,
        when: { metric: 'dandu' as const, op: 'gte' as const, value: 40 },
        action: { type: 'useItem' as const, defId: 'item_calm_pill' },
      },
    ];
    const state: GameState = {
      ...base(),
      clues: ['clue_cm_a', 'clue_cm_b'],
      expedition: {
        id: 'exp_cm_x',
        entryNode: 'node_cm_harbor',
        layer: 1,
        maxLayers: 3,
        affixId: 'lowQi',
        nodes: [{ key: 'n0', pool: 'cm_exp_l1', done: false }],
        stash: [{ defId: 'item_qi_pill', count: 3 }],
      },
      strategy: { enabled: true, rules },
    };
    const result = reincarnate(state, world, '坐化', 500);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.clues).toEqual([]);
    expect(result.state.expedition).toBeNull();
    expect(result.state.strategy.enabled).toBe(false);
    expect(result.state.strategy.rules).toEqual(rules);
    // 深拷贝：修改新世规则不影响前世引用
    result.state.strategy.rules[0]!.enabled = false;
    expect(state.strategy.rules[0]!.enabled).toBe(true);
  });
});
