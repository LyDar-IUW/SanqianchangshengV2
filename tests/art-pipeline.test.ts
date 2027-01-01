import { describe, expect, it } from 'vitest';
import { isNodeArtPng } from '../tools/art-scope';
import {
  SCENE_BACKDROP_MAX_PIXELS,
  backdropCanvasSize,
  sceneBackdropEnabled,
} from '../src/ui/map-render/scene-backdrop';

describe('tools/art.ts 处理范围收紧', () => {
  it('只放行 public/art/nodes/ 下的 PNG', () => {
    expect(isNodeArtPng('nodes/node_gate.png')).toBe(true);
    expect(isNodeArtPng('nodes/sub/custom.PNG')).toBe(true);
    expect(isNodeArtPng('nodes\\node_road.png')).toBe(true);
  });

  it('拒绝立绘、图标、事件插画、主场景与 UI 目录中的 PNG', () => {
    for (const rel of [
      'portraits/protagonist-lianqi.png',
      'portraits/npc_lingshan_chen.png',
      'items/item_qi_pill.png',
      'items/item_iron_ore.png',
      'events/example.png',
      'scenes/home-lingshan.png',
      'ui/carrier-scroll.png',
      'logo.png',
      'nodes.json',
      'nodes/../items/item_qi_pill.png',
    ]) {
      expect(isNodeArtPng(rel)).toBe(false);
    }
    /** 已是 webp 的非 PNG 也不再处理 */
    expect(isNodeArtPng('nodes/node_gate.webp')).toBe(false);
  });
});

describe('主地图场景底层叠加（Phase 2）档位与像素预算', () => {
  it('仅标准档且有场景映射时启用，低端档与空路径关闭', () => {
    expect(sceneBackdropEnabled('normal', './art/scenes/home-lingshan.webp')).toBe(true);
    expect(sceneBackdropEnabled('low', './art/scenes/home-lingshan.webp')).toBe(false);
    expect(sceneBackdropEnabled('normal', null)).toBe(false);
    expect(sceneBackdropEnabled('normal', undefined)).toBe(false);
    expect(sceneBackdropEnabled('normal', '')).toBe(false);
  });

  it('离屏画布尺寸不超过独立像素预算', () => {
    expect(backdropCanvasSize(1280, 800, 1)).toEqual({ width: 1280, height: 800 });
    expect(backdropCanvasSize(390, 844, 1.5)).toEqual({ width: 585, height: 1266 });

    for (const [w, h, dpr] of [
      [2560, 1440, 2],
      [1920, 1080, 2.75],
      [393, 851, 3],
    ] as const) {
      const size = backdropCanvasSize(w, h, dpr);
      expect(size.width * size.height).toBeLessThanOrEqual(SCENE_BACKDROP_MAX_PIXELS);
      expect(size.width / size.height).toBeCloseTo(w / h, 2);
    }
  });
});
