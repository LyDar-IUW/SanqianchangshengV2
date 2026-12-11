export const DAYS_PER_MONTH = 30;
export const DAYS_PER_YEAR = 360;

/** 1× 时背景时钟速率：修仙日 / 真实秒 */
export const BACKGROUND_RATE = 0.25;

/** 离线固定按 1× 折算，不享受倍速 */
export const OFFLINE_RATE = BACKGROUND_RATE;

/** 离线封顶：12 真实小时，对应 10,800 修仙日 ≈ 30 修仙年 */
export const OFFLINE_CAP_SECONDS = 12 * 60 * 60;

export const SPEED_TIERS = [1, 4, 16] as const;
export type SpeedTier = (typeof SPEED_TIERS)[number];

export function isValidElapsed(realSeconds: number): boolean {
  return Number.isFinite(realSeconds) && realSeconds >= 0;
}

/** 背景时钟推进的修仙日；需决策事件暂停期间不调用 */
export function backgroundDays(realSeconds: number, speed: SpeedTier): number {
  if (!isValidElapsed(realSeconds)) return 0;
  return realSeconds * BACKGROUND_RATE * speed;
}

/** 离线补算的修仙日；非法耗时（负数、NaN、无穷）与系统时间被改一律按 0 处理 */
export function offlineDays(realSeconds: number): number {
  if (!isValidElapsed(realSeconds)) return 0;
  return Math.min(realSeconds, OFFLINE_CAP_SECONDS) * OFFLINE_RATE;
}

export function yearsOf(days: number): number {
  return days / DAYS_PER_YEAR;
}
