import { loadWorld, realmName } from '../src/content';
import { cultivationPerDay, xiuweiNeed } from '../src/core/balance';
import { attemptBreakthrough, breakthroughOdds } from '../src/core/breakthrough';
import { syncQuests } from '../src/core/quest';
import { createInitialState, type GameState } from '../src/core/state';
import { performAction, resolvePending, restorePending, withPending } from '../src/core/sim';

const world = loadWorld();

const SECONDS_PER_DAY_1X = 1 / 0.25;
const SECONDS_PER_DAY_16X = 1 / 4;

interface Report {
  seed: number;
  milestones: { realm: number; day: number }[];
  events: number;
  actions: number;
  attempts: number;
  successes: number;
  npcDeaths: number;
  finalDay: number;
  finalRealm: number;
}

const SECLUDE_ORDER = ['seclude_century', 'seclude_decade', 'seclude_year', 'seclude'] as const;

/** 模拟玩家的朴素策略：按剩余修为挑一个不浪费的闭关时长 */
function pickSeclude(state: GameState): string {
  const remaining = Math.max(0, (xiuweiNeed(state.realm) - state.xiuwei) / cultivationPerDay(state.realm));
  for (const id of SECLUDE_ORDER) {
    const action = world.actions[id];
    if (action && action.days <= remaining && state.attrs.qili >= action.qili) return id;
  }
  return 'seclude';
}

function settle(state: GameState): { state: GameState; events: number } {
  let current = state;
  let events = 0;

  for (let guard = 0; guard < 50; guard++) {
    const pending = restorePending(current, world);
    if (!pending) break;

    const choice = pending.view.choices[0];
    if (!choice) break;

    events += 1;
    const result = resolvePending(current, world, pending, choice.index);
    const synced = syncQuests(result.state, world.quests, { kind: 'event', eventId: pending.def.id });
    current = withPending(synced.state, result.pending);
  }

  return { state: current, events };
}

function simulate(seed: number, maxDays: number): Report {
  let state = createInitialState({
    seed,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: world.startNode,
    knownNodes: ['node_market'],
    now: 0,
  });

  const milestones = [{ realm: state.realm, day: state.day }];
  let events = 0;
  let actions = 0;
  let attempts = 0;
  let successes = 0;

  while (state.day < maxDays && state.realm < 39) {
    if (breakthroughOdds(state).eligible) {
      const result = attemptBreakthrough(state);
      state = result.state;
      attempts += 1;
      if (result.success) {
        successes += 1;
        milestones.push({ realm: state.realm, day: state.day });
      }
      continue;
    }

    const action = performAction(state, world, pickSeclude(state));
    if (!action.ok) {
      const fallback = performAction(state, world, 'visit');
      if (!fallback.ok) break;
      const synced = syncQuests(fallback.state, world.quests, { kind: 'none' });
      const settled = settle(withPending(synced.state, fallback.pending));
      state = settled.state;
      events += settled.events;
      actions += 1;
      continue;
    }

    const synced = syncQuests(action.state, world.quests, { kind: 'none' });
    const settled = settle(withPending(synced.state, action.pending));
    state = settled.state;
    events += settled.events;
    actions += 1;
  }

  const npcDeaths = world.npcs.filter((def) => state.npcs[def.id]?.alive === false).length;

  return {
    seed,
    milestones,
    events,
    actions,
    attempts,
    successes,
    npcDeaths,
    finalDay: state.day,
    finalRealm: state.realm,
  };
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds.toFixed(0)} 秒`;
  if (seconds < 3600) return `${(seconds / 60).toFixed(1)} 分钟`;
  if (seconds < 86400) return `${(seconds / 3600).toFixed(1)} 小时`;
  return `${(seconds / 86400).toFixed(1)} 天`;
}

const seed = Number(process.argv[2] ?? 20261211);
const maxDays = Number(process.argv[3] ?? 40000);
const report = simulate(seed, maxDays);

console.log(`种子 ${seed}，模拟上限 ${maxDays} 修仙日`);
console.log('');
console.log('境界          累计修仙日   累计修仙年   1× 真实时间     16× 真实时间');
for (const milestone of report.milestones) {
  const days = milestone.day;
  console.log(
    [
      realmName(milestone.realm).padEnd(8, '　'),
      String(days).padStart(8),
      (days / 360).toFixed(1).padStart(10),
      formatDuration(days * SECONDS_PER_DAY_1X).padStart(12),
      formatDuration(days * SECONDS_PER_DAY_16X).padStart(12),
    ].join('   '),
  );
}

console.log('');
console.log(
  `行动 ${report.actions} 次，事件 ${report.events} 次，突破尝试 ${report.attempts} 次（成功 ${report.successes} 次），故人坐化 ${report.npcDeaths} 位`,
);
console.log(`最终：${realmName(report.finalRealm)}，第 ${report.finalDay} 日`);
