import { stateContext } from './event';
import { evaluate } from './expr';
import type { MapGraph, RegionDef } from './map';
import type { GameState } from './state';
import type { World } from './world';

export interface ActiveMap {
  id: string;
  name: string;
  startNode: string;
  graph: MapGraph;
}

/** 当前所在的地图：在秘境里就是子图，否则是界域主图 */
export function activeMap(world: World, state: GameState): ActiveMap {
  if (state.submapId) {
    const submap = world.submaps.find((candidate) => candidate.id === state.submapId);
    if (submap) {
      return { id: submap.id, name: submap.name, startNode: submap.startNode, graph: submap.graph };
    }
  }

  return { id: world.realmId, name: world.realmName, startNode: world.startNode, graph: world.map };
}

/** 区域是否已开放；未写 unlock 的区域视为始终开放 */
export function isRegionUnlocked(state: GameState, region: RegionDef | undefined): boolean {
  if (!region || !region.unlock) return true;
  return evaluate(region.unlock, stateContext(state));
}

/** 当前地图里可见的节点：所属区域必须已开放 */
export function visibleNodes(world: World, state: GameState): Set<string> {
  const active = activeMap(world, state);
  const unlocked = new Map<string, boolean>();
  const allowed = new Set<string>();

  for (const node of Object.values(active.graph.nodes)) {
    if (!node.region) {
      allowed.add(node.id);
      continue;
    }

    let open = unlocked.get(node.region);
    if (open === undefined) {
      open = isRegionUnlocked(
        state,
        world.regions.find((region) => region.id === node.region),
      );
      unlocked.set(node.region, open);
    }
    if (open) allowed.add(node.id);
  }

  return allowed;
}

/** 把 world 换成"当前地图"的视图，供模拟器与界面复用同一套接口 */
export function activeWorld(world: World, state: GameState): World {
  if (!state.submapId) return world;

  const active = activeMap(world, state);
  return { ...world, map: active.graph };
}

/** 进入秘境：回到上一层时用 submapReturn 记住原地点 */
export function enterSubmap(state: GameState, world: World, submapId: string): GameState | null {
  const submap = world.submaps.find((candidate) => candidate.id === submapId);
  if (!submap) return null;

  return {
    ...state,
    submapId: submap.id,
    submapReturn: state.location,
    location: submap.startNode,
    persistentAction: null,
    nodes: {
      ...state.nodes,
      [submap.startNode]: { explore: 'explored', visits: 1 },
    },
  };
}

/** 离开秘境，回到进入前的地点 */
export function exitSubmap(state: GameState, world: World): GameState | null {
  if (!state.submapId) return null;

  const back = state.submapReturn && world.map.nodes[state.submapReturn] ? state.submapReturn : world.startNode;
  return { ...state, submapId: null, submapReturn: null, location: back, persistentAction: null };
}
