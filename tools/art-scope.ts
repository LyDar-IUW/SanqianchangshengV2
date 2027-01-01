/**
 * npm run art 处理范围约束（纯逻辑，供 tools/art.ts 与单测共用）：
 * 只允许把 public/art/nodes/ 下的节点缩略图 PNG 转成 WebP。
 * 立绘（portraits/）、物品图标（items/）、事件插画（events/）、主场景（scenes/）
 * 与 UI 装饰（ui/）的 PNG 是正式入库素材，必须保持原路径，严禁转换或删除。
 */

export const NODE_ART_DIR = 'nodes';

/** 传入相对 public/art 的路径（兼容 / 或 \ 分隔符），仅 nodes/ 下的 PNG 返回 true */
export function isNodeArtPng(relativeToArtRoot: string): boolean {
  const normalized = relativeToArtRoot.replace(/\\/g, '/').replace(/^\/+/, '');
  const prefix = `${NODE_ART_DIR}/`;
  if (!normalized.startsWith(prefix)) return false;
  const rest = normalized.slice(prefix.length);
  if (!rest || rest.split('/').includes('..')) return false;
  return rest.toLowerCase().endsWith('.png');
}
