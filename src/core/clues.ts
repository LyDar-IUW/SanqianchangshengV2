import { z } from 'zod';
import { stateContext } from './event';
import { evaluate } from './expr';
import { Rng } from './rng';
import { advance } from './sim';
import type { ExploreState } from './map';
import type { GameState } from './state';
import type { World } from './world';

/** 传闻线索定义（C-022，存档 v24）：内容写在可选文件 src/content/clues.json */
export const ClueDefSchema = z.object({
  id: z.string().regex(/^clue_/, '线索 id 须以 clue_ 开头'),
  pathId: z.string().min(1),
  title: z.string().min(1).max(12),
  text: z.string().min(1).max(60),
  /** 可选：线索浮现条件表达式，缺省恒真 */
  cond: z.string().optional(),
  /** 本图存在的节点 id */
  targetNode: z.string().min(1),
  /** 堪舆耗时（修仙日）：整数 1–10 */
  costDays: z.number().int().min(1).max(10),
  /** 堪舆耗气力：整数 0–10 */
  costQili: z.number().int().min(0).max(10),
  /** 探索度只升不降：known=已闻名 / deep=深度探明 */
  grantExplore: z.enum(['known', 'deep']),
  /** 可选：堪舆完成后写 state.flags[setFlag] = 1 */
  setFlag: z.string().min(1).optional(),
});

export type ClueDef = z.infer<typeof ClueDefSchema>;

export interface AvailableClue {
  clue: ClueDef;
  canSurvey: boolean;
  reason?: string;
}

export interface SurveyResult {
  ok: boolean;
  state: GameState;
  reason?: string;
  daysSpent?: number;
}

const EXPLORE_RANK: Record<ExploreState, number> = { unknown: 0, known: 1, explored: 2, deep: 3 };

function exploreRank(state: GameState, nodeId: string): number {
  const explore = state.nodes[nodeId]?.explore;
  return explore ? EXPLORE_RANK[explore] : 0;
}

/** 无收益防刷判定：目标已达 grantExplore 等级且 setFlag（若有）已写入 */
function hasNoBenefit(state: GameState, clue: ClueDef): boolean {
  const reached = exploreRank(state, clue.targetNode) >= EXPLORE_RANK[clue.grantExplore];
  const flagSet = clue.setFlag === undefined || state.flags[clue.setFlag] !== undefined;
  return reached && flagSet;
}

/**
 * 当前可见传闻列表（C-022）：pathId 匹配、未完成、cond 成立的线索；
 * 气力不足或已达成收益但可补 flag 等情况也列出，用 canSurvey / reason 标记可否执行。
 */
export function availableClues(state: GameState, world: World): AvailableClue[] {
  const periodDays = world.tide?.periodDays;
  const list: AvailableClue[] = [];
  for (const clue of world.clues ?? []) {
    if (clue.pathId !== world.pathId) continue;
    if (state.clues.includes(clue.id)) continue;
    if (clue.cond && !evaluate(clue.cond, stateContext(state, periodDays))) continue;

    if (state.pendingEvent) {
      list.push({ clue, canSurvey: false, reason: '请先处理当前事件' });
    } else if (hasNoBenefit(state, clue)) {
      list.push({ clue, canSurvey: false, reason: '目标探索收益已达成' });
    } else if (state.attrs.qili < clue.costQili) {
      list.push({ clue, canSurvey: false, reason: '气力不足' });
    } else {
      list.push({ clue, canSurvey: true });
    }
  }
  return list;
}

/**
 * 循线堪舆（C-022）：校验未做过、cond、无收益防刷、气力与无待决事件；
 * 先扣气力，再用确定性方式（不触发任何随机事件/红尘劫/任务点名事件）推进 costDays 修仙日，
 * 随后提升探索度（只升不降）、记录 clues 并写入 setFlag。跨世由 reincarnate 清空 clues。
 */
export function surveyClue(state: GameState, world: World, clueId: string): SurveyResult {
  const clue = (world.clues ?? []).find((candidate) => candidate.id === clueId);
  if (!clue || clue.pathId !== world.pathId) return { ok: false, state, reason: 'unknown-clue' };
  if (state.clues.includes(clueId)) return { ok: false, state, reason: 'already-surveyed' };
  if (state.pendingEvent) return { ok: false, state, reason: 'pending-event' };
  if (clue.cond && !evaluate(clue.cond, stateContext(state, world.tide?.periodDays))) {
    return { ok: false, state, reason: 'cond-not-met' };
  }
  if (state.attrs.qili < clue.costQili) return { ok: false, state, reason: 'not-enough-qili' };
  if (hasNoBenefit(state, clue)) return { ok: false, state, reason: 'no-benefit' };

  const paid: GameState = {
    ...state,
    attrs: { ...state.attrs, qili: Math.max(0, state.attrs.qili - clue.costQili) },
  };
  const rng = new Rng(state.rng);
  /** eventChance=0 且 minGap 无穷大：advance 不会触发任何事件判定，逐日恢复/丹毒衰减照常 */
  const advanced = advance(paid, world, clue.costDays, [], 0, rng, {
    eventChance: 0,
    minGap: Number.POSITIVE_INFINITY,
  });
  let next = advanced.state;

  const currentNode = next.nodes[clue.targetNode];
  const targetExplore: ExploreState =
    currentNode && EXPLORE_RANK[currentNode.explore] > EXPLORE_RANK[clue.grantExplore]
      ? currentNode.explore
      : clue.grantExplore;
  next = {
    ...next,
    nodes: {
      ...next.nodes,
      [clue.targetNode]: {
        explore: targetExplore,
        visits: currentNode?.visits ?? 0,
      },
    },
    clues: [...next.clues, clue.id],
    ...(clue.setFlag ? { flags: { ...next.flags, [clue.setFlag]: 1 } } : {}),
    rng: rng.snapshot(),
  };

  return { ok: true, state: next, daysSpent: next.day - state.day };
}
