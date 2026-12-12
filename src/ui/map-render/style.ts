import type { LandformKind, NodeDef } from '../../core/map';
import type { Point } from './layout';

/** 灯火：画在昼夜色调之后，入夜依旧明亮 */
export interface Light {
  x: number;
  y: number;
  radius: number;
  color: string;
  strength: number;
}

export interface LandformSpec {
  node: NodeDef;
  /** 地点锚点（世界坐标）：标记落在门前，建筑向上长，山体向下垂 */
  at: Point;
  /** 地貌尺寸，由与相邻地点的间距决定 */
  size: number;
  seed: number;
  /** 只是传闻的地点画成雾中剪影，不点灯 */
  explored: boolean;
}

/**
 * 地图样式 = 布局之外的渲染插件。
 * 样式只决定"画成什么样"，不携带任何玩法数据；换样式不需要改内容。
 */
export interface MapStyle {
  id: string;
  name: string;
  /** 白昼底色，自上而下三段；入夜由色调压暗 */
  sky: readonly [string, string, string];
  /** 入夜后的底色；缺省用统一的墨蓝 */
  nightSky?: readonly [string, string, string] | undefined;
  /** 云与雾的颜色 */
  mist: string;
  /** 是否绘制星辰与月轮：只有天空可见的样式才画 */
  stars: boolean;
  moon: boolean;
  /** 云海团数（画进缓存层） */
  cloudCount: number;
  /** 漂移云团数（逐帧绘制） */
  driftCount: number;
  /** 远景：横贯世界的底纹与远山 */
  drawFar(ctx: CanvasRenderingContext2D, width: number, height: number, seed: number): void;
  /** 地点地貌：画进缓存层，返回需要在夜间点亮的灯火 */
  drawLandform(ctx: CanvasRenderingContext2D, spec: LandformSpec): Light[];
}

const TAG_ORDER: readonly (readonly [string, LandformKind])[] = [
  ['ruin', 'ruin'],
  ['cave', 'cave'],
  ['peak', 'peak'],
  ['farm', 'field'],
  ['market', 'market'],
  ['village', 'village'],
  ['wild', 'wild'],
  ['road', 'road'],
];

/** 地点没有显式声明地貌时按标签推断；宗门驻地默认画成山门或塔楼 */
export function landformOf(node: NodeDef): LandformKind {
  if (node.landform) return node.landform;

  for (const [tag, kind] of TAG_ORDER) {
    if (node.tags.includes(tag)) return kind;
  }
  if (node.tags.includes('sect')) return node.tags.includes('safe') ? 'gate' : 'pagoda';
  return 'road';
}
