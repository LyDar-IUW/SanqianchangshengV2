import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import type { EventDef } from '../src/core/event';
import { syncQuests } from '../src/core/quest';
import { Rng } from '../src/core/rng';
import { decodeSave, encodeSave } from '../src/core/save';
import {
  advance,
  performAction,
  resolvePending,
  restorePending,
  travelTo,
  withPending,
} from '../src/core/sim';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld();

type Step = { kind: 'action'; id: string } | { kind: 'travel'; node: string };

const SCRIPT: readonly Step[] = [
  { kind: 'action', id: 'seclude' },
  { kind: 'action', id: 'visit' },
  { kind: 'travel', node: 'node_market' },
  { kind: 'action', id: 'trade' },
  { kind: 'action', id: 'visit' },
  { kind: 'travel', node: 'node_gate' },
  { kind: 'action', id: 'seclude' },
];

const POOLS = ['sect_daily', 'seclude', 'market_rumor', 'wild_encounter', 'travel'];

function initial(seed: number): GameState {
  return createInitialState({
    seed,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: world.startNode,
    knownNodes: ['node_market'],
    now: 0,
  });
}

function applyStep(state: GameState, step: Step): GameState {
  if (step.kind === 'action') {
    const result = performAction(state, world, step.id);
    if (!result.ok) return state;
    const synced = syncQuests(result.state, world.quests, { kind: 'none' });
    return withPending(synced.state, result.pending);
  }

  const result = travelTo(state, world, step.node);
  if (!result.ok) return state;
  const synced = syncQuests(result.state, world.quests, { kind: 'travel', node: step.node });
  return withPending(synced.state, result.pending);
}

function settle(state: GameState): GameState {
  let current = state;
  for (let guard = 0; guard < 20; guard++) {
    const pending = restorePending(current, world);
    if (!pending) break;

    const choice = pending.view.choices[0];
    if (!choice) break;

    const result = resolvePending(current, world, pending, choice.index);
    const synced = syncQuests(result.state, world.quests, { kind: 'event', eventId: pending.def.id });
    current = withPending(synced.state, result.pending);
  }
  return current;
}

function saveRoundTrip(state: GameState): GameState {
  const result = decodeSave(encodeSave(state, 12345));
  if (!result.ok) throw new Error(`存档往返失败：${result.reason}`);
  return result.state;
}

function normalize(state: GameState): GameState {
  return { ...state, savedAt: 0 };
}

function run(seed: number, saveAtStep?: number): GameState {
  let state = initial(seed);
  SCRIPT.forEach((step, index) => {
    if (saveAtStep === index) state = saveRoundTrip(state);
    state = settle(applyStep(state, step));
  });
  return state;
}

describe('确定性与可复现', () => {
  it('相同种子与相同操作序列得到完全相同的结果', () => {
    expect(run(42)).toEqual(run(42));
  });

  it('不同种子得到不同结果', () => {
    expect(run(42)).not.toEqual(run(43));
  });

  it('脚本确实推进了游戏状态', () => {
    const start = initial(42);
    const end = run(42);
    expect(end.day).toBeGreaterThan(start.day);
    expect(end.xiuwei).toBeGreaterThan(0);
  });
});

describe('在线与离线补算一致', () => {
  it('分块补算与一次性补算结果一致', () => {
    const state = initial(7);

    const wholeRng = new Rng(state.rng);
    const whole = advance(state, world, 120, [], 0, wholeRng).state;

    const chunkRng = new Rng(state.rng);
    let chunked = state;
    for (let i = 0; i < 12; i++) {
      chunked = advance(chunked, world, 10, [], 0, chunkRng).state;
    }

    expect(chunked).toEqual(whole);
  });

  it('离线补算不触发需决策的事件', () => {
    const state = initial(7);
    const rng = new Rng(state.rng);
    const result = advance(state, { ...world, eventChancePerDay: 1 }, 360, [], 0, rng);
    expect(result.pending).toBeNull();
  });

  it('离线补算与在线行动共用同一套恢复与突破规则', () => {
    const state = { ...initial(7), xiuwei: 1 };
    const rng = new Rng(state.rng);
    const offline = advance(state, world, 200, [], 0, rng).state;

    expect(offline.attrs.qili).toBe(state.attrs.qiliMax);
    expect(offline.attrs.fali).toBe(state.attrs.faliMax);
    expect(offline.day).toBe(state.day + 200);
  });
});

