import type { Effect } from './effects';
import type { ConflictState } from './event';
import { QUALITY_IDS, type ConflictAction } from './item';
import type { GameState } from './state';
import type { World } from './world';

/** 自动追加的联动选项下标起点；事件自带选项下标为 0..n-1，不会与联动选项冲突 */
export const CONFLICT_KIT_BASE = 100;

export type ConflictKitSource = 'technique' | 'talisman' | 'formation' | 'puppet';

/** 多回合冲突中由构筑自动提供的策略选项（C-018） */
export interface ConflictKitOption {
  index: number;
  /** 冷却键：tech:<id> / item:<defId> */
  key: string;
  source: ConflictKitSource;
  /** 界面来源标签：功法 / 符箓 / 阵法 / 傀儡 */
  sourceLabel: string;
  refId: string;
  /** 符箓要消耗的实例 uid（优先下品） */
  uid?: string | undefined;
  label: string;
  description: string;
  /** 使用后的冷却回合数；符箓为 0（消耗品不另设冷却） */
  cooldown: number;
  check?: NonNullable<ConflictAction['check']> | undefined;
  enemyDamage?: NonNullable<ConflictAction['enemyDamage']> | undefined;
  effects?: Effect[] | undefined;
  success?: Effect[] | undefined;
  failure?: Effect[] | undefined;
  skipEnemy?: boolean | undefined;
  /** 符箓剩余张数（展示用） */
  count?: number | undefined;
}

function ready(conflict: ConflictState, key: string): boolean {
  const readyRound = conflict.cooldowns?.[key] ?? 0;
  return conflict.round >= readyRound;
}

/**
 * 收集当前冲突中可用的联动策略：已学主动功法、行囊中的冲突符箓、
 * 当前地点生效的冲突阵法、派驻在当前地点的冲突傀儡。
 * 顺序固定（功法 → 符箓 → 阵法 → 傀儡），不消耗随机数。
 */
export function buildConflictKitOptions(
  state: GameState,
  world: World,
  conflict: ConflictState,
): ConflictKitOption[] {
  const options: ConflictKitOption[] = [];
  const nextIndex = (): number => CONFLICT_KIT_BASE + options.length;

  for (const techniqueId of state.techniques) {
    const technique = world.techniques.find((candidate) => candidate.id === techniqueId);
    const active = technique?.active;
    if (!technique || !active) continue;
    const key = `tech:${technique.id}`;
    if (!ready(conflict, key)) continue;
    options.push({
      index: nextIndex(),
      key,
      source: 'technique',
      sourceLabel: '功法',
      refId: technique.id,
      label: active.label,
      description: active.description,
      cooldown: active.cooldown ?? 1,
      check: active.check,
      enemyDamage: active.enemyDamage,
      effects: active.effects,
      success: active.success,
      failure: active.failure,
      skipEnemy: active.skipEnemy,
    });
  }

  /** 符箓按品质从低到高挑选消耗实例；同种符只列一个选项并显示剩余张数 */
  const talismans = new Map<string, { uid: string; count: number }>();
  const sortedInventory = [...state.inventory].sort(
    (a, b) => QUALITY_IDS.indexOf(a.quality) - QUALITY_IDS.indexOf(b.quality),
  );
  for (const item of sortedInventory) {
    const def = world.items[item.defId];
    if (!def || def.kind !== 'talisman' || !def.conflictAction) continue;
    const existing = talismans.get(item.defId);
    if (existing) existing.count += 1;
    else talismans.set(item.defId, { uid: item.uid, count: 1 });
  }
  for (const [defId, entry] of talismans) {
    const action = world.items[defId]?.conflictAction;
    if (!action) continue;
    options.push({
      index: nextIndex(),
      key: `item:${defId}`,
      source: 'talisman',
      sourceLabel: '符箓',
      refId: defId,
      uid: entry.uid,
      label: action.label,
      description: action.description,
      cooldown: 0,
      check: action.check,
      enemyDamage: action.enemyDamage,
      effects: action.effects,
      success: action.success,
      failure: action.failure,
      skipEnemy: action.skipEnemy,
      count: entry.count,
    });
  }

  const formationRecord = state.formations[state.location];
  if (formationRecord && formationRecord.expiresDay > state.day) {
    const def = world.items[formationRecord.defId];
    const action = def?.kind === 'formation' ? def.conflictAction : undefined;
    if (def && action) {
      const key = `item:${def.id}`;
      if (ready(conflict, key)) {
        options.push({
          index: nextIndex(),
          key,
          source: 'formation',
          sourceLabel: '阵法',
          refId: def.id,
          label: action.label,
          description: action.description,
          cooldown: action.cooldown ?? 1,
          check: action.check,
          enemyDamage: action.enemyDamage,
          effects: action.effects,
          success: action.success,
          failure: action.failure,
          skipEnemy: action.skipEnemy,
        });
      }
    }
  }

  const puppetRecord = state.puppets[state.location];
  if (puppetRecord) {
    const def = world.items[puppetRecord.item.defId];
    const action = def?.kind === 'puppet' ? def.conflictAction : undefined;
    if (def && action) {
      const key = `item:${def.id}`;
      if (ready(conflict, key)) {
        options.push({
          index: nextIndex(),
          key,
          source: 'puppet',
          sourceLabel: '傀儡',
          refId: def.id,
          label: action.label,
          description: action.description,
          cooldown: action.cooldown ?? 1,
          check: action.check,
          enemyDamage: action.enemyDamage,
          effects: action.effects,
          success: action.success,
          failure: action.failure,
          skipEnemy: action.skipEnemy,
        });
      }
    }
  }

  return options;
}

export function findConflictKitOption(
  state: GameState,
  world: World,
  conflict: ConflictState,
  index: number,
): ConflictKitOption | undefined {
  return buildConflictKitOptions(state, world, conflict).find((option) => option.index === index);
}
