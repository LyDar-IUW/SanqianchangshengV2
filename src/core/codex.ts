import type { ItemInstance } from './item';
import type { GameState } from './state';
import type { World } from './world';

export interface CodexProgress {
  items: { found: number; total: number };
  affixes: { found: number; total: number };
  nodes: { found: number; total: number };
  events: { found: number; total: number };
}

/** 首次获得即永久登记；跨轮回保留 */
export function registerItem(state: GameState, item: ItemInstance): GameState {
  const entry = state.codex.items[item.defId] ?? { qualities: [], affixes: [] };

  const qualities = entry.qualities.includes(item.quality)
    ? entry.qualities
    : [...entry.qualities, item.quality];

  const affixes = [...entry.affixes];
  for (const picked of item.affixes) {
    if (!affixes.includes(picked.id)) affixes.push(picked.id);
  }

  return {
    ...state,
    codex: { ...state.codex, items: { ...state.codex.items, [item.defId]: { qualities, affixes } } },
  };
}

export function registerNode(state: GameState, nodeId: string): GameState {
  if (state.codex.nodes.includes(nodeId)) return state;
  return { ...state, codex: { ...state.codex, nodes: [...state.codex.nodes, nodeId] } };
}

export function registerEvent(state: GameState, eventId: string): GameState {
  if (state.codex.events.includes(eventId)) return state;
  return { ...state, codex: { ...state.codex, events: [...state.codex.events, eventId] } };
}

export function codexProgress(state: GameState, world: World): CodexProgress {
  const affixIds = new Set<string>();
  for (const entry of Object.values(state.codex.items)) {
    for (const affixId of entry.affixes) affixIds.add(affixId);
  }

  return {
    items: { found: Object.keys(state.codex.items).length, total: Object.keys(world.items).length },
    affixes: { found: affixIds.size, total: world.affixes.length },
    nodes: { found: state.codex.nodes.length, total: Object.keys(world.map.nodes).length },
    events: {
      found: state.codex.events.length,
      /** 对话卡也登记在事件图鉴里，分母要把对话一并计入 */
      total: world.events.length + world.dialogues.length,
    },
  };
}
