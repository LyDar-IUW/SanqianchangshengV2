import { PATHS, loadWorld, realmName } from '../src/content';
import { cultivationPerDay, xiuweiNeed } from '../src/core/balance';
import { attemptBreakthrough, breakthroughOdds } from '../src/core/breakthrough';
import { neighbors } from '../src/core/map';
import { syncQuests } from '../src/core/quest';
import { isDead, reincarnate } from '../src/core/reincarnate';
import { performAction, resolvePending, restorePending, advanceBackground, withPending } from '../src/core/sim';
import { createInitialState, type GameState } from '../src/core/state';
import type { EventDef, EventView } from '../src/core/event';
import type { World } from '../src/core/world';

const SECLUDE_ORDER = ['seclude_century', 'seclude_decade', 'seclude_year', 'seclude'] as const;

/** 按剩余修为挑一个不浪费的闭关时长 */
function pickSeclude(state: GameState, world: World): string {
  const remaining = Math.max(0, (xiuweiNeed(state.realm) - state.xiuwei) / cultivationPerDay(state.realm));
  for (const id of SECLUDE_ORDER) {
    const action = world.actions[id];
    if (action && action.days <= remaining && state.attrs.qili >= action.qili) return id;
  }
  return 'seclude';
}

interface Strategy {
  id: string;
  label: string;
  mode: 'action' | 'background';
  pick: (state: GameState, world: World) => string;
}

const STRATEGIES: Strategy[] = [
  { id: 'seclude', label: '闭关优先', mode: 'action', pick: (state, world) => pickSeclude(state, world) },
  {
    id: 'mixed',
    label: '闭关与游历交替',
    mode: 'action',
    pick: (state, world) => (state.day % 2 === 0 ? pickSeclude(state, world) : 'visit'),
  },
  { id: 'wander', label: '游历优先', mode: 'action', pick: () => 'visit' },
  { id: 'idle', label: '挂机修炼', mode: 'background', pick: () => 'seclude' },
];

interface Report {
  strategy: string;
  seed: number;
  milestones: { realm: number; day: number }[];
  actions: number;
  events: number;
  attempts: number;
  successes: number;
  deaths: number;
  npcDeaths: number;
  finalRealm: number;
  finalDay: number;
}

/**
 * 估一个选项对仙力的净消耗（正数为扣血）。
 * 模拟器原先固定点第一个选项，只要该选项带代价就会一路自损；
 * 这里改成优先选择不扣仙力的选项，更接近真人。
 */
function xianliCost(def: EventDef, index: number): number {
  const choice = def.choices[index];
  if (!choice) return 0;

  let total = 0;
  for (const effect of [
    ...(choice.cost ?? []),
    ...(choice.effects ?? []),
    ...(choice.success ?? []),
    ...(choice.failure ?? []),
  ]) {
    if (effect.target !== 'g.attrs.xianli') continue;
    const value = typeof effect.value === 'number' ? effect.value : (effect.value.min + effect.value.max) / 2;
    const amount = effect.scale === 'max' ? value * 100 : value;
    total += effect.op === 'sub' ? amount : effect.op === 'add' ? -amount : 0;
  }
  return total;
}

/** 在可选选项里挑仙力代价最低的一个；同代价时保留靠前的 */
function pickSafestChoice(def: EventDef, view: EventView): number {
  let best = view.choices[0]?.index ?? 0;
  let bestCost = Number.POSITIVE_INFINITY;

  for (const item of view.choices) {
    const cost = xianliCost(def, item.index);
    if (cost < bestCost) {
      bestCost = cost;
      best = item.index;
    }
  }
  return best;
}

function settle(state: GameState, world: World): { state: GameState; events: number } {
  let current = state;
  let events = 0;

  for (let guard = 0; guard < 50; guard++) {
    const pending = restorePending(current, world);
    if (!pending) break;

    const choice = pending.view.choices[0];
    if (!choice) break;

    events += 1;
    const result = resolvePending(current, world, pending, pickSafestChoice(pending.def, pending.view));
    const synced = syncQuests(result.state, world.quests, { kind: 'event', eventId: pending.def.id });
    current = withPending(synced.state, result.pending);
  }

  return { state: current, events };
}

