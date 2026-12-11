import type { MapGraph } from '../../core/map';

export interface Point {
  x: number;
  y: number;
}

export interface LayoutResult {
  width: number;
  height: number;
  positions: Record<string, Point>;
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const COOLING = 0.96;
const CENTER_PULL = 0.02;

/**
 * 在渲染期计算地点坐标，不写入内容数据。
 * 地点只分布在世界中央的区域内，四周留给地形与留白：
 * 这样世界画布可以放大而不改变有效区域，玩家也能把地图缩得更小。
 * 初始位置用黄金角螺旋展开，再做力导向迭代；全程不使用随机数，因此同一张图每次结果一致。
 */
export function layoutMap(
  map: MapGraph,
  width: number,
  height: number,
  regionWidth = width / 2,
  regionHeight = height / 2,
  iterations = 220,
): LayoutResult {
  const ids = Object.keys(map.nodes);
  const count = ids.length;
  const offsetX = (width - regionWidth) / 2;
  const offsetY = (height - regionHeight) / 2;
  const padding = Math.min(regionWidth, regionHeight) * 0.12;
  const centerX = regionWidth / 2;
  const centerY = regionHeight / 2;
  const spread = Math.min(regionWidth, regionHeight) * 0.32;

  const positions: Record<string, Point> = {};
  ids.forEach((id, index) => {
    const radius = spread * Math.sqrt((index + 0.5) / Math.max(1, count));
    const angle = index * GOLDEN_ANGLE;
    positions[id] = {
      x: centerX + radius * Math.cos(angle),
      y: centerY + radius * Math.sin(angle),
    };
  });

  const edges: [string, string][] = [];
  for (const a of ids) {
    for (const b of map.adjacency[a] ?? []) {
      if (ids.indexOf(a) < ids.indexOf(b)) edges.push([a, b]);
    }
  }

  const ideal = Math.sqrt((regionWidth * regionHeight) / Math.max(1, count));
  let temperature = Math.max(regionWidth, regionHeight) * 0.12;

  for (let step = 0; step < iterations; step++) {
    const displacement: Record<string, Point> = {};
    for (const id of ids) displacement[id] = { x: 0, y: 0 };

    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const a = ids[i];
        const b = ids[j];
        if (a === undefined || b === undefined) continue;
        const pa = positions[a];
        const pb = positions[b];
        const da = displacement[a];
        const db = displacement[b];
        if (!pa || !pb || !da || !db) continue;

        let dx = pa.x - pb.x;
        let dy = pa.y - pb.y;
        let distance = Math.hypot(dx, dy);
        if (distance < 0.01) {
          dx = 0.01 * (i + 1);
          dy = 0.01 * (j + 1);
          distance = Math.hypot(dx, dy);
        }

        const force = (ideal * ideal) / distance;
        const ux = dx / distance;
        const uy = dy / distance;
        da.x += ux * force;
        da.y += uy * force;
        db.x -= ux * force;
        db.y -= uy * force;
      }
    }

    for (const [a, b] of edges) {
      const pa = positions[a];
      const pb = positions[b];
      const da = displacement[a];
      const db = displacement[b];
      if (!pa || !pb || !da || !db) continue;

      const dx = pa.x - pb.x;
      const dy = pa.y - pb.y;
      const distance = Math.max(0.01, Math.hypot(dx, dy));
      const force = (distance * distance) / ideal;
      const ux = dx / distance;
      const uy = dy / distance;
      da.x -= ux * force;
      da.y -= uy * force;
      db.x += ux * force;
      db.y += uy * force;
    }

    for (const id of ids) {
      const p = positions[id];
      const d = displacement[id];
      if (!p || !d) continue;

      d.x += (centerX - p.x) * CENTER_PULL;
      d.y += (centerY - p.y) * CENTER_PULL;

      const length = Math.hypot(d.x, d.y);
      if (length > 0) {
        const limit = Math.min(length, temperature);
        p.x += (d.x / length) * limit;
        p.y += (d.y / length) * limit;
      }

      p.x = Math.min(regionWidth - padding, Math.max(padding, p.x));
      p.y = Math.min(regionHeight - padding, Math.max(padding, p.y));
    }

    temperature *= COOLING;
  }

  const placed: Record<string, Point> = {};
  for (const [id, point] of Object.entries(positions)) {
    placed[id] = { x: point.x + offsetX, y: point.y + offsetY };
  }

  return { width, height, positions: placed };
}
