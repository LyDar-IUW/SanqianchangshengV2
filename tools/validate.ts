import { ALL_CLUES, ALL_EXPEDITIONS, PATHS, hasWorldContent, loadWorld } from '../src/content';
import { EXPEDITION_AFFIX_IDS } from '../src/core/expedition';
import { checkEventChainRules } from '../src/core/event-chain';
import { DEFAULT_DAOTU_ID } from '../src/core/daotu';
import { STYLES } from '../src/ui/map-render/styles';
import { validateExpression } from '../src/core/expr';
import { HELP_CATEGORY_IDS } from '../src/core/help';
import type { Effect } from '../src/core/effects';
import type { ConflictAction } from '../src/core/item';
import { shortestPath } from '../src/core/map';
import { questObjectives } from '../src/core/quest';
import {
  checkDensityRules,
  checkNamingRules,
  checkTextRules,
  worldTexts,
} from '../src/core/text-rules';
import type { World } from '../src/core/world';

const ATTR_TARGETS = [
  'g.attrs.xianli',
  'g.attrs.fali',
  'g.attrs.qili',
  'g.attrs.lingshi',
  'g.attrs.xinjing',
  'g.attrs.xinmo',
];
const SCALAR_TARGETS = ['g.day', 'g.xiuwei', 'g.dandu'];

function isValidTarget(target: string): boolean {
  return (
    ATTR_TARGETS.includes(target) ||
    SCALAR_TARGETS.includes(target) ||
    /^flag\.[A-Za-z_][A-Za-z0-9_]*$/.test(target) ||
    /^mark\.[A-Za-z_][A-Za-z0-9_]*$/.test(target) ||
    /^item\.[A-Za-z_][A-Za-z0-9_]*$/.test(target) ||
    /^renown\.[A-Za-z_][A-Za-z0-9_]*$/.test(target)
  );
}

interface WorldReport {
  pathId: string;
  pathName: string;
  mapName: string;
  problems: string[];
  warnings: string[];
  summary: Record<string, number>;
  referencedPools: string[];
}

let allKnownNodeIds: Set<string> | null = null;
/** 六图共享 items.json：傀儡 allowedNodes 可引用任意一张地图的节点，校验取全部已实现地图的节点并集 */
function collectAllKnownNodeIds(): Set<string> {
  if (allKnownNodeIds) return allKnownNodeIds;
  const ids = new Set<string>();
  for (const path of PATHS) {
    try {
      if (!hasWorldContent(path.id)) continue;
      const world = loadWorld(path.id);
      for (const nodeId of Object.keys(world.map.nodes)) ids.add(nodeId);
      for (const submap of world.submaps) {
        for (const nodeId of Object.keys(submap.graph.nodes)) ids.add(nodeId);
      }
    } catch {
      /** 其他仙途内容暂缺或载入失败时跳过，由对应仙途自己的校验报错 */
    }
  }
  allKnownNodeIds = ids;
  return ids;
}

