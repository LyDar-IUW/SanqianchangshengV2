import { describe, expect, it } from 'vitest';
import { checkDensityRules, checkNamingRules, checkTextRules } from '../src/core/text-rules';

describe('文本巡检', () => {
  it('占位符不算拉丁字母', () => {
    expect(checkTextRules([{ where: '事件 ev_x', text: '{npc}在{place}停了一下。' }])).toEqual([]);
  });

  it('感叹号与省略号是硬错误', () => {
    const problems = checkTextRules([
      { where: '事件 ev_x', text: '你来了！' },
      { where: '事件 ev_y', text: '他走了……' },
    ]);
    expect(problems.map((problem) => problem.level)).toEqual(['error', 'error']);
  });

  it('拉丁字母是硬错误', () => {
    const problems = checkTextRules([{ where: '物品 item_x', text: '青铜 Sword' }]);
    expect(problems[0]?.level).toBe('error');
    expect(problems[0]?.message).toContain('拉丁字母');
  });

  it('禁词只报警告', () => {
    const problems = checkTextRules([{ where: '事件 ev_x', text: '他掏出手机看了一眼。' }]);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.level).toBe('warning');
    expect(problems[0]?.message).toContain('手机');
  });

  it('旧称按 lexicon 的 pendingRenames 报错', () => {
    const problems = checkNamingRules('lingshan', ['陈执事', '苏执役'], [
      { where: '人物 npc_su', text: '苏师姐' },
    ]);
    expect(problems.some((problem) => problem.message.includes('苏执役'))).toBe(true);
    expect(problems.every((problem) => problem.level === 'error')).toBe(true);
  });

  it('缺少关键人物报错', () => {
    const problems = checkNamingRules('lingshan', ['陈执事'], []);
    expect(problems.some((problem) => problem.message.includes('苏执役'))).toBe(true);
  });

  it('样板池密度不足报错', () => {
    const problems = checkDensityRules([{ pools: ['p1'], once: true }], ['p1'], 22);
    expect(problems.some((problem) => problem.message.includes('p1'))).toBe(true);
  });

  it('旧图不套样板密度与 once 数量', () => {
    expect(checkDensityRules([], ['p1'], 9)).toEqual([]);
  });

  it('密度与 once 达标时不报', () => {
    const events = [
      { pools: ['p1'], once: true },
      { pools: ['p1'], once: true },
      { pools: ['p1'], once: true },
      { pools: ['p1'], once: true },
      { pools: ['p1'], once: true },
      { pools: ['p1'], once: true },
    ];
    expect(checkDensityRules(events, ['p1'], 22)).toEqual([]);
  });
});
