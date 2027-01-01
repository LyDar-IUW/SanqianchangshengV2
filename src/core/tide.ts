import type { GameState } from './state';
import type { World } from './world';

export interface TideInfo {
  value: 0 | 1;
  label: '涨潮' | '退潮';
  daysToSwitch: number;
}

/**
 * 潮位纯函数（C-022）：day % periodDays < half（half = floor(periodDays / 2)）为涨潮（value=1），否则退潮（value=0）。
 * 未配置 tide 的地图返回 null；表达式 tide 在未配置地图取 0。
 */
export function tideInfo(
  state: Pick<GameState, 'day'>,
  world: Pick<World, 'tide'> | { tide?: { periodDays: number } | undefined },
): TideInfo | null {
  const periodDays = world.tide?.periodDays;
  if (periodDays === undefined || periodDays < 1) return null;
  const half = Math.floor(periodDays / 2);
  const pos = Math.floor(state.day) % periodDays;
  if (pos < half) {
    return { value: 1, label: '涨潮', daysToSwitch: half - pos };
  }
  return { value: 0, label: '退潮', daysToSwitch: periodDays - pos };
}
