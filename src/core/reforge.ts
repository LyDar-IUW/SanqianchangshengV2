import { registerItem } from './codex';
import { gainNurture, BOND_NURTURE } from './bonded';
import { daotuTraits } from './daotu';
import {
  AFFIX_SLOTS,
  findItem,
  ownedFacilities,
  type ItemInstance,
  type QualityId,
} from './item';
import { Rng } from './rng';
import { advance } from './sim';
import type { GameState } from './state';
import type { World } from './world';

export interface ReforgeCost {
  lingshi: number;
  qili: number;
  days: number;
}

export type ReforgeFailure =
  | 'not-found'
  | 'not-weapon'
  | 'no-affix-slots'
  | 'missing-facility'
  | 'not-enough-lingshi'
  | 'not-enough-qili'
  | 'invalid-seal';

export interface ReforgeSuccess {
  ok: true;
  state: GameState;
  item: ItemInstance;
  sealed: { id: string; tier: number } | null;
  rerolled: { id: string; tier: number }[];
  cost: ReforgeCost;
}

export type ReforgeResult = ReforgeSuccess | { ok: false; reason: ReforgeFailure };

/**
 * 重铸费用：按品质总槽位与是否封印计算。
 * 封印一条后只重铸其余槽位，费用相应降低；无词条槽位的下品不可重铸。
 */
export function reforgeCost(quality: QualityId, hasSeal: boolean, discount = 0): ReforgeCost | null {
  const slots = AFFIX_SLOTS[quality];
  const total = slots.prefix + slots.suffix;
  if (total <= 0) return null;
  const rerolled = total - (hasSeal ? 1 : 0);
  if (rerolled <= 0) return null;
  const rate = 1 - Math.min(0.5, Math.max(0, discount));
  const scaled = (base: number): number => Math.max(1, Math.round(base * rate));
  return {
    lingshi: scaled(10 + 8 * rerolled),
    qili: scaled(2 + rerolled),
    days: 1 + rerolled,
  };
}

function hasForgeFacility(state: GameState, world: World): boolean {
  const facilities = new Set<string>(world.map.nodes[state.location]?.facilities ?? []);
  for (const granted of ownedFacilities(state, world)) facilities.add(granted);
  return facilities.has('forging');
}

/**
 * 重铸仙器词条：可封印一条现有词条保留，其余按品质槽位重新抽取；
 * 遵守「同组互斥 + 前缀 / 后缀槽位上限」，新出现的词条登记进图鉴。
 */
export function reforge(
  state: GameState,
  world: World,
  uid: string,
  sealIndex: number | null = null,
): ReforgeResult {
  const item = findItem(state, uid);
  if (!item) return { ok: false, reason: 'not-found' };
  const def = world.items[item.defId];
  /** 仙器与法宝均可重铸（C-018）；错误码沿用 not-weapon 表示非此类装备 */
  if (!def || (def.kind !== 'weapon' && def.kind !== 'artifact')) {
    return { ok: false, reason: 'not-weapon' };
  }

  const capacity = AFFIX_SLOTS[item.quality];
  const totalSlots = capacity.prefix + capacity.suffix;
  if (totalSlots <= 0) return { ok: false, reason: 'no-affix-slots' };
  if (!hasForgeFacility(state, world)) return { ok: false, reason: 'missing-facility' };

  let sealed: { id: string; tier: number } | null = null;
  let sealedSlot: 'prefix' | 'suffix' | null = null;
  let sealedGroup: string | null = null;
  if (sealIndex !== null) {
    if (!Number.isInteger(sealIndex) || sealIndex < 0 || sealIndex >= item.affixes.length) {
      return { ok: false, reason: 'invalid-seal' };
    }
    const picked = item.affixes[sealIndex];
    const affix = picked ? world.affixes.find((candidate) => candidate.id === picked.id) : undefined;
    if (!picked || !affix) return { ok: false, reason: 'invalid-seal' };
    sealed = { id: picked.id, tier: picked.tier };
    sealedSlot = affix.slot;
    sealedGroup = affix.group;
  }

  const cost = reforgeCost(item.quality, sealed !== null, daotuTraits(state, world).reforgeDiscount ?? 0);
  if (!cost) return { ok: false, reason: 'invalid-seal' };
  if (state.attrs.lingshi < cost.lingshi) return { ok: false, reason: 'not-enough-lingshi' };
  if (state.attrs.qili < cost.qili) return { ok: false, reason: 'not-enough-qili' };

  const rng = new Rng(state.rng);
  const remaining = { prefix: capacity.prefix, suffix: capacity.suffix };
  if (sealedSlot) remaining[sealedSlot] -= 1;
  if (remaining.prefix < 0 || remaining.suffix < 0) return { ok: false, reason: 'invalid-seal' };

  const usedGroups = new Set<string>();
  if (sealedGroup) usedGroups.add(sealedGroup);

  const rerolled: { id: string; tier: number }[] = [];
  for (const slot of ['prefix', 'suffix'] as const) {
    for (let i = 0; i < remaining[slot]; i++) {
      const candidates = world.affixes.filter(
        (affix) => affix.slot === slot && affix.only.includes(def.kind) && !usedGroups.has(affix.group),
      );
      if (candidates.length === 0) break;

      const affix = candidates[rng.weighted('item', candidates.map(() => 1))];
      if (!affix) break;
      const tier = affix.tiers[rng.weighted('item', affix.tiers.map((candidate) => candidate.weight))];
      if (!tier) break;

      usedGroups.add(affix.group);
      rerolled.push({ id: affix.id, tier: tier.tier });
    }
  }

  const affixes = [...(sealed ? [sealed] : []), ...rerolled];
  const updatedItem: ItemInstance = { ...item, affixes };

  let next: GameState = {
    ...state,
    attrs: {
      ...state.attrs,
      lingshi: state.attrs.lingshi - cost.lingshi,
      qili: state.attrs.qili - cost.qili,
    },
    inventory: state.inventory.map((entry) => (entry.uid === item.uid ? updatedItem : entry)),
  };
  next = registerItem(next, updatedItem);
  const advanced = advance(next, world, cost.days, [], 0, rng, { eventChance: 0 });
  next = { ...advanced.state, rng: rng.snapshot() };
  /** 重铸成功可为器魂道途的本命法器积累蕴养（C-017） */
  next = gainNurture(next, world, BOND_NURTURE.reforge);

  return {
    ok: true,
    state: next,
    item: updatedItem,
    sealed,
    rerolled,
    cost,
  };
}
