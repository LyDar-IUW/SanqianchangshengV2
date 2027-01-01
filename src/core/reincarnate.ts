import { neighbors } from './map';
import { legacyGain, legacyStartLingshi } from './meta';
import { createInitialState, type GameState } from './state';
import type { World } from './world';

export interface PastLife {
  life: number;
  realm: number;
  days: number;
  cause: string;
  events: number;
  npcs: number;
}

/** 仙力归零即视为死亡 */
export function isDead(state: GameState): boolean {
  return state.attrs.xianli <= 0;
}

export function summarizeLife(state: GameState, cause: string): PastLife {
  return {
    life: state.life,
    realm: state.realm,
    days: state.day,
    cause,
    events: Object.keys(state.eventLog).length,
    npcs: Object.keys(state.npcs).length,
  };
}

export type ReincarnateResult =
  | { ok: true; state: GameState }
  | { ok: false; reason: 'no-origin' };

/**
 * 转世：消耗一点仙道本源，从头开始。
 * 保留：本源（减一）、前世录、图鉴、印记、随机种子、仙途道途、轮回道韵 / 传承 / 已达成目标（C-019）。
 * 获得：道韵 `legacyGain`；传承 `startLingshi` 叠加到新世初始灵石。
 * 清除：境界、修为、属性、灵石、行囊、装备、百艺、灵田、任务、事件记录、地图探索、故人录、
 * 已堪舆线索 clues 与进行中的远航秘境 expedition（丢弃 stash）；自律策略 rules 保留但 enabled 重置为 false。
 * 本源耗尽时死亡即轮回中断，由调用方决定如何收场。
 */
export function reincarnate(
  state: GameState,
  world: World,
  cause: string,
  now: number,
): ReincarnateResult {
  if (state.origin <= 0) return { ok: false, reason: 'no-origin' };

  const summary = summarizeLife(state, cause);
  const fresh = createInitialState({
    seed: state.seed,
    pathId: state.pathId,
    daotuId: state.daotuId,
    startNode: world.startNode,
    knownNodes: neighbors(world.map, world.startNode),
    initial: world.initial,
    now,
  });

  /** 仙法无上限的跨世积累：道途带 crossLifeInsight 时，已学功法保留到新世（C-017） */
  const keepsTechniques = world.daotu.some(
    (candidate) => candidate.id === state.daotuId && candidate.traits?.crossLifeInsight === true,
  );

  const startBonus = legacyStartLingshi(state, world);

  return {
    ok: true,
    state: {
      ...fresh,
      attrs: { ...fresh.attrs, lingshi: fresh.attrs.lingshi + startBonus },
      techniques: keepsTechniques ? [...state.techniques] : [],
      origin: state.origin - 1,
      life: state.life + 1,
      pastLives: [...state.pastLives, summary],
      codex: state.codex,
      marks: state.marks,
      legacy: state.legacy + legacyGain(state),
      legacyRanks: state.legacyRanks,
      achievements: state.achievements,
      tipsSeen: state.tipsSeen,
      clues: [],
      expedition: null,
      strategy: { enabled: false, rules: state.strategy.rules.map((rule) => ({ ...rule })) },
      rng: state.rng,
    },
  };
}
