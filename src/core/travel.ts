import { neighbors, shortestPath, type ExploreState, type MapGraph, type NodeProgress } from './map';
import type { GameState } from './state';

export type TravelFailure = 'unknown-node' | 'same-node' | 'not-known' | 'not-reachable';

export type TravelResult =
  | { ok: true; state: GameState; path: string[] }
  | { ok: false; reason: TravelFailure };

const REVEALED: readonly ExploreState[] = ['known', 'explored', 'deep'];

export function isRevealed(progress: NodeProgress | undefined): boolean {
  return progress !== undefined && REVEALED.includes(progress.explore);
}

/**
 * 前往已揭示的地点。抵达后目的地变为已探索，其相邻的未知地点变为已知。
 * 返回新状态，不修改传入的状态。耗时与途中事件在 M0-D 接入。
 */
export function travel(state: GameState, map: MapGraph, destination: string): TravelResult {
  if (!map.nodes[destination]) return { ok: false, reason: 'unknown-node' };
  if (destination === state.location) return { ok: false, reason: 'same-node' };
  if (!isRevealed(state.nodes[destination])) return { ok: false, reason: 'not-known' };

  const path = shortestPath(map, state.location, destination);
  if (!path) return { ok: false, reason: 'not-reachable' };

  const nodes: Record<string, NodeProgress> = { ...state.nodes };

  const target = nodes[destination];
  nodes[destination] = {
    explore: target && target.explore !== 'known' ? target.explore : 'explored',
    visits: (target?.visits ?? 0) + 1,
  };

  for (const next of neighbors(map, destination)) {
    const current = nodes[next];
    if (!current || current.explore === 'unknown') {
      nodes[next] = { explore: 'known', visits: current?.visits ?? 0 };
    }
  }

  return { ok: true, state: { ...state, location: destination, nodes }, path };
}
