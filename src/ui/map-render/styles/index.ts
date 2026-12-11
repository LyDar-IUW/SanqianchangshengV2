import type { MapStyle } from '../style';
import { lingshan } from './lingshan';

/** 地图样式注册表：样式 id 与地图 id 一致 */
export const STYLES: Record<string, MapStyle> = { lingshan };

export function styleFor(id: string): MapStyle {
  return STYLES[id] ?? lingshan;
}
