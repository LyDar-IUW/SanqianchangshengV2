/**
 * 地图的氛围：昼夜更迭、星辰轮转与季节变化。
 * 这些只是视觉节奏，按真实时间流逝，不与修仙日流速绑定。
 */

export interface Ambience {
  /** 0 为午夜，0.5 为正午 */
  dayPhase: number;
  /** 白昼程度 0..1 */
  dayness: number;
  /** 星图绕天极旋转的角度（弧度） */
  starAngle: number;
  /** 0 春 1 夏 2 秋 3 冬 */
  season: number;
  /** 季节内进度 0..1 */
  seasonProgress: number;
  /** 真实时间（秒），用于粒子漂移 */
  time: number;
}

/** 一次昼夜更迭的真实秒数 */
export const DAY_SECONDS = 180;
/** 一个季节的真实秒数 */
export const SEASON_SECONDS = 90;

export function ambienceAt(realSeconds: number): Ambience {
  const dayPhase = (realSeconds % DAY_SECONDS) / DAY_SECONDS;
  const dayness = (1 - Math.cos(dayPhase * Math.PI * 2)) / 2;
  const yearProgress = (realSeconds % (SEASON_SECONDS * 4)) / (SEASON_SECONDS * 4);

  return {
    dayPhase,
    dayness,
    starAngle: dayPhase * Math.PI * 2,
    season: Math.floor(yearProgress * 4),
    seasonProgress: (yearProgress * 4) % 1,
    time: realSeconds,
  };
}
