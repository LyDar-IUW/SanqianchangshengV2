import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { HookDefSchema, presentHook } from '../src/core/hook';

describe('章末钩子', () => {
  it('钩子折成没有选项的事件卡', () => {
    const hook = HookDefSchema.parse({
      id: 'hk_ls_ch1',
      title: '执事的手',
      text: '执事转身之后，又多看了一眼你的手。',
    });

    const { def, view } = presentHook(hook);
    expect(view.title).toBe('执事的手');
    expect(view.text).toBe('执事转身之后，又多看了一眼你的手。');
    expect(view.choices).toEqual([]);
    expect(def.choices).toEqual([]);
    expect(def.pools).toEqual([]);
  });

  it('没有写 hooks 的地图返回空数组', () => {
    expect(Array.isArray(loadWorld().hooks)).toBe(true);
  });
});
