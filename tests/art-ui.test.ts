import { describe, expect, it } from 'vitest';
import {
  EVENT_ART,
  ITEM_ICON_IDS,
  NPC_PORTRAITS,
  PROTAGONIST_PORTRAIT,
  SCENE_PATHS,
  UI_ART,
  eventArtFor,
  itemIconSrc,
  portraitSrcForNpc,
  sceneSrcFor,
} from '../src/ui/art';

describe('展示层美术映射（Task 6）', () => {
  it('16 枚白名单物品图标按 defId 生成路径，非白名单返回 null', () => {
    expect(ITEM_ICON_IDS).toHaveLength(16);
    expect(new Set(ITEM_ICON_IDS).size).toBe(16);
    for (const id of ITEM_ICON_IDS) expect(itemIconSrc(id)).toBe(`./art/items/${id}.png`);
    expect(itemIconSrc('item_heavy_sword')).toBeNull();
    expect(itemIconSrc('')).toBeNull();
    expect(itemIconSrc(null)).toBeNull();
    expect(itemIconSrc(undefined)).toBeNull();
  });

  it('主角与两位 NPC 立绘映射有效，未映射 NPC 回退 null', () => {
    expect(PROTAGONIST_PORTRAIT).toBe('./art/portraits/protagonist-lianqi.png');
    expect(Object.keys(NPC_PORTRAITS).sort()).toEqual(['npc_chen', 'npc_cm_diver', 'npc_cm_elder', 'npc_cm_fisher', 'npc_cm_harbormaster', 'npc_cm_keeper', 'npc_cm_merchant', 'npc_rj_apothecary']);
    expect(portraitSrcForNpc('npc_chen')).toBe('./art/portraits/npc_lingshan_chen.png');
    expect(portraitSrcForNpc('npc_rj_apothecary')).toBe('./art/portraits/npc_yinshi_apothecary.png');
    expect(portraitSrcForNpc('npc_shen')).toBeNull();
    expect(portraitSrcForNpc(null)).toBeNull();
  });

  it('主场景仅灵山宗门挂载，其余仙途回退为空', () => {
    expect(Object.keys(SCENE_PATHS)).toEqual(['sect']);
    expect(sceneSrcFor('sect')).toBe('./art/scenes/home-lingshan.webp');
    expect(sceneSrcFor('yinshi')).toBeNull();
    expect(sceneSrcFor(null)).toBeNull();
  });

  it('事件插画映射：带敌方的冲突用妖兽拦路，灵山开局事件用山门晨雾，其余无图', () => {
    expect(EVENT_ART.conflictBeast).toBe('./art/events/conflict-beast.webp');
    expect(EVENT_ART.gate).toBe('./art/events/ch1-gate.webp');
    expect(eventArtFor({ kind: 'conflict', id: 'cf_ls_field_pest', hasEnemy: true })).toBe(EVENT_ART.conflictBeast);
    expect(eventArtFor({ kind: 'conflict', id: 'cf_beast_ambush' })).toBeNull();
    expect(eventArtFor({ kind: 'conflict', id: 'cf_beast_ambush', hasEnemy: false })).toBeNull();
    expect(eventArtFor({ kind: 'event', id: 'ev_sect_errand' })).toBe(EVENT_ART.gate);
    expect(eventArtFor({ kind: 'event', id: 'hk_ls_ch1' })).toBe(EVENT_ART.gate);
    expect(eventArtFor({ kind: 'event', id: 'ev_market_stall' })).toBeNull();
  });

  it('4 件 UI 装饰矢量映射齐全', () => {
    expect(Object.values(UI_ART)).toEqual([
      './art/ui/carrier-scroll.svg',
      './art/ui/carrier-bamboo.svg',
      './art/ui/carrier-note.svg',
      './art/ui/frame-cloud.svg',
    ]);
  });
});
