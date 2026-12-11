/**
 * 水墨云海与玉质琉璃配色：月白宣纸为底，青玉与琉璃为面，墨青为字。
 * 统一配色来自项目负责人给出的风格规范。
 */
export const PALETTE = {
  /** 月白宣纸 */
  paper: '#F5F1E8',
  /** 青灰 */
  ash: '#7A9AA6',
  /** 墨青 */
  ink: '#2E3B42',
  /** 雾青 */
  mist: '#B8C9C4',
  /** 玉青 */
  jade: '#9FE0CC',
  /** 深青 */
  deep: '#2F7A6B',
  /** 冰白 */
  ice: '#E6FFF6',
  /** 深墨 */
  dark: '#0B3B36',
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
