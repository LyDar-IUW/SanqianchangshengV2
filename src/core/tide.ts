import type { GameState } from './state';
import type { World } from './world';

export interface TideInfo {
  value: 0 | 1;
  label: '涨潮' | '退潮';
  daysToSwitch: number;
}

/** 与界面「第 N 日」显示一致的日号（state.day 为已度过天数，当前第几天 = floor(day) + 1） */
export function tideDayNumber(state: Pick<GameState, 'day'>): number {
  return Math.max(0, Math.floor(state.day)) + 1;
}

/**
 * 潮位纯函数（C-022，HF 热修对齐日号）：按玩家可见的「第 N 日」（1 起算）划分周期。
 * 第 1..half 日为涨潮（value=1），第 half+1..periodDays 日为退潮（value=0），half = floor(periodDays / 2)。
 * 例如 periodDays=60：第 1–30 日涨潮（第 30 日显示「1 日后转潮」），第 31–60 日退潮。
 * daysToSwitch 与 state.day 推进严格一致：再过 daysToSwitch 个修仙日即进入新潮位。
 * 未配置 tide 的地图返回 null；表达式 tide 在未配置地图取 0。
 */
export function tideInfo(
  state: Pick<GameState, 'day'>,
  world: Pick<World, 'tide'> | { tide?: { periodDays: number } | undefined },
): TideInfo | null {
  const periodDays = world.tide?.periodDays;
  if (periodDays === undefined || periodDays < 1) return null;
  const half = Math.floor(periodDays / 2);
  const pos = Math.max(0, Math.floor(state.day)) % periodDays;
  if (pos < half) {
    return { value: 1, label: '涨潮', daysToSwitch: half - pos };
  }
  return { value: 0, label: '退潮', daysToSwitch: periodDays - pos };
}
