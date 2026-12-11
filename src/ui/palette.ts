/**
 * 配色取自参考图：深蓝夜空、鎏金殿宇、月白衣袍、云海。
 * 界面与地图标记以深蓝与鎏金为主，月白用于文字与高光。
 */
export const PALETTE = {
  /** 夜空 */
  sky: '#0B1220',
  /** 深蓝 */
  abyss: '#101A2E',
  /** 鎏金 */
  gold: '#C9A227',
  /** 亮金 */
  goldLight: '#E8C766',
  /** 月白 */
  white: '#F5F1E8',
  /** 墨 */
  ink: '#1C2430',
  /** 银蓝 */
  silver: '#8FA6C9',
  /** 玉青点缀 */
  jade: '#9FE0CC',
} as const;

function channel(hex: string, index: number): number {
  return Number.parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16);
}

/** 在两种颜色之间按比例混合 */
export function mix(from: string, to: string, ratio: number): string {
  const t = Math.max(0, Math.min(1, ratio));
  const r = Math.round(channel(from, 0) + (channel(to, 0) - channel(from, 0)) * t);
  const g = Math.round(channel(from, 1) + (channel(to, 1) - channel(from, 1)) * t);
  const b = Math.round(channel(from, 2) + (channel(to, 2) - channel(from, 2)) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

/** 带透明度的颜色 */
export function alpha(hex: string, value: number): string {
  return `rgba(${channel(hex, 0)}, ${channel(hex, 1)}, ${channel(hex, 2)}, ${value.toFixed(3)})`;
}

/** 带透明度的颜色，接受十六进制或 mix() 返回的 rgb() 字符串 */
export function fade(color: string, value: number): string {
  if (color.startsWith('#')) return alpha(color, value);
  const parts = color.match(/\d+/g);
  if (!parts || parts.length < 3) return color;
  return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${value.toFixed(3)})`;
}
