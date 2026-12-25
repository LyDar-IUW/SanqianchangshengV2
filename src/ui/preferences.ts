/**
 * 界面偏好设置（纯逻辑，无 DOM 依赖）：字号 / 可读性。
 * 音频静音与分组见 audio-core.ts，动效开关与强度见 anim-core.ts；均独立持久化。
 */

export const FONT_SCALE_KEY = 'sanqian-changsheng/font-scale';
export const FONT_SCALES = ['standard', 'large', 'xlarge'] as const;
export type FontScale = (typeof FONT_SCALES)[number];

export const FONT_SCALE_LABEL: Record<FontScale, string> = {
  standard: '标准',
  large: '大',
  xlarge: '特大',
};

/** 根字号（px）：标准 16 / 大 17 / 特大 18.5 */
export const FONT_SCALE_PX: Record<FontScale, number> = {
  standard: 16,
  large: 17,
  xlarge: 18.5,
};

export function isFontScale(value: unknown): value is FontScale {
  return typeof value === 'string' && (FONT_SCALES as readonly string[]).includes(value);
}

export function readFontScale(storage: Pick<Storage, 'getItem'> | null | undefined): FontScale {
  if (!storage) return 'standard';
  try {
    const raw = storage.getItem(FONT_SCALE_KEY);
    return isFontScale(raw) ? raw : 'standard';
  } catch {
    return 'standard';
  }
}

export function writeFontScale(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  scale: FontScale,
): void {
  if (!storage) return;
  try {
    storage.setItem(FONT_SCALE_KEY, scale);
  } catch {
    // 隐私模式下忽略持久化失败
  }
}

export function fontScalePx(scale: FontScale): number {
  return FONT_SCALE_PX[scale];
}
