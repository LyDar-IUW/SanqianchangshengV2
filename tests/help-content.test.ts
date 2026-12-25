import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import {
  activeTip,
  helpEntriesIn,
  helpEntryById,
  markTipSeen,
  resetTipsSeen,
  searchHelpEntries,
  sortedHelpCategories,
} from '../src/core/help';
import { createInitialState, type GameState } from '../src/core/state';

const world = loadWorld('sect');

function base(overrides: Partial<GameState> = {}): GameState {
  return {
    ...createInitialState({
      seed: 20261225,
      pathId: 'sect',
      daotuId: 'lianqi',
      startNode: 'node_gate',
      initial: world.initial,
      now: 0,
    }),
    ...overrides,
  };
}

describe('C-021 帮助 / 首次提示真实内容（Qoder 落盘验收）', () => {
  it('内容装配：6 分类按 order 排序、20 条百科（3/4/4/3/3/3）、12 条提示；条目关联有效且不自指', () => {
    expect(world.help.categories.map((category) => category.id)).toEqual([
      'basics',
      'daotu',
      'build',
      'reincarnation',
      'local',
      'arts',
    ]);
    expect(sortedHelpCategories(world.help).map((category) => category.id)).toEqual([
      'basics',
      'daotu',
      'build',
      'reincarnation',
      'local',
      'arts',
    ]);
    expect(world.help.entries).toHaveLength(20);
    expect(world.help.tips).toHaveLength(12);
    expect(helpEntriesIn(world.help, 'basics')).toHaveLength(3);
    expect(helpEntriesIn(world.help, 'daotu')).toHaveLength(4);
    expect(helpEntriesIn(world.help, 'build')).toHaveLength(4);
    expect(helpEntriesIn(world.help, 'reincarnation')).toHaveLength(3);
    expect(helpEntriesIn(world.help, 'local')).toHaveLength(3);
    expect(helpEntriesIn(world.help, 'arts')).toHaveLength(3);

    const entryIds = new Set(world.help.entries.map((entry) => entry.id));
    for (const entry of world.help.entries) {
      expect(entry.summary.length, entry.id).toBeLessThanOrEqual(40);
      expect(entry.body.length, entry.id).toBeGreaterThanOrEqual(1);
      expect(entry.body.length, entry.id).toBeLessThanOrEqual(5);
      for (const related of entry.related ?? []) {
        expect(related, entry.id).not.toBe(entry.id);
        expect(entryIds.has(related), `${entry.id} -> ${related}`).toBe(true);
      }
    }
    const tipIds = new Set(world.help.tips.map((tip) => tip.id));
    expect(tipIds.size).toBe(12);
    for (const tip of world.help.tips) {
      if (tip.related) expect(entryIds.has(tip.related), `${tip.id} -> ${tip.related}`).toBe(true);
      if (tip.cond) {
        expect(tip.cond, tip.id).not.toMatch(/quest\.|node\.|flag\.|renown\./);
      }
    }
  });

  it('检索与关联：中文关键词命中标题 / 正文，关联条目可跳转', () => {
    expect(searchHelpEntries(world.help, '词条').map((entry) => entry.id)).toContain('help_build_affix');
    expect(searchHelpEntries(world.help, '丹毒').map((entry) => entry.id)).toContain('help_arts_alchemy');
    expect(searchHelpEntries(world.help, '声望').map((entry) => entry.id)).toContain('help_local_renown');
    expect(searchHelpEntries(world.help, '不存在的关键词')).toEqual([]);
    expect(helpEntryById(world.help, 'help_daotu_qihun')?.related).toContain('help_build_affix');
    expect(helpEntryById(world.help, 'help_reincarnation_keep')).not.toBeNull();
  });

  it('提示顺序与条件：开局首条为 tip_welcome；按数组顺序选出满足条件的未读提示；重置恢复', () => {
    const fresh = base();
    expect(activeTip(fresh, world)?.id).toBe('tip_welcome');
    const afterWelcome = markTipSeen(fresh, 'tip_welcome');
    expect(activeTip(afterWelcome, world)).toBeNull();
    expect(activeTip({ ...afterWelcome, day: 10 }, world)?.id).toBe('tip_local_loop');
    expect(activeTip({ ...afterWelcome, realm: 1 }, world)?.id).toBe('tip_first_realm');
    /** 同满足时按数组顺序：tip_first_realm 在 tip_local_loop 之前 */
    expect(activeTip({ ...afterWelcome, day: 10, realm: 1 }, world)?.id).toBe('tip_first_realm');

    const afterRealm = markTipSeen({ ...afterWelcome, day: 10, realm: 1 }, 'tip_first_realm');
    expect(activeTip(afterRealm, world)?.id).toBe('tip_local_loop');
    const afterLocal = markTipSeen(afterRealm, 'tip_local_loop');
    expect(activeTip(afterLocal, world)).toBeNull();
    expect(activeTip({ ...afterLocal, day: 30 }, world)?.id).toBe('tip_day30');

    /** 器魂 / 仙法专属提示只在对应道途出现（前置提示已读后轮到它们） */
    const qihun = base({
      daotuId: 'qihun',
      day: 10,
      realm: 1,
      tipsSeen: ['tip_welcome', 'tip_first_realm', 'tip_local_loop'],
    });
    expect(activeTip(qihun, world)?.id).toBe('tip_qihun_bond');
    const xianfa = base({
      daotuId: 'xianfa',
      day: 10,
      realm: 1,
      tipsSeen: ['tip_welcome', 'tip_first_realm', 'tip_local_loop'],
    });
    expect(activeTip(xianfa, world)?.id).toBe('tip_xianfa_cross');

    const cleared = resetTipsSeen(markTipSeen(fresh, 'tip_welcome'));
    expect(cleared.tipsSeen).toEqual([]);
    expect(activeTip(cleared, world)?.id).toBe('tip_welcome');
  });
});