function simulate(
  strategy: Strategy,
  seed: number,
  maxDays: number,
  maxActions: number,
  world: World,
): Report {
  let state = createInitialState({
    seed,
    pathId: world.pathId,
    daotuId: 'lianqi',
    startNode: world.startNode,
    knownNodes: neighbors(world.map, world.startNode),
    initial: world.initial,
    now: 0,
  });

  const milestones = [{ realm: state.realm, day: state.day }];
  let actions = 0;
  let events = 0;
  let attempts = 0;
  let successes = 0;
  let deaths = 0;

  while (state.day < maxDays && state.realm < 39 && actions < maxActions) {
    if (isDead(state)) {
      const reborn = reincarnate(state, world, '仙力枯竭', 0);
      if (!reborn.ok) break;
      state = reborn.state;
      deaths += 1;
      milestones.push({ realm: state.realm, day: state.day });
      continue;
    }

    if (breakthroughOdds(state, world).eligible) {
      const result = attemptBreakthrough(state, world);
      state = result.state;
      attempts += 1;
      if (result.success) {
        successes += 1;
        milestones.push({ realm: state.realm, day: state.day });
      }
      continue;
    }

    if (strategy.mode === 'background') {
      const result = advanceBackground(
        { ...state, persistentAction: strategy.pick(state, world) },
        world,
        360,
        true,
      );
      const settled = settle(result.state, world);
      state = settled.state;
      events += settled.events;
      actions += 1;
      continue;
    }

    const picked = performAction(state, world, strategy.pick(state, world));
    if (!picked.ok && picked.reason === 'not-enough-qili') {
      // 气力不足时真人会歇一阵再动，而不是硬顶着去游历；不休息会让短行动地图被事件淹没
      state = advanceBackground(state, world, 30, false).state;
      actions += 1;
      continue;
    }

    const result = picked.ok ? picked : performAction(state, world, 'visit');
    if (!result.ok) break;

    const synced = syncQuests(result.state, world.quests, { kind: 'none' });
    const settled = settle(withPending(synced.state, result.pending), world);
    state = settled.state;
    events += settled.events;
    actions += 1;
  }

  const npcDeaths = world.npcs.filter((def) => state.npcs[def.id]?.alive === false).length;

  return {
    strategy: strategy.label,
    seed,
    milestones,
    actions,
    events,
    attempts,
    successes,
    deaths,
    npcDeaths,
    finalRealm: state.realm,
    finalDay: state.day,
  };
}

const seedCount = Number(process.argv[2] ?? 3);
const maxDays = Number(process.argv[3] ?? 40_000_000);
const maxActions = Number(process.argv[4] ?? 200_000);
/** 只模拟某一条仙途；不传则模拟全部 */
const onlyPath = process.argv[5];
const seeds = Array.from({ length: seedCount }, (_, index) => 20261211 + index * 977);

console.log(`平衡模拟：${seedCount} 个种子，上限 ${maxDays} 修仙日 / ${maxActions} 次行动\n`);

for (const path of PATHS) {
  if (onlyPath && path.id !== onlyPath) continue;

  let world: World;
  try {
    world = loadWorld(path.id);
  } catch (error) {
    console.log(`${path.name}：世界载入失败（${error instanceof Error ? error.message : String(error)}）\n`);
    continue;
  }

  const reports: Report[] = [];
  for (const strategy of STRATEGIES) {
    for (const seed of seeds) {
      reports.push(simulate(strategy, seed, maxDays, maxActions, world));
    }
  }

  console.log(`${path.name}（${world.realmName}）`);
  console.log('策略              最终境界      修仙日      行动    事件   突破成/试   死亡   故人坐化');
  for (const strategy of STRATEGIES) {
    const group = reports.filter((report) => report.strategy === strategy.label);
    const average = (pick: (report: Report) => number): number =>
      group.reduce((sum, report) => sum + pick(report), 0) / group.length;

    console.log(
      [
        strategy.label.padEnd(10, '　'),
        realmName(Math.round(average((report) => report.finalRealm))).padEnd(8, '　'),
        String(Math.round(average((report) => report.finalDay))).padStart(10),
        String(Math.round(average((report) => report.actions))).padStart(8),
        String(Math.round(average((report) => report.events))).padStart(8),
        `${Math.round(average((report) => report.successes))}/${Math.round(average((report) => report.attempts))}`.padStart(10),
        String(Math.round(average((report) => report.deaths))).padStart(6),
        String(Math.round(average((report) => report.npcDeaths))).padStart(8),
      ].join('  '),
    );
  }

  const primary = reports.find((report) => report.strategy === '闭关优先');
  if (primary) {
    console.log(`\n闭关优先（种子 ${primary.seed}）的境界节奏`);
    console.log('境界          累计修仙日   累计修仙年');
    for (const milestone of primary.milestones) {
      console.log(
        [
          realmName(milestone.realm).padEnd(8, '　'),
          String(milestone.day).padStart(10),
          (milestone.day / 360).toFixed(1).padStart(12),
        ].join('   '),
      );
    }
  }
  console.log('');
}
