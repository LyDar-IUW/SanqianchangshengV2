import {
  BOND_NURTURE,
  BOND_TRANSFER_COST,
  BOND_TRANSFER_KEEP,
  bondedBonus,
  bondedSteps,
  nurtureCap,
  type BondedBonus,
} from './bonded-rules';
import { daotuTraits } from './daotu';
import { Rng } from './rng';
import { advance } from './sim';
import type { GameState } from './state';
import type { World } from './world';

export { bondedBonus, bondedSteps, nurtureCap, BOND_NURTURE, BOND_TRANSFER_COST, BOND_MAX_STEPS, BOND_STEP_SIZE } from './bonded-rules';
export type { BondedBonus };

export type BondFailure =
  | 'not-found'
  | 'not-weapon'
  | 'no-trait'
  | 'same-bonded'
  | 'not-enough-lingshi'
  | 'not-enough-qili';

export type BondResult =
  | { ok: true; state: GameState; transferred: boolean }
  | { ok: false; reason: BondFailure };

/** 当前道途是否开启「本命法器」通道 */
export function supportsBond(state: GameState, world: World): boolean {
  return daotuTraits(state, world).bondedArtifact === true;
}

function activeBondedUid(state: GameState): string | null {
  if (!state.bonded) return null;
  return state.inventory.some((item) => item.uid === state.bonded?.uid) ? state.bonded.uid : null;
}

/**
 * 祭炼 / 改绑本命法器（C-017）：
 * - 仅当前道途 traits.bondedArtifact 为真时可操作；
 * - 首次绑定免费；已有本命时改绑消耗灵石 20 / 气力 2 / 1 日，蕴养减半；
 * - 只接受行囊中的仙器（weapon），同一时刻仅一件。
 */
export function bindArtifact(state: GameState, world: World, uid: string): BondResult {
  if (!supportsBond(state, world)) return { ok: false, reason: 'no-trait' };

  const item = state.inventory.find((candidate) => candidate.uid === uid);
  if (!item) return { ok: false, reason: 'not-found' };
  if (world.items[item.defId]?.kind !== 'weapon') return { ok: false, reason: 'not-weapon' };

  const currentUid = activeBondedUid(state);
  const current = currentUid ? state.bonded : null;
  if (current?.uid === uid) return { ok: false, reason: 'same-bonded' };

  if (!current) {
    return { ok: true, transferred: false, state: { ...state, bonded: { uid, nurture: 0 } } };
  }

  if (state.attrs.lingshi < BOND_TRANSFER_COST.lingshi) {
    return { ok: false, reason: 'not-enough-lingshi' };
  }
  if (state.attrs.qili < BOND_TRANSFER_COST.qili) {
    return { ok: false, reason: 'not-enough-qili' };
  }

  const rng = new Rng(state.rng);
  const paid: GameState = {
    ...state,
    attrs: {
      ...state.attrs,
      lingshi: state.attrs.lingshi - BOND_TRANSFER_COST.lingshi,
      qili: state.attrs.qili - BOND_TRANSFER_COST.qili,
    },
    bonded: {
      uid,
      nurture: Math.min(nurtureCap(state.realm), Math.floor(current.nurture * BOND_TRANSFER_KEEP)),
    },
  };
  const advanced = advance(paid, world, BOND_TRANSFER_COST.days, [], 0, rng, { eventChance: 0 }).state;

  return { ok: true, transferred: true, state: { ...advanced, rng: rng.snapshot() } };
}

/**
 * 累积蕴养值：仅当道途开启本命法器、已绑定且绑定仙器仍在行囊时生效；
 * 炼器成功 +2、重铸成功 +1，不超过当前境界上限。
 */
export function gainNurture(state: GameState, world: World, amount: number): GameState {
  if (amount <= 0 || !supportsBond(state, world)) return state;
  const bonded = state.bonded;
  if (!bonded) return state;

  const item = state.inventory.find((candidate) => candidate.uid === bonded.uid);
  if (!item || world.items[item.defId]?.kind !== 'weapon') return state;

  const nurture = Math.min(nurtureCap(state.realm), bonded.nurture + amount);
  if (nurture === bonded.nurture) return state;
  return { ...state, bonded: { ...bonded, nurture } };
}
