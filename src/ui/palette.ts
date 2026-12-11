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

/** 取出颜色的三个通道；接受十六进制与 rgb() / rgba() 字符串，因此 mix 的结果可以继续参与混色 */
function channels(color: string): [number, number, number] {
  if (color.startsWith('#')) {
    return [
      Number.parseInt(color.slice(1, 3), 16),
      Number.parseInt(color.slice(3, 5), 16),
      Number.parseInt(color.slice(5, 7), 16),
    ];
  }

  const parts = color.match(/\d+/g);
  if (!parts || parts.length < 3) return [0, 0, 0];
  return [Number(parts[0]), Number(parts[1]), Number(parts[2])];
}

/** 在两种颜色之间按比例混合 */
export function mix(from: string, to: string, ratio: number): string {
  const t = Math.max(0, Math.min(1, ratio));
  const a = channels(from);
  const b = channels(to);
  const blend = (index: 0 | 1 | 2): number => Math.round(a[index] + (b[index] - a[index]) * t);
  return `rgb(${blend(0)}, ${blend(1)}, ${blend(2)})`;
}

/** 带透明度的颜色 */
export function alpha(color: string, value: number): string {
  const [r, g, b] = channels(color);
  return `rgba(${r}, ${g}, ${b}, ${value.toFixed(3)})`;
}

/** 带透明度的颜色；与 alpha 相同，保留旧名以便混用 */
export function fade(color: string, value: number): string {
  return alpha(color, value);
}