function validateWorld(pathId: string): WorldReport {
  const problems: string[] = [];
  const warnings: string[] = [];
  const check = (condition: boolean, message: string): void => {
    if (!condition) problems.push(message);
  };

  let world: World;
  try {
    world = loadWorld(pathId);
  } catch (error) {
    return {
      pathId,
      pathName: pathId,
      mapName: '—',
      problems: [`世界载入失败：${error instanceof Error ? error.message : String(error)}`],
      warnings: [],
      summary: {},
      referencedPools: [],
    };
  }

  function checkEffects(effects: readonly Effect[] | undefined, where: string): void {
    for (const effect of effects ?? []) {
      check(isValidTarget(effect.target), `${where} 的效果目标非法：${effect.target}`);

      if (effect.target.startsWith('mark.')) {
        const id = effect.target.slice(5);
        check(
          world.marks.some((mark) => mark.id === id),
          `${where} 引用了不存在的大道印记 ${id}`,
        );
      }

      if (effect.target.startsWith('item.')) {
        const id = effect.target.slice(5);
        check(Boolean(world.items[id]), `${where} 引用了不存在的物品 ${id}`);
      }

      if (effect.target.startsWith('renown.')) {
        const id = effect.target.slice(7);
        check(
          world.loops.factions.some((faction) => faction.id === id),
          `${where} 引用了不存在的地方阵营 ${id}`,
        );
      }
    }
  }

  /** C-018：功法主动与冲突道具动作必须至少有一项实质效果，效果走白名单校验 */
  function checkConflictAction(action: ConflictAction | undefined, where: string): void {
    if (!action) return;
    const hasEffect =
      (action.enemyDamage?.success ?? 0) > 0 ||
      (action.enemyDamage?.failure ?? 0) > 0 ||
      (action.effects?.length ?? 0) > 0 ||
      (action.success?.length ?? 0) > 0 ||
      (action.failure?.length ?? 0) > 0 ||
      action.skipEnemy === true;
    check(hasEffect, `${where} 至少需要 enemyDamage / effects / success / failure / skipEnemy 之一`);
    checkEffects(action.effects, `${where} 的效果`);
    checkEffects(action.success, `${where} 的成功分支`);
    checkEffects(action.failure, `${where} 的失败分支`);
  }

  const eventPools = new Set<string>();
  for (const event of world.events) {
    for (const pool of event.pools) eventPools.add(pool);
  }

  const referencedPools = new Set<string>();

  // 模拟器内部使用的事件池
  for (const pool of ['travel', 'hongchen', 'hongchen_death']) {
    referencedPools.add(pool);
    check(eventPools.has(pool), `模拟器使用的事件池 ${pool} 没有任何事件`);
  }

  // 样式：地图声明的 style 必须已注册，否则渲染时会静默回落到灵山样式
  check(Boolean(STYLES[world.styleId]), `地图 ${world.realmId} 引用了未注册的地图样式 ${world.styleId}`);

  // 区域与子图：引用必须存在，解锁条件必须可解析
  const regionIds = new Set(world.regions.map((region) => region.id));
  for (const region of world.regions) {
    if (!region.unlock) continue;
    const error = validateExpression(region.unlock);
    check(error === null, `区域 ${region.id} 的解锁条件无法解析：${error ?? ''}`);
  }
  /** 节点级条件：显隐（unlock）与子图入口（submapCond）都必须可解析 */
  function checkNodeConditions(
    node: { id: string; unlock?: string; submap?: string; submapCond?: string },
    where: string,
  ): void {
    if (node.unlock) {
      const error = validateExpression(node.unlock);
      check(error === null, `${where} 的显隐条件无法解析：${error ?? ''}`);
    }
    if (node.submapCond) {
      check(Boolean(node.submap), `${where} 写了 submapCond 但没有 submap`);
      const error = validateExpression(node.submapCond);
      check(error === null, `${where} 的进入条件无法解析：${error ?? ''}`);
    }
  }

  for (const node of Object.values(world.map.nodes)) {
    if (node.region) {
      check(regionIds.has(node.region), `地点 ${node.id} 引用了不存在的区域 ${node.region}`);
    }
    if (node.submap) {
      check(
        world.submaps.some((submap) => submap.id === node.submap),
        `地点 ${node.id} 引用了不存在的子图 ${node.submap}`,
      );
    }
    checkNodeConditions(node, `地点 ${node.id}`);
  }
  for (const submap of world.submaps) {
    check(
      Boolean(submap.graph.nodes[submap.startNode]),
      `子图 ${submap.id} 的起始地点 ${submap.startNode} 不存在`,
    );
    for (const node of Object.values(submap.graph.nodes)) {
      checkNodeConditions(node, `子图 ${submap.id} 的地点 ${node.id}`);
    }
  }

  /** 同一地图文件内，主图与所有子图的节点 id 必须全局唯一（进度按 nodeId 记） */
  const seenNodeIds = new Set<string>(Object.keys(world.map.nodes));
  for (const submap of world.submaps) {
    for (const nodeId of Object.keys(submap.graph.nodes)) {
      check(!seenNodeIds.has(nodeId), `节点 id 在同一地图文件内重复：${nodeId}`);
      seenNodeIds.add(nodeId);
    }
  }
  // 地点
  check(Boolean(world.map.nodes[world.startNode]), `起始地点 ${world.startNode} 不存在`);
  const usedActions = new Set<string>();
  for (const node of Object.values(world.map.nodes)) {
    check(
      shortestPath(world.map, world.startNode, node.id) !== null,
      `地点 ${node.id} 从起点无路可达`,
    );

    for (const actionId of node.actions) {
      usedActions.add(actionId);
      check(Boolean(world.actions[actionId]), `地点 ${node.id} 引用了不存在的行动 ${actionId}`);
    }
    for (const pool of node.eventPools) {
      referencedPools.add(pool);
      check(eventPools.has(pool), `地点 ${node.id} 引用了没有任何事件的事件池 ${pool}`);
    }
    for (const facility of node.facilities) {
      check(
        world.arts.some((art) => art.id === facility),
        `地点 ${node.id} 引用了不存在的百艺设施 ${facility}`,
      );
    }

    for (const entry of node.shop ?? []) {
      check(Boolean(world.items[entry.itemId]), `地点 ${node.id} 的货架引用了不存在的物品 ${entry.itemId}`);
      check(entry.price > 0, `地点 ${node.id} 的货架价格必须为正：${entry.itemId}`);
    }
  }

  // 行动：只有地图上用得到的行动，其事件池才需要有事件
  for (const actionId of usedActions) {
    const action = world.actions[actionId];
    if (!action) continue;
    for (const pool of action.eventPools) {
      referencedPools.add(pool);
      check(eventPools.has(pool), `行动 ${action.id} 引用了没有任何事件的事件池 ${pool}`);
    }
  }

  // 事件
  for (const event of world.events) {
    if (event.cond) {
      const error = validateExpression(event.cond);
      check(error === null, `事件 ${event.id} 的条件无法解析：${error ?? ''}`);
    }

    if (event.enemy) {
      check(event.kind === 'conflict', `事件 ${event.id} 有 enemy 字段，kind 必须是 conflict`);
      check(
        event.choices.some((choice) => choice.retreat === true),
        `冲突 ${event.id} 至少需要一个 retreat 撤退选项`,
      );
      check(
        event.choices.some((choice) => choice.retreat === true && !choice.cond),
        `冲突 ${event.id} 需要一个无 cond 的撤退选项作为退路`,
      );
      check(
        event.choices.some(
          (choice) =>
            (choice.enemyDamage?.success ?? 0) > 0 || (choice.enemyDamage?.failure ?? 0) > 0,
        ),
        `冲突 ${event.id} 至少需要一个能伤敌（enemyDamage）的策略`,
      );
      event.enemy.intents.forEach((intent, index) => {
        checkEffects(intent.effects, `冲突 ${event.id} 意图 ${index}（${intent.label}）`);
      });
      checkEffects(event.victory, `冲突 ${event.id} 的胜利结算`);
      checkEffects(event.timeout, `冲突 ${event.id} 的超时结算`);
    } else {
      check(event.rounds === undefined, `事件 ${event.id} 写了 rounds 但没有 enemy`);
      check(event.victory === undefined, `事件 ${event.id} 写了 victory 但没有 enemy`);
      check(event.timeout === undefined, `事件 ${event.id} 写了 timeout 但没有 enemy`);
    }

    event.choices.forEach((choice, index) => {
      const where = `事件 ${event.id} 选项 ${index}`;
      if (choice.cond) {
        const error = validateExpression(choice.cond);
        check(error === null, `${where} 的条件无法解析：${error ?? ''}`);
      }
      if (!event.enemy) {
        check(!choice.retreat, `${where} 使用了 retreat，但事件没有 enemy`);
        check(!choice.once, `${where} 使用了 once，但事件没有 enemy`);
        check(!choice.skipEnemy, `${where} 使用了 skipEnemy，但事件没有 enemy`);
        check(!choice.enemyDamage, `${where} 使用了 enemyDamage，但事件没有 enemy`);
        check(choice.cooldown === undefined, `${where} 使用了 cooldown，但事件没有 enemy`);
      }
      checkEffects(choice.cost, `${where} 的代价`);
      checkEffects(choice.effects, `${where} 的效果`);
      checkEffects(choice.success, `${where} 的成功分支`);
      checkEffects(choice.failure, `${where} 的失败分支`);
    });
  }

  // 多幕链（C-022）：目标存在且 chainOnly、failureNext 须配 check、无环且链深 ≤12
  if (world.tide) {
    check(
      Number.isInteger(world.tide.periodDays) && world.tide.periodDays >= 4,
      `地图 ${world.realmId} 的 tide.periodDays 须为 ≥4 的整数`,
    );
  }
  for (const message of checkEventChainRules({
    events: world.events,
    dialogues: world.dialogues,
  })) {
    problems.push(message);
  }

  // 对话卡：人物必须存在，id 不得与事件重复，条件与效果按事件规则校验
  const dialogueIds = new Set<string>();
  for (const dialogue of world.dialogues) {
    check(
      world.npcs.some((npc) => npc.id === dialogue.npc),
      `对话 ${dialogue.id} 指向不存在的人物 ${dialogue.npc}`,
    );
    check(!dialogueIds.has(dialogue.id), `对话 id 重复：${dialogue.id}`);
    check(
      !world.events.some((event) => event.id === dialogue.id),
      `对话 ${dialogue.id} 与事件 id 重复`,
    );
    dialogueIds.add(dialogue.id);

    if (dialogue.cond) {
      const error = validateExpression(dialogue.cond);
      check(error === null, `对话 ${dialogue.id} 的条件无法解析：${error ?? ''}`);
    }

    dialogue.choices.forEach((choice, index) => {
      if (choice.cond) {
        const error = validateExpression(choice.cond);
        check(error === null, `对话 ${dialogue.id} 选项 ${index} 的条件无法解析：${error ?? ''}`);
      }
      checkEffects(choice.cost, `对话 ${dialogue.id} 选项 ${index} 的代价`);
      checkEffects(choice.effects, `对话 ${dialogue.id} 选项 ${index} 的效果`);
      checkEffects(choice.success, `对话 ${dialogue.id} 选项 ${index} 的成功分支`);
      checkEffects(choice.failure, `对话 ${dialogue.id} 选项 ${index} 的失败分支`);
    });
  }

  // 功法：功法书必须指向存在的功法；主动招式（C-018）校验
  const allNodeIds = collectAllKnownNodeIds();
  for (const technique of world.techniques) {
    checkConflictAction(technique.active, `功法 ${technique.id} 的 active`);
  }
  // 词条池扩充（C-018）：词条只作用于仙器与法宝
  for (const affix of world.affixes) {
    check(
      affix.only.length > 0 && affix.only.every((kind) => kind === 'weapon' || kind === 'artifact'),
      `词条 ${affix.id} 的 only 只能包含 weapon / artifact`,
    );
  }
  for (const item of Object.values(world.items)) {
    if (item.technique) {
      check(
        world.techniques.some((technique) => technique.id === item.technique),
        `物品 ${item.id} 引用了不存在的功法 ${item.technique}`,
      );
    }
    if (item.grants) {
      check(
        world.arts.some((art) => art.id === item.grants),
        `工具 ${item.id} 提供的百艺不存在：${item.grants}`,
      );
    }
    if (item.kind === 'formation') {
      check(Boolean(item.formation), `阵盘 ${item.id} 缺少 formation 配置`);
    } else {
      check(!item.formation, `物品 ${item.id} 不是阵盘（${item.kind}），不能写 formation`);
    }
    if (item.kind === 'talisman') {
      check(item.useEffects.length > 0, `符箓 ${item.id} 没有任何 useEffects`);
    }
    if (item.kind === 'puppet') {
      const config = item.puppet;
      check(Boolean(config), `傀儡 ${item.id} 缺少 puppet 配置`);
      if (config) {
        check(
          config.maxDays >= config.cycleDays,
          `傀儡 ${item.id} 的 maxDays（${config.maxDays}）不能小于 cycleDays（${config.cycleDays}）`,
        );
        const seenNodes = new Set<string>();
        for (const nodeId of config.allowedNodes) {
          check(
            allNodeIds.has(nodeId),
            `傀儡 ${item.id} 的 allowedNodes 引用了不存在的任意地图地点 ${nodeId}`,
          );
          check(!seenNodes.has(nodeId), `傀儡 ${item.id} 的 allowedNodes 重复：${nodeId}`);
          seenNodes.add(nodeId);
        }
        for (const output of config.outputs) {
          check(
            Boolean(world.items[output.itemId]),
            `傀儡 ${item.id} 的产出引用了不存在的物品 ${output.itemId}`,
          );
        }
        for (const need of config.upkeep?.items ?? []) {
          check(
            Boolean(world.items[need.itemId]),
            `傀儡 ${item.id} 的供养引用了不存在的物品 ${need.itemId}`,
          );
        }
      }
    } else {
      check(!item.puppet, `物品 ${item.id} 不是傀儡（${item.kind}），不能写 puppet`);
    }
    if (item.conflictAction) {
      check(
        item.kind === 'talisman' || item.kind === 'formation' || item.kind === 'puppet',
        `物品 ${item.id} 的 kind（${item.kind}）不能写 conflictAction（仅符箓 / 阵盘 / 傀儡）`,
      );
      checkConflictAction(item.conflictAction, `物品 ${item.id} 的 conflictAction`);
    }
  }

  // 道途：默认道途必须在数据里存在，id 不得重复（C-017）
  check(
    world.daotu.some((daotu) => daotu.id === DEFAULT_DAOTU_ID),
    `默认道途 ${DEFAULT_DAOTU_ID} 未在 daotu.json 中定义`,
  );
  const daotuIds = new Set<string>();
  for (const daotu of world.daotu) {
    check(!daotuIds.has(daotu.id), `道途 id 重复：${daotu.id}`);
    daotuIds.add(daotu.id);
  }

  // 轮回 meta（C-019）：传承与目标的结构 / 引用 / 上限校验
  const legacyIds = new Set<string>();
  for (const upgrade of world.legacyUpgrades ?? []) {
    check(!legacyIds.has(upgrade.id), `传承 id 重复：${upgrade.id}`);
    legacyIds.add(upgrade.id);
    check(
      upgrade.cost.length === upgrade.maxRank,
      `传承 ${upgrade.id} 的 cost 长度（${upgrade.cost.length}）必须等于 maxRank（${upgrade.maxRank}）`,
    );
  }

  const codexTotals = {
    items: Object.keys(world.items).length,
    affixes: world.affixes.length,
    nodes: Object.keys(world.map.nodes).length,
    events: world.events.length + world.dialogues.length,
  };
  const goalIds = new Set<string>();
  for (const goal of world.goals ?? []) {
    check(!goalIds.has(goal.id), `目标 id 重复：${goal.id}`);
    goalIds.add(goal.id);
    const target = goal.target;
    if (target.type === 'art') {
      const art = world.arts.find((candidate) => candidate.id === target.artId);
      check(Boolean(art), `目标 ${goal.id} 引用了不存在的百艺 ${target.artId}`);
      if (art) {
        check(
          target.level <= art.maxLevel,
          `目标 ${goal.id} 的百艺等级 ${target.level} 超过 ${target.artId} 的上限 ${art.maxLevel}`,
        );
      }
    }
    if (target.type === 'mark') {
      check(
        world.marks.some((mark) => mark.id === target.markId),
        `目标 ${goal.id} 引用了不存在的大道印记 ${target.markId}`,
      );
    }
    if (target.type === 'codex') {
      check(
        target.count <= codexTotals[target.category],
        `目标 ${goal.id} 的图鉴数量 ${target.count} 超过 ${target.category} 当前上限 ${codexTotals[target.category]}`,
      );
    }
    checkEffects(goal.effects, `目标 ${goal.id} 的奖励`);
  }

  // 章末钩子：id 唯一，不与事件撞名
  const hookIds = new Set<string>();
  for (const hook of world.hooks) {
    check(!hookIds.has(hook.id), `钩子 id 重复：${hook.id}`);
    check(
      !world.events.some((event) => event.id === hook.id),
      `钩子 ${hook.id} 与事件 id 重复`,
    );
    hookIds.add(hook.id);
  }

  // 任务
  const questIds = new Set(world.quests.map((quest) => quest.id));

  /** 可获得物品：丹方 / 作物 / 货架 / 事件发放；collect 类任务必须落在这个集合里 */
  const obtainable = new Set<string>();
  for (const recipe of world.recipes) obtainable.add(recipe.output);
  for (const crop of world.crops) obtainable.add(crop.output);
  const addShopItems = (nodes: Iterable<{ shop?: { itemId: string }[] }>): void => {
    for (const node of nodes) {
      for (const entry of node.shop ?? []) obtainable.add(entry.itemId);
    }
  };
  addShopItems(Object.values(world.map.nodes));
  for (const submap of world.submaps) addShopItems(Object.values(submap.graph.nodes));
  for (const event of world.events) {
    const pool: Effect[] = [
      ...(event.victory ?? []),
      ...(event.timeout ?? []),
      ...(event.enemy?.intents.flatMap((intent) => intent.effects) ?? []),
    ];
    for (const choice of event.choices) {
      pool.push(
        ...(choice.cost ?? []),
        ...(choice.effects ?? []),
        ...(choice.success ?? []),
        ...(choice.failure ?? []),
      );
    }
    for (const effect of pool) {
      if (effect.target.startsWith('item.')) obtainable.add(effect.target.slice(5));
    }
  }

  for (const quest of world.quests) {
    if (quest.cond) {
      const error = validateExpression(quest.cond);
      check(error === null, `任务 ${quest.id} 的条件无法解析：${error ?? ''}`);
    }

    if (quest.hook) {
      check(hookIds.has(quest.hook), `任务 ${quest.id} 引用了不存在的钩子 ${quest.hook}`);
    }

    check(
      quest.tasks === undefined || quest.objectives === undefined,
      `任务 ${quest.id} 同时写了 tasks 与 objectives，tasks 会被忽略`,
    );

    if (quest.next) {
      check(questIds.has(quest.next), `任务 ${quest.id} 的 next 指向不存在的任务 ${quest.next}`);
    }

    /** 进度按步骤 id 记，跨 objectives 也不得重名 */
    const taskIds = new Set<string>();
    for (const objective of questObjectives(quest)) {
      check(
        objective.tasks.length > 0,
        `任务 ${quest.id} 的第 ${objective.id} 环没有任务步骤`,
      );
      for (const task of objective.tasks) {
        check(!taskIds.has(task.id), `任务 ${quest.id} 的任务步骤 id 重复：${task.id}`);
        taskIds.add(task.id);

        if (task.type === 'reach') {
          check(
            seenNodeIds.has(task.node ?? ''),
            `任务 ${quest.id} 引用了不存在的地点 ${task.node ?? ''}`,
          );
        }
        if (task.type === 'event') {
          const targetEvent = world.events.find((event) => event.id === task.event);
          check(
            Boolean(targetEvent),
            `任务 ${quest.id} 引用了不存在的事件 ${task.event ?? ''}`,
          );
          check(
            targetEvent?.chainOnly !== true,
            `任务 ${quest.id} 的 event 步骤指向 chainOnly 事件 ${task.event ?? ''}（目标池不会拉取 chainOnly 事件，请改用 flag / talk 信号或非 chainOnly 事件）`,
          );
        }
        if (task.type === 'craft' || task.type === 'collect') {
          check(Boolean(task.item), `任务 ${quest.id} 的 ${task.type} 步骤缺少 item`);
          check(
            Boolean(world.items[task.item ?? '']),
            `任务 ${quest.id} 引用了不存在的物品 ${task.item ?? ''}`,
          );
          if (task.type === 'craft') {
            check(
              world.recipes.some((recipe) => recipe.output === task.item),
              `任务 ${quest.id} 的 craft 步骤没有丹方产出 ${task.item ?? ''}`,
            );
          }
          if (task.type === 'collect') {
            check(
              obtainable.has(task.item ?? ''),
              `任务 ${quest.id} 的 collect 步骤没有获取渠道 ${task.item ?? ''}（丹方 / 作物 / 货架 / 事件奖励）`,
            );
          }
        }
        if (task.type === 'talk') {
          check(Boolean(task.npc), `任务 ${quest.id} 的 talk 步骤缺少 npc`);
          check(
            world.npcs.some((npc) => npc.id === task.npc),
            `任务 ${quest.id} 引用了不存在的人物 ${task.npc ?? ''}`,
          );
        }
      }
    }

    checkEffects(quest.rewards, `任务 ${quest.id} 的奖励`);
  }

  /** next 链条不允许成环；每个环只报一次 */
  const reportedCycles = new Set<string>();
  for (const quest of world.quests) {
    if (!quest.next || reportedCycles.has(quest.id)) continue;

    const chain = [quest.id];
    const seen = new Set<string>(chain);
    let cursor: string | undefined = quest.next;
    while (cursor && questIds.has(cursor)) {
      if (seen.has(cursor)) {
        for (const id of chain) reportedCycles.add(id);
        check(false, `任务链成环：${[...chain, cursor].join(' → ')}`);
        break;
      }
      chain.push(cursor);
      seen.add(cursor);
      cursor = world.quests.find((candidate) => candidate.id === cursor)?.next;
    }
  }

  // 本地沙盒循环（C-020）：阵营 / 委托 / 地方事件
  const loopFactions = new Set<string>();
  for (const faction of world.loops.factions) {
    check(!loopFactions.has(faction.id), `地方阵营 id 重复：${faction.id}`);
    loopFactions.add(faction.id);
    check(faction.tiers.length > 0, `地方阵营 ${faction.id} 没有阶位`);
    if (faction.tiers.length > 0) {
      check(faction.tiers[0]?.value === 0, `地方阵营 ${faction.id} 的首阶 value 必须为 0`);
      for (let index = 1; index < faction.tiers.length; index += 1) {
        const current = faction.tiers[index];
        const previous = faction.tiers[index - 1];
        check(
          current !== undefined && previous !== undefined && current.value > previous.value,
          `地方阵营 ${faction.id} 的阶位 value 必须严格递增`,
        );
      }
    }
  }

  const findNodeDef = (nodeId: string) =>
    world.map.nodes[nodeId] ??
    world.submaps.flatMap((submap) => Object.values(submap.graph.nodes)).find((node) => node.id === nodeId);

  const commissionIds = new Set<string>();
  for (const commission of world.loops.commissions) {
    check(!commissionIds.has(commission.id), `地方委托 id 重复：${commission.id}`);
    commissionIds.add(commission.id);
    check(
      loopFactions.has(commission.faction),
      `地方委托 ${commission.id} 引用了不存在的阵营 ${commission.faction}`,
    );
    if (commission.node) {
      check(seenNodeIds.has(commission.node), `地方委托 ${commission.id} 引用了不存在的地点 ${commission.node}`);
    }
    if (commission.npc) {
      check(
        world.npcs.some((npc) => npc.id === commission.npc),
        `地方委托 ${commission.id} 引用了不存在的人物 ${commission.npc}`,
      );
    }
    if (commission.cond) {
      const error = validateExpression(commission.cond);
      check(error === null, `地方委托 ${commission.id} 的条件无法解析：${error ?? ''}`);
    }

    const taskIds = new Set<string>();
    for (const task of commission.tasks) {
      check(!taskIds.has(task.id), `地方委托 ${commission.id} 的任务步骤 id 重复：${task.id}`);
      taskIds.add(task.id);
      if (task.type === 'reach') {
        check(seenNodeIds.has(task.node ?? ''), `地方委托 ${commission.id} 引用了不存在的地点 ${task.node ?? ''}`);
      }
      if (task.type === 'event') {
        check(
          world.events.some((event) => event.id === task.event),
          `地方委托 ${commission.id} 引用了不存在的事件 ${task.event ?? ''}`,
        );
      }
      if (task.type === 'craft' || task.type === 'collect') {
        check(Boolean(task.item), `地方委托 ${commission.id} 的 ${task.type} 步骤缺少 item`);
        check(
          Boolean(world.items[task.item ?? '']),
          `地方委托 ${commission.id} 引用了不存在的物品 ${task.item ?? ''}`,
        );
        if (task.type === 'craft') {
          check(
            world.recipes.some((recipe) => recipe.output === task.item),
            `地方委托 ${commission.id} 的 craft 步骤没有丹方产出 ${task.item ?? ''}`,
          );
        }
        if (task.type === 'collect') {
          check(
            obtainable.has(task.item ?? ''),
            `地方委托 ${commission.id} 的 collect 步骤没有获取渠道 ${task.item ?? ''}（丹方 / 作物 / 货架 / 事件奖励）`,
          );
        }
      }
      if (task.type === 'talk') {
        check(Boolean(task.npc), `地方委托 ${commission.id} 的 talk 步骤缺少 npc`);
        check(
          world.npcs.some((npc) => npc.id === task.npc),
          `地方委托 ${commission.id} 引用了不存在的人物 ${task.npc ?? ''}`,
        );
      }
    }
    checkEffects(commission.rewards, `地方委托 ${commission.id} 的奖励`);
  }

  const incidentIds = new Set<string>();
  for (const incident of world.loops.incidents) {
    check(!incidentIds.has(incident.id), `地方事件 id 重复：${incident.id}`);
    incidentIds.add(incident.id);
    check(
      loopFactions.has(incident.faction),
      `地方事件 ${incident.id} 引用了不存在的阵营 ${incident.faction}`,
    );
    check(
      world.events.some((event) => event.id === incident.eventId),
      `地方事件 ${incident.id} 引用了不存在的事件 ${incident.eventId}`,
    );
    if (incident.node) {
      check(seenNodeIds.has(incident.node), `地方事件 ${incident.id} 引用了不存在的地点 ${incident.node}`);
    }
    if (incident.npc) {
      check(
        world.npcs.some((npc) => npc.id === incident.npc),
        `地方事件 ${incident.id} 引用了不存在的人物 ${incident.npc}`,
      );
    }
    if (incident.action) {
      check(Boolean(world.actions[incident.action]), `地方事件 ${incident.id} 引用了不存在的行动 ${incident.action}`);
      if (incident.node) {
        const nodeDef = findNodeDef(incident.node);
        if (nodeDef) {
          check(
            nodeDef.actions.includes(incident.action),
            `地方事件 ${incident.id} 的行动 ${incident.action} 不在地点 ${incident.node} 的可执行行动中`,
          );
        }
      }
    }
    if (incident.cond) {
      const error = validateExpression(incident.cond);
      check(error === null, `地方事件 ${incident.id} 的条件无法解析：${error ?? ''}`);
    }
    checkEffects(incident.rewards, `地方事件 ${incident.id} 的奖励`);
  }

  // 帮助 / 百科与首次提示（C-021）
  const help = world.help;
  const hasHelp = help.categories.length > 0 || help.entries.length > 0 || help.tips.length > 0;
  if (hasHelp) {
    const categoryIds = new Set<string>();
    for (const category of help.categories) {
      check(!categoryIds.has(category.id), `百科分类 id 重复：${category.id}`);
      categoryIds.add(category.id);
    }
    for (const id of HELP_CATEGORY_IDS) {
      check(categoryIds.has(id), `help.json 缺少分类 ${id}`);
    }
    const entryIds = new Set<string>();
    for (const entry of help.entries) {
      check(entry.id.startsWith('help_'), `帮助条目 id 需以 help_ 开头：${entry.id}`);
      check(!entryIds.has(entry.id), `帮助条目 id 重复：${entry.id}`);
      entryIds.add(entry.id);
      check(categoryIds.has(entry.category), `帮助条目 ${entry.id} 引用了不存在的分类 ${entry.category}`);
      check(entry.summary.length <= 40, `帮助条目 ${entry.id} 的摘要超过 40 字（当前 ${entry.summary.length}）`);
    }
    for (const entry of help.entries) {
      for (const related of entry.related ?? []) {
        check(
          related !== entry.id && entryIds.has(related),
          `帮助条目 ${entry.id} 关联了不存在的条目 ${related}`,
        );
      }
    }
    const tipIds = new Set<string>();
    for (const tip of help.tips) {
      check(tip.id.startsWith('tip_'), `提示 id 需以 tip_ 开头：${tip.id}`);
      check(!tipIds.has(tip.id), `提示 id 重复：${tip.id}`);
      tipIds.add(tip.id);
      if (tip.cond) {
        const error = validateExpression(tip.cond);
        check(error === null, `提示 ${tip.id} 的条件无法解析：${error ?? ''}`);
      }
      if (tip.related) {
        check(entryIds.has(tip.related), `提示 ${tip.id} 关联了不存在的帮助条目 ${tip.related}`);
      }
    }
  }

  // 探索线索与远航秘境（C-022）：文件级 id 唯一与 pathId 归属在文件尾部全局检查，此处校验本图引用与数值
  const localClueIds = new Set<string>();
  for (const clue of world.clues ?? []) {
    check(clue.id.startsWith('clue_'), `线索 id 需以 clue_ 开头：${clue.id}`);
    check(!localClueIds.has(clue.id), `线索 id 重复：${clue.id}`);
    localClueIds.add(clue.id);
    check(clue.pathId === world.pathId, `线索 ${clue.id} 的 pathId（${clue.pathId}）与本图不符`);
    check(clue.title.length >= 1 && clue.title.length <= 12, `线索 ${clue.id} 标题须为 1–12 字`);
    check(clue.text.length >= 1 && clue.text.length <= 60, `线索 ${clue.id} 正文须为 1–60 字`);
    check(
      seenNodeIds.has(clue.targetNode),
      `线索 ${clue.id} 的堪舆目标地点 ${clue.targetNode} 不在本图`,
    );
    check(
      Number.isInteger(clue.costDays) && clue.costDays >= 1 && clue.costDays <= 10,
      `线索 ${clue.id} 的 costDays 须为 1–10 的整数`,
    );
    check(
      Number.isInteger(clue.costQili) && clue.costQili >= 0 && clue.costQili <= 10,
      `线索 ${clue.id} 的 costQili 须为 0–10 的整数`,
    );
    if (clue.cond) {
      const error = validateExpression(clue.cond);
      check(error === null, `线索 ${clue.id} 的条件无法解析：${error ?? ''}`);
    }
  }

  const localExpIds = new Set<string>();
  for (const expedition of world.expeditions ?? []) {
    check(!localExpIds.has(expedition.id), `秘境 id 重复：${expedition.id}`);
    localExpIds.add(expedition.id);
    check(expedition.pathId === world.pathId, `秘境 ${expedition.id} 的 pathId（${expedition.pathId}）与本图不符`);
    check(expedition.desc.length >= 1 && expedition.desc.length <= 50, `秘境 ${expedition.id} 的 desc 须为 1–50 字`);
    check(
      Boolean(world.map.nodes[expedition.entryNode]),
      `秘境 ${expedition.id} 的入口 entryNode 须为本图主图存在的地点：${expedition.entryNode}`,
    );
    if (expedition.cond) {
      const error = validateExpression(expedition.cond);
      check(error === null, `秘境 ${expedition.id} 的条件无法解析：${error ?? ''}`);
    }
    check(
      Number.isInteger(expedition.maxLayers) &&
        expedition.maxLayers >= 1 &&
        expedition.maxLayers <= 3 &&
        expedition.layers.length === expedition.maxLayers,
      `秘境 ${expedition.id} 的 maxLayers（1–3）须等于 layers.length`,
    );
    expedition.layers.forEach((layer, index) => {
      check(layer.layer === index + 1, `秘境 ${expedition.id} 第 ${index + 1} 层序号须为 ${index + 1}`);
      check(
        layer.nodeCount >= 3 && layer.nodeCount <= 4,
        `秘境 ${expedition.id} 第 ${layer.layer} 层 nodeCount 须为 3–4`,
      );
      check(layer.pools.length > 0, `秘境 ${expedition.id} 第 ${layer.layer} 层 pools 不能为空`);
      for (const pool of layer.pools) {
        check(eventPools.has(pool), `秘境 ${expedition.id} 第 ${layer.layer} 层引用了没有事件的事件池 ${pool}`);
        check(
          pool !== 'explore' && pool !== 'travel',
          `秘境 ${expedition.id} 第 ${layer.layer} 层不应挂公共池 ${pool}（请用专属秘境池）`,
        );
      }
      check(layer.rewardPool.length > 0, `秘境 ${expedition.id} 第 ${layer.layer} 层 rewardPool 不能为空`);
      for (const itemId of layer.rewardPool) {
        check(Boolean(world.items[itemId]), `秘境 ${expedition.id} 奖励池引用了不存在的物品 ${itemId}`);
      }
    });
    check(expedition.affixes.length > 0, `秘境 ${expedition.id} 至少配置一个环境词缀`);
    const affixIds = new Set<string>();
    for (const affix of expedition.affixes) {
      check(
        (EXPEDITION_AFFIX_IDS as readonly string[]).includes(affix.id),
        `秘境 ${expedition.id} 词缀 id 不在 core 枚举内：${affix.id}`,
      );
      check(!affixIds.has(affix.id), `秘境 ${expedition.id} 词缀 id 重复：${affix.id}`);
      affixIds.add(affix.id);
      if (affix.weight !== undefined) {
        check(
          Number.isInteger(affix.weight) && affix.weight >= 1,
          `秘境 ${expedition.id} 词缀 ${affix.id} 的 weight 须为 ≥1 的整数`,
        );
      }
    }
    if (expedition.bossEventId) {
      const boss = world.events.find((event) => event.id === expedition.bossEventId);
      check(Boolean(boss), `秘境 ${expedition.id} 的 bossEventId 不存在：${expedition.bossEventId}`);
      if (boss) {
        check(boss.kind === 'conflict', `秘境 ${expedition.id} 的 bossEventId 须指向 conflict 事件：${expedition.bossEventId}`);
      }
    }
  }

  // 丹方与作物
  for (const recipe of world.recipes) {
    check(Boolean(world.items[recipe.output]), `丹方 ${recipe.id} 的产出物品不存在：${recipe.output}`);
    for (const input of recipe.inputs) {
      check(Boolean(world.items[input.itemId]), `丹方 ${recipe.id} 的材料不存在：${input.itemId}`);
    }
    check(
      world.arts.some((art) => art.id === recipe.artId),
      `丹方 ${recipe.id} 的百艺不存在：${recipe.artId}`,
    );
  }

  for (const crop of world.crops) {
    check(Boolean(world.items[crop.output]), `作物 ${crop.id} 的产出物品不存在：${crop.output}`);
    check(
      world.arts.some((art) => art.id === crop.artId),
      `作物 ${crop.id} 的百艺不存在：${crop.artId}`,
    );
  }

  // 人物
  for (const npc of world.npcs) {
    check(seenNodeIds.has(npc.node), `人物 ${npc.id} 的常驻地点不存在：${npc.node}`);
  }

  // 文本巡检：禁词 / 标点 / 拉丁字母 / 旧称与关键人物 / 样板池密度与 once 数量
  const nodeCount =
    Object.keys(world.map.nodes).length +
    world.submaps.reduce((sum, submap) => sum + Object.keys(submap.graph.nodes).length, 0);
  const texts = worldTexts(world);
  const textIssues = [
    ...checkTextRules(texts),
    ...checkNamingRules(
      world.realmId,
      world.npcs.map((npc) => npc.name),
      texts,
    ),
    ...checkDensityRules(world.events, [...referencedPools], nodeCount),
  ];
  for (const issue of textIssues) {
    if (issue.level === 'error') problems.push(issue.message);
    else warnings.push(issue.message);
  }

  return {
    pathId,
    pathName: world.pathName,
    mapName: world.realmName,
    problems,
    warnings,
    summary: {
      地点: Object.keys(world.map.nodes).length,
      行动: Object.keys(world.actions).length,
      事件: world.events.length,
      事件池: eventPools.size,
      任务: world.quests.length,
      人物: world.npcs.length,
      对话: world.dialogues.length,
      钩子: world.hooks.length,
      传承: (world.legacyUpgrades ?? []).length,
      目标: (world.goals ?? []).length,
      地方阵营: world.loops.factions.length,
      地方委托: world.loops.commissions.length,
      地方事件: world.loops.incidents.length,
      百科条目: world.help.entries.length,
      首次提示: world.help.tips.length,
      线索: (world.clues ?? []).length,
      远航秘境: (world.expeditions ?? []).length,
      百艺: world.arts.length,
      物品: Object.keys(world.items).length,
      词条: world.affixes.length,
      丹方: world.recipes.length,
      作物: world.crops.length,
    },
    referencedPools: [...referencedPools].sort(),
  };
}

