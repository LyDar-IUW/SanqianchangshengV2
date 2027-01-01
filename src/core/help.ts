import { z } from 'zod';
import { stateContext } from './event';
import { evaluate } from './expr';
import type { GameState } from './state';
import type { World } from './world';

/** 帮助 / 百科分类固定 6 类（C-021）：名称与排序由内容侧提供 */
export const HELP_CATEGORY_IDS = ['basics', 'daotu', 'build', 'reincarnation', 'local', 'arts'] as const;
export type HelpCategoryId = (typeof HELP_CATEGORY_IDS)[number];

export const HELP_DEFAULT_CATEGORY_LABEL: Record<HelpCategoryId, string> = {
  basics: '入门',
  daotu: '道途',
  build: '构筑',
  reincarnation: '轮回',
  local: '地方',
  arts: '百艺',
};

export const HelpCategorySchema = z.object({
  id: z.enum(HELP_CATEGORY_IDS),
  name: z.string().min(1),
  order: z.number().int().min(0),
});
export type HelpCategory = z.infer<typeof HelpCategorySchema>;

export const HelpEntrySchema = z.object({
  id: z.string().min(1),
  category: z.enum(HELP_CATEGORY_IDS),
  title: z.string().min(1),
  summary: z.string().min(1),
  body: z.array(z.string().min(1)).min(1).max(5),
  related: z.array(z.string().min(1)).optional(),
});
export type HelpEntry = z.infer<typeof HelpEntrySchema>;

export const HelpTipSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  text: z.string().min(1),
  cond: z.string().min(1).optional(),
  related: z.string().min(1).optional(),
});
export type HelpTip = z.infer<typeof HelpTipSchema>;

export const HelpFileSchema = z.object({
  categories: z.array(HelpCategorySchema).default([]),
  entries: z.array(HelpEntrySchema).default([]),
  tips: z.array(HelpTipSchema).default([]),
});
export type HelpFile = z.infer<typeof HelpFileSchema>;

/** 按内容侧 order 排序后的分类 */
export function sortedHelpCategories(help: HelpFile): HelpCategory[] {
  return [...(help.categories ?? [])].sort((a, b) => a.order - b.order);
}

/** 分类展示名（缺省回落固定标签） */
export function helpCategoryName(help: HelpFile, id: HelpCategoryId): string {
  return help.categories.find((category) => category.id === id)?.name ?? HELP_DEFAULT_CATEGORY_LABEL[id];
}

export function helpEntryById(help: HelpFile, id: string | null): HelpEntry | null {
  if (!id) return null;
  return help.entries.find((entry) => entry.id === id) ?? null;
}

export function helpEntriesIn(help: HelpFile, category: HelpCategoryId | 'all'): HelpEntry[] {
  if (category === 'all') return [...help.entries];
  return help.entries.filter((entry) => entry.category === category);
}

/** 百科搜索：标题 / 摘要 / 正文子串匹配（不区分大小写） */
export function searchHelpEntries(
  help: HelpFile,
  query: string,
  category: HelpCategoryId | 'all' = 'all',
): HelpEntry[] {
  const needle = query.trim().toLowerCase();
  const pool = helpEntriesIn(help, category);
  if (!needle) return pool;
  return pool.filter((entry) =>
    [entry.title, entry.summary, ...entry.body].some((text) => text.toLowerCase().includes(needle)),
  );
}

/** 单条提示条件是否满足（缺省 cond 视为恒真） */
export function tipVisible(tip: HelpTip, state: GameState, tidePeriodDays?: number): boolean {
  return !tip.cond || evaluate(tip.cond, stateContext(state, tidePeriodDays));
}

/** 当前应展示的首条未读提示；没有则 null */
export function activeTip(state: GameState, world: World): HelpTip | null {
  const tips = world.help?.tips ?? [];
  if (tips.length === 0) return null;
  const seen = new Set(state.tipsSeen);
  for (const tip of tips) {
    if (seen.has(tip.id)) continue;
    if (tipVisible(tip, state, world.tide?.periodDays)) return tip;
  }
  return null;
}

/** 标记提示已读（幂等） */
export function markTipSeen(state: GameState, tipId: string): GameState {
  if (state.tipsSeen.includes(tipId)) return state;
  return { ...state, tipsSeen: [...state.tipsSeen, tipId] };
}

/** 重置已读提示（帮助面板「提示」页使用） */
export function resetTipsSeen(state: GameState): GameState {
  if (state.tipsSeen.length === 0) return state;
  return { ...state, tipsSeen: [] };
}
