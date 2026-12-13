/** 丹毒：服丹累积、随时间化解的负面状态。独立成文件，避免与 item 形成循环依赖。 */
export const DANDU_MAX = 100;

/** 各品质丹药的丹毒基准（下品 → 仙品） */
export const DANDU_BY_QUALITY = [4, 7, 10, 14, 20] as const;

/** 炼丹道途"以丹养身"，丹毒只积一半 */
const DAOTU_DANDU_FACTOR: Record<string, number> = { dandu: 0.5 };

/** 每日自然化解的丹毒 */
export const DANDU_DECAY_PER_DAY = 1;

/** 服一枚某品质丹药会积多少丹毒；道途写了 traits.danduFactor 时以内容为准 */
export function danduGain(qualityIndex: number, daotuId: string, factor?: number): number {
  const base = DANDU_BY_QUALITY[qualityIndex] ?? DANDU_BY_QUALITY[0] ?? 4;
  const resolved = factor ?? DAOTU_DANDU_FACTOR[daotuId] ?? 1;
  return Math.round(base * resolved);
}

/** 丹毒对突破成功率的影响：满值时 -40% */
export function danduBreakthroughPenalty(dandu: number): number {
  return -Math.min(DANDU_MAX, Math.max(0, dandu)) / 250;
}

/**
 * 药性递减：短期内连服同一种丹药，效果按 0.75 的幂次衰减，最低降到四成。
 * streak 为本次之前已连服的次数（0 表示这次是首服）；relief 为道途的缓解（0–0.2）。
 */
export function medicineTolerance(streak: number, relief = 0): number {
  const factor = 0.75 + Math.min(0.2, Math.max(0, relief));
  return Math.max(0.4, Math.pow(factor, Math.max(0, streak)));
}