/** 只校验某一条仙途：npm run validate -- yinshi */
const onlyPath = process.argv[2];
const selected = PATHS.filter((path) => !onlyPath || path.id === onlyPath);
const pathIds = PATHS.map((path) => path.id);
const duplicates = pathIds.filter((id, index) => pathIds.indexOf(id) !== index);

/** 只有配套内容齐备的仙途参与校验；仅在 paths.json 中声明过的仙途按「待实现」列出 */
const ready = selected.filter((path) => hasWorldContent(path.id));
const pending = selected.filter((path) => !hasWorldContent(path.id)).map((path) => path.name);
const reports = ready.map((path) => validateWorld(path.id));

/** C-022 全局文件检查：clues.json / expeditions.json 跨地图合并加载，pathId 拼错会导致任何图都不显示 */
const declaredPathIds = new Set(PATHS.map((path) => path.id));
const globalIds = { clues: new Set<string>(), expeditions: new Set<string>() };
const globalProblems: string[] = [];
for (const clue of ALL_CLUES) {
  if (globalIds.clues.has(clue.id)) globalProblems.push(`线索 id 跨文件/跨图重复：${clue.id}`);
  globalIds.clues.add(clue.id);
  if (!declaredPathIds.has(clue.pathId)) {
    globalProblems.push(`线索 ${clue.id} 的 pathId 不是已声明仙途：${clue.pathId}`);
  }
}
for (const expedition of ALL_EXPEDITIONS) {
  if (globalIds.expeditions.has(expedition.id)) globalProblems.push(`秘境 id 重复：${expedition.id}`);
  globalIds.expeditions.add(expedition.id);
  if (!declaredPathIds.has(expedition.pathId)) {
    globalProblems.push(`秘境 ${expedition.id} 的 pathId 不是已声明仙途：${expedition.pathId}`);
  }
}