describe('事件冷却、去重与触发条件', () => {
  it('长周期运行中一次性事件不重复、冷却与最小间隔成立', () => {
    const hongchenPools = ['hongchen', 'hongchen_death'];
    const isHongchen = (id: string): boolean =>
      world.events.some((def) => def.id === id && def.pools.some((pool) => hongchenPools.includes(pool)));

    let state = initial(11);
    const rng = new Rng(state.rng);
    const triggered: { id: string; day: number }[] = [];

    for (let i = 0; i < 20000; i++) {
      const result = advance(state, world, 1, POOLS, 0, rng);
      state = result.state;

      let pending = result.pending;
      for (let guard = 0; pending && guard < 20; guard++) {
        /** 多回合冲突的中间回合不是新的一次触发，不重复记录 */
        if (!pending.conflict || pending.conflict.round === 1) {
          triggered.push({ id: pending.def.id, day: state.day });
        }

        const choice = pending.view.choices[0];
        if (!choice) break;
        const resolved = resolvePending(state, world, pending, choice.index);
        state = withPending(resolved.state, resolved.pending);
        pending = resolved.pending;
      }
    }

    expect(triggered.length).toBeGreaterThan(0);

    for (const def of world.events) {
      const days = triggered.filter((entry) => entry.id === def.id).map((entry) => entry.day);

      if (def.once) expect(days.length).toBeLessThanOrEqual(1);

      if (def.cooldown !== undefined) {
        for (let i = 1; i < days.length; i++) {
          expect(days[i]! - days[i - 1]!).toBeGreaterThanOrEqual(def.cooldown);
        }
      }
    }

    for (let i = 1; i < triggered.length; i++) {
      const current = triggered[i]!;
      const previous = triggered[i - 1]!;
      if (isHongchen(current.id)) continue;
      expect(current.day - previous.day).toBeGreaterThanOrEqual(world.eventMinGapDays);
    }
  });

  it('多回合冲突在长周期循环中完整结算并遵守冷却', () => {
    const conflict: EventDef = {
      id: 'test_loop_conflict',
      kind: 'conflict',
      title: '循环冲突',
      pools: ['loop_test'],
      weight: 1,
      cooldown: 100,
      text: '用于验证多回合冲突与冷却。',
      enemy: {
        name: '木人',
        hp: 4,
        intents: [
          {
            label: '重击',
            text: '木人挥臂砸下。',
            threat: 'high',
            effects: [
              {
                target: 'g.attrs.xianli',
                op: 'sub',
                scale: 'max',
                value: { min: 0.05, max: 0.08 },
              },
            ],
          },
        ],
      },
      rounds: 3,
      timeout: [{ target: 'g.attrs.xinjing', op: 'sub', value: 1 }],
      choices: [
        { label: '攻击', enemyDamage: { success: 2, failure: 1 }, effects: [] },
        { label: '退走', retreat: true, effects: [] },
      ],
    };
    const testWorld = { ...world, events: [conflict] };
    let state = initial(31);
    const rng = new Rng(state.rng);
    const triggeredDays: number[] = [];

    for (let i = 0; i < 1200; i++) {
      const result = advance(state, testWorld, 1, ['loop_test'], 0, rng);
      state = result.state;

      let pending = result.pending;
      for (let guard = 0; pending && guard < 10; guard++) {
        if (!pending.conflict || pending.conflict.round === 1) triggeredDays.push(state.day);
        const choice = pending.view.choices[0];
        if (!choice) break;
        const resolved = resolvePending(state, testWorld, pending, choice.index);
        state = withPending(resolved.state, resolved.pending);
        pending = resolved.pending;
      }
    }

    expect(triggeredDays.length).toBeGreaterThan(1);
    for (let i = 1; i < triggeredDays.length; i++) {
      expect(triggeredDays[i]! - triggeredDays[i - 1]!).toBeGreaterThanOrEqual(100);
    }
    expect(state.pendingEvent).toBeNull();
    expect(state.eventLog[conflict.id]).toBeDefined();
  });
});

describe('存档与恢复', () => {
  it('存档恢复前后状态一致', () => {
    const state = run(42);
    expect(saveRoundTrip(state)).toEqual({ ...state, savedAt: 12345 });
  });

  it('中途存档往返不改变最终结果', () => {
    expect(normalize(run(42, 3))).toEqual(normalize(run(42)));
  });

  it('待决事件跨存档恢复后结算结果一致', () => {
    const eventful = { ...world, eventChancePerDay: 1, eventMinGapDays: 0 };
    const start = initial(21);
    const rng = new Rng(start.rng);
    const advanced = advance(start, eventful, 3, ['sect_daily'], 0, rng);
    const pending = advanced.pending;
    if (!pending) throw new Error('应触发事件');

    const choice = pending.view.choices[0];
    if (!choice) throw new Error('应有可选选项');

    const direct = resolvePending(advanced.state, eventful, pending, choice.index);

    const restored = saveRoundTrip(withPending(advanced.state, pending));
    const restoredPending = restorePending(restored, eventful);
    if (!restoredPending) throw new Error('恢复后应仍有待决事件');

    const viaSave = resolvePending(restored, eventful, restoredPending, choice.index);

    expect(viaSave.deltas).toEqual(direct.deltas);
    expect(normalize(viaSave.state)).toEqual(normalize(direct.state));
  });
});
