/**
 * 本命法器（C-017）的纯数值规则；不依赖任何模块，供 item / art / reforge / bonded 共用。
 * 只放常量与纯函数，避免 item ↔ bonded 循环依赖。
 */
export const BOND_NURTURE = { forge: 2, reforge: 1 } as const;
export const BOND_TRANSFER_COST = { lingshi: 20, qili: 2, days: 1 } as const;
export const BOND_TRANSFER_KEEP = 0.5;
export const BOND_STEP_SIZE = 5;
export const BOND_MAX_STEPS = 12;
export const BOND_STEP_BONUS = { cultivation: 0.005, breakthrough: 0.002 } as const;

/** 蕴养上限：炼气 10，每大境 +10（(floor(realm / 4) + 1) × 10） */
export function nurtureCap(realm: number): number {
  return (Math.floor(Math.max(0, realm) / 4) + 1) * 10;
}

/** 每 5 点蕴养折算 1 档收益，最多 12 档 */
export function bondedSteps(nurture: number): number {
  return Math.min(BOND_MAX_STEPS, Math.floor(Math.max(0, nurture) / BOND_STEP_SIZE));
}

export interface BondedBonus {
  steps: number;
  cultivation: number;
  breakthrough: number;
}

export function bondedBonus(nurture: number): BondedBonus {
  const steps = bondedSteps(nurture);
  return {
    steps,
    cultivation: steps * BOND_STEP_BONUS.cultivation,
    breakthrough: steps * BOND_STEP_BONUS.breakthrough,
  };
}
