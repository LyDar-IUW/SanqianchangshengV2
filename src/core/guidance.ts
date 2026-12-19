import type { QuestTask } from './quest';
import type { GameState } from './state';
import type { World } from './world';

/** 任务步骤指引：目标地点 / 人物与一句可展示的提示 */
export interface TaskGuidance {
  /** 目标地点 id（当前活动地图里可定位时非空） */
  nodeId: string | null;
  /** 目标人物 id（talk 任务） */
  npcId: string | null;
  /** 简短指引文案，如「前往「青云山门」找「陈执事」交谈」 */
  text: string;
}

function nodeName(world: World, nodeId: string): string | null {
  const main = world.map.nodes[nodeId];
  if (main) return main.name;
  for (const submap of world.submaps) {
    const node = submap.graph.nodes[nodeId];
    if (node) return node.name;
  }
  return null;
}

/** 地点显示名：子图节点带上所属秘境名 */
export function nodePlaceLabel(world: World, nodeId: string): string | null {
  const main = world.map.nodes[nodeId];
  if (main) return main.name;
  for (const submap of world.submaps) {
    const node = submap.graph.nodes[nodeId];
    if (node) return `${node.name}（${submap.name}）`;
  }
  return null;
}

/**
 * 在若干候选地点里选最贴近任务的一个：
 * 任务文案里点到名的优先，其次是所在地，再其次是目前已知的地点。
 */
