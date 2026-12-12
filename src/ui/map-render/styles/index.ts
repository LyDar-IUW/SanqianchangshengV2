import type { MapStyle } from '../style';
import { cangming } from './cangming';
import { huangyuan } from './huangyuan';
import { lingshan } from './lingshan';
import { renjian } from './renjian';
import { shijia } from './shijia';
import { xingxu } from './xingxu';

/** 地图样式注册表：样式 id 与地图文件里的 style 字段对应 */
export const STYLES: Record<string, MapStyle> = {
  lingshan,
  shijia,
  renjian,
  huangyuan,
  cangming,
  xingxu,
};

export function styleFor(id: string): MapStyle {
  return STYLES[id] ?? lingshan;
}
