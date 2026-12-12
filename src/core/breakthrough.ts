import { REALM_COUNT, faliMax, xianliMax, xiuweiNeed } from './balance';
import type { EffectDelta } from './effects';
import { collectModifiers } from './item';
import { danduBreakthroughPenalty } from './dandu';
import { Rng } from './rng';
import type { GameState } from './state';
import type { World } from './world';

/** 从各大境圆满冲击下一大境的基准成功率 */
const BASE_CHANCE = [0.85, 0.75, 0.65, 0.55, 0.45, 0.35, 0.25, 0.15, 0.08];

const FAILED_XIUWEI_LOSS = 0.3;
const FAILED_XIANLI_LOSS = 0.3;
const FAILED_XINMO_GAIN = 15;
const MIN_CHANCE = 0.05;
const MAX_CHANCE = 0.95;
/** 大境突破成功可凝聚一点本源，上限三枚 */
const MAX_ORIGIN = 3;

export interface BreakthroughModifier {
  label: string;
  value: number;
}

export interface BreakthroughOdds {
  eligible: boolean;
  reason: string;
  chance: number;
  modifiers: BreakthroughModifier[];
}

export interface BreakthroughResult {
  state: GameState;
  success: boolean;
  odds: BreakthroughOdds;
  deltas: EffectDelta[];
}

/** 大境突破的成功率与修正明细；修正明细用于在界面上明示判定过程 */
export function breakthroughOdds(state: GameState, world: World): BreakthroughOdds {
  if (state.realm >= REALM_COUNT - 1) {
    return { eligible: false, reason: '已至最高境界', chance: 0, modifiers: [] };
  }
  if (state.realm % 4 !== 3) {
    return { eligible: false, reason: '需先修至本境圆满', chance: 0, modifiers: [] };
  }
  if (state.xiuwei < xiuweiNeed(state.realm)) {
    return { eligible: false, reason: '修为尚未圆满', chance: 0, modifiers: [] };
  }

  const modifiers: BreakthroughModifier[] = [
    { label: '境界基准', value: BASE_CHANCE[Math.floor(state.realm / 4)] ?? MIN_CHANCE },
    { label: '心境', value: (state.attrs.xinjing - 50) / 200 },
    { label: '心魔', value: -state.attrs.xinmo / 250 },
  ];

  if (state.dandu > 0) modifiers.push({ label: '丹毒', value: danduBreakthroughPenalty(state.dandu) });

  const gear = collectModifiers(state, world);
  if (gear.breakthrough !== 0) modifiers.push({ label: '法宝', value: gear.breakthrough });

  const total = modifiers.reduce((sum, modifier) => sum + modifier.value, 0);
  return {
    eligible: true,
    reason: '',
    chance: Math.min(MAX_CHANCE, Math.max(MIN_CHANCE, total)),
    modifiers,
  };
}

export function attemptBreakthrough(state: GameState, world: World): BreakthroughResult {
  const odds = breakthroughOdds(state, world);
  if (!odds.eligible) throw new Error(`当前不可突破：${odds.reason}`);

  const rng = new Rng(state.rng);
  const success = rng.chance('breakthrough', odds.chance);
  const need = xiuweiNeed(state.realm);
  const next: GameState = { ...state, attrs: { ...state.attrs } };
  const deltas: EffectDelta[] = [];

  if (success) {
    const realm = state.realm + 1;
    next.realm = realm;
    next.xiuwei = Math.max(0, state.xiuwei - need);
    next.attrs.xianliMax = xianliMax(realm);
    next.attrs.faliMax = faliMax(realm);
    next.attrs.xianli = next.attrs.xianliMax;
    next.attrs.fali = next.attrs.faliMax;
    next.origin = Math.min(MAX_ORIGIN, state.origin + 1);

    deltas.push({ target: 'g.realm', before: state.realm, after: realm });
    if (next.origin !== state.origin) {
      deltas.push({ target: 'g.origin', before: state.origin, after: next.origin });
    }
  } else {
    next.xiuwei = Math.max(0, state.xiuwei - need * FAILED_XIUWEI_LOSS);
    next.attrs.xianli = Math.max(0, state.attrs.xianli - state.attrs.xianliMax * FAILED_XIANLI_LOSS);
    next.attrs.xinmo = Math.min(100, state.attrs.xinmo + FAILED_XINMO_GAIN);

    deltas.push(
      { target: 'g.xiuwei', before: state.xiuwei, after: next.xiuwei },
      { target: 'g.attrs.xianli', before: state.attrs.xianli, after: next.attrs.xianli },
      { target: 'g.attrs.xinmo', before: state.attrs.xinmo, after: next.attrs.xinmo },
    );
  }

  return { state: { ...next, rng: rng.snapshot() }, success, odds, deltas };
}