function pickNode(
  world: World,
  candidates: readonly string[],
  task: QuestTask,
  state: GameState,
): string | null {
  const unique = [...new Set(candidates)];
  if (unique.length === 0) return null;

  const scored = unique.map((id, index) => {
    const name = nodeName(world, id) ?? '';
    let score = 0;
    if (name && task.label.includes(name)) score += 4;
    if (id === state.location) score += 2;
    if (state.nodes[id]) score += 1;
    return { id, score, index };
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored[0]?.id ?? null;
}

interface EventPlace {
  /** 可直接定位的地点；目标在秘境而玩家不在其中时，指向秘境入口 */
  nodeId: string;
  actionName: string | null;
  /** 非空表示目标在某个秘境里，需要先进入 */
  enterName: string | null;
}

/** 找出某个事件可能触发的地点与行动（界域主图与秘境子图一并扫描） */
function eventPlaces(world: World, task: QuestTask, state: GameState): EventPlace | null {
  const event = world.events.find((candidate) => candidate.id === task.event);
  if (!event) return null;
  const pools = new Set(event.pools);

  const options: {
    nodeId: string;
    actionName: string | null;
    submapId: string | null;
    submapName: string | null;
  }[] = [];

  const scanNode = (
    node: (typeof world.map.nodes)[string],
    submap: { id: string; name: string } | null,
  ): void => {
    const actions = node.actions
      .map((actionId) => world.actions[actionId])
      .filter((action): action is NonNullable<typeof action> => action !== undefined);
    const matched = actions.filter((action) => action.eventPools.some((pool) => pools.has(pool)));
    const poolMatch = node.eventPools.some((pool) => pools.has(pool));

    if (poolMatch) {
      options.push({
        nodeId: node.id,
        actionName: matched[0]?.name ?? actions[0]?.name ?? null,
        submapId: submap?.id ?? null,
        submapName: submap?.name ?? null,
      });
    }
    for (const action of matched) {
      options.push({
        nodeId: node.id,
        actionName: action.name,
        submapId: submap?.id ?? null,
        submapName: submap?.name ?? null,
      });
    }
  };

  for (const node of Object.values(world.map.nodes)) scanNode(node, null);
  for (const submap of world.submaps) {
    for (const node of Object.values(submap.graph.nodes)) scanNode(node, submap);
  }
  if (options.length === 0) return null;

  const nodeId = pickNode(
    world,
    options.map((option) => option.nodeId),
    task,
    state,
  );
  const chosenOptions = options.filter((option) => option.nodeId === nodeId);
  const chosen = chosenOptions.find((option) => option.actionName !== null) ?? chosenOptions[0];
  if (!chosen) return null;

  /** 目标在秘境里而玩家不在其中：指引先指向秘境入口 */
  if (chosen.submapId !== null && chosen.submapId !== state.submapId) {
    const entry = Object.values(world.map.nodes).find((node) => node.submap === chosen.submapId);
    return {
      nodeId: entry?.id ?? chosen.nodeId,
      actionName: chosen.actionName,
      enterName: chosen.submapName,
    };
  }

  return { nodeId: chosen.nodeId, actionName: chosen.actionName, enterName: null };
}

/**
 * 任务步骤指引：把步骤翻译成「去哪、找谁、做什么」。
 * 只读 state / world，不依赖界面；没有可指引地点时返回 null（flag / realm 等）。
 */
export function questTaskGuidance(
  task: QuestTask,
  world: World,
  state: GameState,
): TaskGuidance | null {
  switch (task.type) {
    case 'reach': {
      const nodeId = task.node ?? null;
      const name = nodeId ? nodeName(world, nodeId) : null;
      if (!nodeId || !name) return null;

      /** 目标在秘境子图：人在里面就直接指节点，人在外面则指秘境入口 */
      if (!world.map.nodes[nodeId]) {
        const submap = world.submaps.find((candidate) => candidate.graph.nodes[nodeId]);
        if (submap && state.submapId === submap.id) {
          return {
            nodeId,
            npcId: null,
            text: state.location === nodeId ? `已在「${name}」` : `前往「${name}」`,
          };
        }
        if (submap) {
          const entry = Object.values(world.map.nodes).find((node) => node.submap === submap.id);
          return {
            nodeId: entry?.id ?? null,
            npcId: null,
            text: `经「${entry?.name ?? '入口'}」进入「${submap.name}」`,
          };
        }
      }

      return {
        nodeId,
        npcId: null,
        text: state.location === nodeId ? `已在「${name}」` : `前往「${name}」`,
      };
    }

    case 'talk': {
      const npc = world.npcs.find((candidate) => candidate.id === task.npc);
      if (!npc) return null;
      const place = nodePlaceLabel(world, npc.node);
      if (!place) return { nodeId: null, npcId: npc.id, text: `寻找「${npc.name}」` };

      /** 人物在秘境里时，指引先指向入口所在地点 */
      if (!world.map.nodes[npc.node]) {
        const submap = world.submaps.find((candidate) => candidate.graph.nodes[npc.node]);
        const entry = submap
          ? Object.values(world.map.nodes).find((node) => node.submap === submap.id)
          : undefined;
        return {
          nodeId: entry?.id ?? null,
          npcId: npc.id,
          text: `进入「${submap?.name ?? '秘境'}」找「${npc.name}」`,
        };
      }

      return {
        nodeId: npc.node,
        npcId: npc.id,
        text:
          state.location === npc.node
            ? `与「${npc.name}」交谈（就在此地）`
            : `前往「${place}」找「${npc.name}」交谈`,
      };
    }

    case 'event': {
      const place = eventPlaces(world, task, state);
      if (!place) return null;
      if (place.enterName) {
        const action = place.actionName ? `执行「${place.actionName}」` : '行动';
        return {
          nodeId: place.nodeId,
          npcId: null,
          text: `进入「${place.enterName}」后${action}触发`,
        };
      }
      const name = nodeName(world, place.nodeId) ?? place.nodeId;
      const here = state.location === place.nodeId;
      if (here) {
        return {
          nodeId: place.nodeId,
          npcId: null,
          text: place.actionName
            ? `在此地执行「${place.actionName}」触发`
            : '在此地停留触发',
        };
      }
      return {
        nodeId: place.nodeId,
        npcId: null,
        text: place.actionName
          ? `前往「${name}」执行「${place.actionName}」触发`
          : `前往「${name}」停留触发`,
      };
    }

    case 'craft': {
      const recipe = world.recipes.find((candidate) => candidate.output === task.item);
      if (!recipe) {
        const itemName = task.item ? world.items[task.item]?.name ?? task.item : '';
        return { nodeId: null, npcId: null, text: `制作「${itemName}」` };
      }
      const hosts = Object.values(world.map.nodes)
        .filter((node) => node.facilities.includes(recipe.artId))
        .map((node) => node.id);
      const nodeId = pickNode(world, hosts, task, state);
      const name = nodeId ? nodeName(world, nodeId) : null;
      const art = world.arts.find((candidate) => candidate.id === recipe.artId);
      const prefix =
        nodeId && name
          ? nodeId === state.location
            ? `在「${name}」`
            : `前往「${name}」`
          : '';
      const artPart = art ? `${art.name} · ` : '';
      return { nodeId, npcId: null, text: `${prefix}${artPart}${recipe.name}` };
    }

    case 'collect': {
      const itemName = task.item ? world.items[task.item]?.name ?? task.item : '';
      const shops = Object.values(world.map.nodes)
        .filter((node) => (node.shop ?? []).some((entry) => entry.itemId === task.item))
        .map((node) => node.id);
      const nodeId = pickNode(world, shops, task, state);
      const place = nodeId ? nodeName(world, nodeId) : null;
      return {
        nodeId,
        npcId: null,
        text: place ? `收集「${itemName}」（可在「${place}」购得）` : `收集「${itemName}」`,
      };
    }

    case 'flag':
    case 'realm':
      return null;
  }
}
