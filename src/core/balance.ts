/** 小境总数：10 大境 × 4 小境 */
export const REALM_COUNT = 40;

export const QILI_MAX = 50;
export const INITIAL_QILI = 8;
export const INITIAL_XIANLI = 10;
export const INITIAL_FALI = 10;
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
