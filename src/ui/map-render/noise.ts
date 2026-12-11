/** 确定性噪声：同一 index 与 seed 永远得到同一个值，地图每次重绘结果一致 */

export function hash01(index: number, seed: number): number {
  let h = Math.imul(index ^ seed, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 0x1_0000_0000;
}

/** 一维平滑噪声 */
export function noise1d(x: number, seed: number): number {
  const left = Math.floor(x);
  const fraction = x - left;
  const a = hash01(left, seed);
  const b = hash01(left + 1, seed);
  const smooth = fraction * fraction * (3 - 2 * fraction);
  return a + (b - a) * smooth;
}
