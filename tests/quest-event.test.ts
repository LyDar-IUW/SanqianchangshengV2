import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { Rng } from '../src/core/rng';
import { advance, advanceBackground, performAction } from '../src/core/sim';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld('sect');

function atBackhill(): GameState {
  return createInitialState({
    seed: 20261219,
    pathId: world.pathId,
    daotuId: 'lianqi',
    startNode: 'node_backhill',
    knownNodes: [],
    now: 0,
  });
}

/** 主线第 4 章「后山除妖」进行中（第 2 环已完成） */
function withTrialBeastQuest(state: GameState): GameState {
  return {
    ...state,
    quests: {
      q_main_sect_11: { status: 'done', progress: {} },
      q_main_sect_12: { status: 'active', progress: { slay_beast: 0 } },
    },
  };
}

describe('任务点名事件优先触发', () => {
  it('后山采集必遇试炼妖兽，不再被随机权重与最小间隔拖住', () => {
    const state = withTrialBeastQuest(atBackhill());
    for (const seed of [1, 7, 42, 20261219]) {
      const result = performAction({ ...state, rng: { seed, streams: {} } }, world, 'gather');
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.pending?.def.id).toBe('cf_ls_trial_beast');
    }
  });

  it('在后山停留（背景推进）也会触发试炼妖兽', () => {
    const result = advanceBackground(withTrialBeastQuest(atBackhill()), world, 1, true);
    expect(result.pending?.def.id).toBe('cf_ls_trial_beast');
  });

  it('明确关闭事件判定（eventChance 0）时不强制触发', () => {
    const result = advance(
      withTrialBeastQuest(atBackhill()),
      world,
      1,
      ['wild_encounter', 'gather'],
      0,
      Rng.create(9),
      { eventChance: 0 },
    );
    expect(result.pending).toBeNull();
  });

  it('步骤进度已满足或任务未激活时不强制触发', () => {
    const completed: GameState = {
      ...atBackhill(),
      quests: {
        q_main_sect_11: { status: 'done', progress: {} },
        q_main_sect_12: { status: 'active', progress: { slay_beast: 1 } },
      },
    };
    const afterDone = advance(completed, world, 1, ['wild_encounter', 'gather'], 0, Rng.create(9), {
      eventChance: 0,
    });
    expect(afterDone.pending).toBeNull();

    const idle: GameState = { ...atBackhill(), quests: { q_main_sect_11: { status: 'done', progress: {} } } };
    const notAccepted = advance(idle, world, 1, ['wild_encounter', 'gather'], 0, Rng.create(9), {
      eventChance: 0,
    });
    expect(notAccepted.pending).toBeNull();
  });
});
