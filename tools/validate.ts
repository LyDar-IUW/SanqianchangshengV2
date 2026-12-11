import { loadWorld } from '../src/content';
import { validateExpression } from '../src/core/expr';
import type { Effect } from '../src/core/effects';

const world = loadWorld();
const problems: string[] = [];

function check(condition: boolean, message: string): void {
  if (!condition) problems.push(message);
}

const ATTR_TARGETS = [
  'g.attrs.xianli',
  'g.attrs.fali',
  'g.attrs.qili',
  'g.attrs.lingshi',
  'g.attrs.xinjing',
  'g.attrs.xinmo',
];
const SCALAR_TARGETS = ['g.day', 'g.xiuwei'];

function isValidTarget(target: string): boolean {
  return (
    ATTR_TARGETS.includes(target) ||
    SCALAR_TARGETS.includes(target) ||
    /^flag\.[A-Za-z_][A-Za-z0-9_]*$/.test(target) ||
    /^mark\.[A-Za-z_][A-Za-z0-9_]*$/.test(target) ||
    /^item\.[A-Za-z_][A-Za-z0-9_]*$/.test(target)
  );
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
  }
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

// 地点
for (const node of Object.values(world.map.nodes)) {
  for (const actionId of node.actions) {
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
}

// 行动
for (const action of Object.values(world.actions)) {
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

  event.choices.forEach((choice, index) => {
    if (choice.cond) {
      const error = validateExpression(choice.cond);
      check(error === null, `事件 ${event.id} 选项 ${index} 的条件无法解析：${error ?? ''}`);
    }
    checkEffects(choice.cost, `事件 ${event.id} 选项 ${index} 的代价`);
    checkEffects(choice.effects, `事件 ${event.id} 选项 ${index} 的效果`);
    checkEffects(choice.success, `事件 ${event.id} 选项 ${index} 的成功分支`);
    checkEffects(choice.failure, `事件 ${event.id} 选项 ${index} 的失败分支`);
  });
}

// 任务
for (const quest of world.quests) {
  if (quest.cond) {
    const error = validateExpression(quest.cond);
    check(error === null, `任务 ${quest.id} 的条件无法解析：${error ?? ''}`);
  }

  for (const task of quest.tasks) {
    if (task.type === 'reach') {
      check(Boolean(world.map.nodes[task.node ?? '']), `任务 ${quest.id} 引用了不存在的地点 ${task.node ?? ''}`);
    }
    if (task.type === 'event') {
      check(
        world.events.some((event) => event.id === task.event),
        `任务 ${quest.id} 引用了不存在的事件 ${task.event ?? ''}`,
      );
    }
  }

  checkEffects(quest.rewards, `任务 ${quest.id} 的奖励`);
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
  check(Boolean(world.map.nodes[npc.node]), `人物 ${npc.id} 的常驻地点不存在：${npc.node}`);
}

// 汇总
const summary = {
  地点: Object.keys(world.map.nodes).length,
  行动: Object.keys(world.actions).length,
  事件: world.events.length,
  事件池: eventPools.size,
  任务: world.quests.length,
  人物: world.npcs.length,
  百艺: world.arts.length,
  物品: Object.keys(world.items).length,
  词条: world.affixes.length,
  丹方: world.recipes.length,
  作物: world.crops.length,
};

console.log('内容体量：', JSON.stringify(summary));
console.log(`被引用的事件池：${[...referencedPools].sort().join('、')}`);

if (problems.length === 0) {
  console.log('\n内容校验通过，未发现问题。');
} else {
  console.log(`\n发现 ${problems.length} 个问题：`);
  for (const problem of problems) console.log(`  - ${problem}`);
  process.exitCode = 1;
}
