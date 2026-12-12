/** 小境总数：10 大境 × 4 小境 */
export const REALM_COUNT = 40;

export const QILI_MAX = 50;
export const INITIAL_QILI = 8;
export const INITIAL_LINGSHI = 20;
export const INITIAL_XINJING = 1;

/** 境界基准曲线 B(n) = 2.5 ^ ((n - 1) / 4)，n 为小境序号（从 1 起） */
export function realmBase(realmIndex: number): number {
  return Math.pow(2.5, realmIndex / 4);
}

export function xianliMax(realmIndex: number, daotuFactor = 1): number {
  return 100 * realmBase(realmIndex) * daotuFactor;
}

export function faliMax(realmIndex: number, daotuFactor = 1): number {
  return 100 * realmBase(realmIndex) * daotuFactor;
}

/**
 * 各大境的修为节奏倍率：数值越大，该大境所需时间越长。
 * 目标总时长约十万修仙年，与设定文档"经历几万十几万载岁月"一致；
 * 具体数值由 tools/pace.ts 的自动模拟校验。
 */
const PACE = [1, 3.3, 10, 33, 110, 370, 1200, 4000, 13000, 33000];

/** 突破到下一小境所需修为；约等于一整年的修炼量，再乘以所在大境的节奏倍率 */
export function xiuweiNeed(realmIndex: number): number {
  const pace = PACE[Math.floor(realmIndex / 4)] ?? PACE[PACE.length - 1] ?? 1;
  return 360 * realmBase(realmIndex) * pace;
}

/** 修炼倍率为 1 时每日获得的修为 */
export function cultivationPerDay(realmIndex: number): number {
  return 2 * realmBase(realmIndex);
}

/**
 * 早期境界的仙力伤害衰减。
 * 练气期仙力上限只有 100，事件里一次 30% 上限的伤害就接近三分之一条命；
 * 叠加短行动带来的高频事件，会出现"反复身死、无法成长"。
 * 金丹之后不再衰减，保持高境界的威胁感。
 */
export function earlyRealmDamageScale(realmIndex: number): number {
  if (realmIndex < 4) return 0.5;
  if (realmIndex < 8) return 0.75;
  return 1;
}
