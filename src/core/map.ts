export type ExploreState = 'unknown' | 'known' | 'explored' | 'deep';

/** 地点地貌的种类：只说明"这是什么样的地方"，具体画法由地图样式决定 */
export const LANDFORM_KINDS = [
  'gate',
  'hall',
  'pagoda',
  'market',
  'village',
  'field',
  'road',
  'wild',
  'cave',
  'peak',
  'ruin',
] as const;

export type LandformKind = (typeof LANDFORM_KINDS)[number];

/** 坊市货架：价格由地域给定，quality 缺省时按下品出货 */
export interface ShopEntry {
  itemId: string;
  price: number;
  quality?: string | undefined;
}

export interface NodeDef {
  id: string;
  name: string;
  tags: string[];
  links: string[];
  danger: number;
  actions: string[];
  eventPools: string[];
  /** 该地点可用的百艺设施，例如炼丹炉、灵田 */
  facilities: string[];
  /** 地图上画成哪种地貌；缺省时由标签推断 */
  landform?: LandformKind | undefined;
  /** 坊市货架；只有写了这项的地点才出现买卖界面 */
  shop?: ShopEntry[] | undefined;
}

export interface NodeProgress {
  explore: ExploreState;
  visits: number;
}

export interface MapGraph {
  nodes: Record<string, NodeDef>;
  adjacency: Record<string, string[]>;
}

/**
 * 构建玩法关系图。路线是无向的：只要一侧声明了 links，双向都可通行，
 * 因此内容数据可以只写单侧，避免两条边不一致。
 */
export function buildMap(defs: readonly NodeDef[]): MapGraph {
  const nodes: Record<string, NodeDef> = {};
  const adjacency: Record<string, string[]> = {};

  for (const def of defs) {
    if (nodes[def.id]) throw new Error(`地点 id 重复：${def.id}`);
    nodes[def.id] = def;
    adjacency[def.id] = [];
  }

  for (const def of defs) {
    for (const target of def.links) {
      if (target === def.id) throw new Error(`地点 ${def.id} 不能连向自身`);
      if (!nodes[target]) throw new Error(`地点 ${def.id} 指向不存在的地点 ${target}`);

      const from = adjacency[def.id];
      const to = adjacency[target];
      if (from && !from.includes(target)) from.push(target);
      if (to && !to.includes(def.id)) to.push(def.id);
    }
  }

  return { nodes, adjacency };
}

export function neighbors(map: MapGraph, nodeId: string): readonly string[] {
  const list = map.adjacency[nodeId];
  if (!list) throw new Error(`未知地点：${nodeId}`);
  return list;
}

/** 按跳数求最短路线；不可达时返回 null */
export function shortestPath(map: MapGraph, from: string, to: string): string[] | null {
  if (!map.nodes[from]) throw new Error(`未知地点：${from}`);
  if (!map.nodes[to]) throw new Error(`未知地点：${to}`);
  if (from === to) return [from];

  const previous: Record<string, string | null> = { [from]: null };
  const queue: string[] = [from];

  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined) break;

    for (const next of neighbors(map, current)) {
      if (next in previous) continue;
      previous[next] = current;

      if (next === to) {
        const path: string[] = [];
        let cursor: string | null = to;
        while (cursor !== null) {
          path.unshift(cursor);
          cursor = previous[cursor] ?? null;
        }
        return path;
      }

      queue.push(next);
    }
  }

  return null;
}