const problems = [
  ...(onlyPath && selected.length === 0 ? [`未知的仙途：${onlyPath}`] : []),
  ...duplicates.map((id) => `仙途 id 重复：${id}`),
  ...globalProblems,
  ...reports.flatMap((report) =>
    report.problems.map((problem) => `[${report.pathName}] ${problem}`),
  ),
];

for (const report of reports) {
  console.log(`${report.pathName}（${report.mapName}）：${JSON.stringify(report.summary)}`);
  console.log(`  事件池：${report.referencedPools.join('、')}`);
}

const warnings = reports.flatMap((report) =>
  report.warnings.map((warning) => `[${report.pathName}] ${warning}`),
);

if (warnings.length > 0) {
  console.log(`\n文本巡检警告 ${warnings.length} 条（禁词按 lexicon 说明只提示，不判失败）：`);
  for (const warning of warnings) console.log(`  ~ ${warning}`);
}

if (pending.length > 0) {
  console.log(`\n待实现的仙途（已声明，尚无地图与配套数据，不计入失败）：${pending.join('、')}`);
}

if (problems.length === 0) {
  console.log('\n内容校验通过，未发现问题。');
} else {
  console.log(`\n发现 ${problems.length} 个问题：`);
  for (const problem of problems) console.log(`  - ${problem}`);
  process.exitCode = 1;
}
