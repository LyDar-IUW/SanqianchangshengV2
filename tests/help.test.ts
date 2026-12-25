import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import {
  HELP_CATEGORY_IDS,
  HelpFileSchema,
  activeTip,
  helpCategoryName,
  helpEntriesIn,
  helpEntryById,
  markTipSeen,
  resetTipsSeen,
  searchHelpEntries,
  sortedHelpCategories,
  tipVisible,
  type HelpFile,
} from '../src/core/help';
import { reincarnate } from '../src/core/reincarnate';
import { createInitialState, type GameState } from '../src/core/state';
import type { World } from '../src/core/world';

const FIXTURE_HELP: HelpFile = {
  categories: [
    { id: 'arts', name: '百艺', order: 6 },
    { id: 'basics', name: '入门', order: 1 },
    { id: 'daotu', name: '道途', order: 2 },
    { id: 'build', name: '构筑', order: 3 },
    { id: 'reincarnation', name: '轮回', order: 4 },
    { id: 'local', name: '地方', order: 5 },
  ],
  entries: [
    {
      id: 'help_basics_day',
      category: 'basics',
      title: '修仙日与挂机',
      summary: '行动会推进修仙日，挂机也会累积岁月。',
      body: ['每一日都会推进岁月与修为。', '前往地点执行行动可更快积累。'],
      related: ['help_build_artifact'],
    },
    {
      id: 'help_build_artifact',
      category: 'build',
      title: '法宝与词条',
      summary: '法宝占法宝槽，词条能改写修炼节奏。',
      body: ['法宝与仙器双槽装备。', '炼器与重铸可以改变词条。'],
    },
    {
      id: 'help_arts_alchemy',
      category: 'arts',
      title: '炼丹火候',
      summary: '文火稳、武火猛，火候影响成丹。',
      body: ['火候越高越易出高品，也更容易炸炉。'],
    },
  ],
  tips: [
    { id: 'tip_day10', title: '岁月流转', text: '修仙日推进十日。', cond: 'g.day >= 10', related: 'help_basics_day' },
    { id: 'tip_realm1', title: '初入修行', text: '境界达到一层。', cond: 'g.realm >= 1' },
    { id: 'tip_always', title: '随时可查', text: '可随时在百科查看说明。' },
  ],
};

const world = loadWorld('sect');
const helpWorld: World = { ...world, help: FIXTURE_HELP };

function base(overrides: Partial<GameState> = {}): GameState {
  return {
    ...createInitialState({
      seed: 20261225,
      pathId: 'sect',
      daotuId: 'lianqi',
      startNode: 'node_gate',
      now: 0,
    }),
    ...overrides,
  };
}

describe('C-021 帮助 / 百科与首次提示（引擎）', () => {
  it('schema 默认空表；非法分类 / 正文段数被拒绝', () => {
    expect(HelpFileSchema.parse({})).toEqual({ categories: [], entries: [], tips: [] });
    expect(() =>
      HelpFileSchema.parse({
        entries: [
          { id: 'help_bad', category: 'unknown', title: '标题', summary: '摘要', body: ['正文'] },
        ],
      }),
    ).toThrow();
    expect(() =>
      HelpFileSchema.parse({
        entries: [
          {
            id: 'help_long',
            category: 'basics',
            title: '标题',
            summary: '摘要',
            body: ['一', '二', '三', '四', '五', '六'],
          },
        ],
      }),
    ).toThrow();
    expect(HELP_CATEGORY_IDS).toEqual(['basics', 'daotu', 'build', 'reincarnation', 'local', 'arts']);
  });

  it('分类按 order 排序；分类名缺省回落固定标签', () => {
    expect(sortedHelpCategories(FIXTURE_HELP).map((category) => category.id)).toEqual([
      'basics',
      'daotu',
      'build',
      'reincarnation',
      'local',
      'arts',
    ]);
    expect(helpCategoryName(FIXTURE_HELP, 'basics')).toBe('入门');
    expect(helpCategoryName({ categories: [], entries: [], tips: [] }, 'local')).toBe('地方');
  });

  it('条目查询 / 分类过滤 / 搜索（标题、摘要、正文）与关联条目', () => {
    expect(helpEntriesIn(FIXTURE_HELP, 'all')).toHaveLength(3);
    expect(helpEntriesIn(FIXTURE_HELP, 'build').map((entry) => entry.id)).toEqual(['help_build_artifact']);
    expect(searchHelpEntries(FIXTURE_HELP, '词条').map((entry) => entry.id)).toEqual(['help_build_artifact']);
    expect(searchHelpEntries(FIXTURE_HELP, '炸炉').map((entry) => entry.id)).toEqual(['help_arts_alchemy']);
    expect(searchHelpEntries(FIXTURE_HELP, '挂机').map((entry) => entry.id)).toEqual(['help_basics_day']);
    expect(searchHelpEntries(FIXTURE_HELP, '  ')).toHaveLength(3);
    expect(searchHelpEntries(FIXTURE_HELP, '词条', 'arts')).toEqual([]);
    expect(searchHelpEntries(FIXTURE_HELP, '不存在')).toEqual([]);
    expect(helpEntryById(FIXTURE_HELP, 'help_build_artifact')?.title).toBe('法宝与词条');
    expect(helpEntryById(FIXTURE_HELP, 'nope')).toBeNull();
    expect(helpEntryById(FIXTURE_HELP, null)).toBeNull();
  });

  it('首次提示：条件满足且未读的首条按顺序选出，已读跳过，可重置', () => {
    let state = base();
    expect(tipVisible(FIXTURE_HELP.tips[0]!, state)).toBe(false);
    expect(tipVisible(FIXTURE_HELP.tips[2]!, state)).toBe(true);
    expect(activeTip(state, helpWorld)?.id).toBe('tip_always');

    state = base({ day: 12 });
    expect(activeTip(state, helpWorld)?.id).toBe('tip_day10');

    state = markTipSeen(state, 'tip_day10');
    expect(state.tipsSeen).toEqual(['tip_day10']);
    expect(activeTip(state, helpWorld)?.id).toBe('tip_always');

    /** 幂等：重复标记不会重复追加 */
    expect(markTipSeen(state, 'tip_day10')).toBe(state);

    state = base({ day: 12, realm: 1 });
    expect(activeTip(state, helpWorld)?.id).toBe('tip_day10');
    const next = markTipSeen(state, 'tip_day10');
    expect(activeTip(next, helpWorld)?.id).toBe('tip_realm1');

    const cleared = resetTipsSeen(next);
    expect(cleared.tipsSeen).toEqual([]);
    expect(activeTip(cleared, helpWorld)?.id).toBe('tip_day10');
    expect(resetTipsSeen(cleared)).toBe(cleared);
  });

  it('没有帮助数据时 activeTip 为 null', () => {
    expect(activeTip(base(), { ...world, help: { categories: [], entries: [], tips: [] } })).toBeNull();
  });

  it('轮回转世保留已读提示（tipsSeen 跨世），tipSeen 不因新世重置打扰', () => {
    const state = base({ tipsSeen: ['tip_day10'], realm: 8, day: 1200, origin: 2 });
    const result = reincarnate(state, helpWorld, '坐化', 1);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.tipsSeen).toEqual(['tip_day10']);
    expect(activeTip(result.state, helpWorld)?.id).toBe('tip_always');
  });
});
