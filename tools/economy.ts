import { craft, craftChance, harvest, plant, type Heat } from '../src/core/art';
import { grantItems, ownedFacilities, useItem } from '../src/core/item';
import { applyEffects } from '../src/core/effects';
import { syncQuests } from '../src/core/quest';
import { Rng } from '../src/core/rng';
import { buyItem, sellItem, sellPrice, shopRows } from '../src/core/shop';
import { advance } from '../src/core/sim';
import { createInitialState, type GameState } from '../src/core/state';
import { learnTechnique } from '../src/core/technique';
import type { World } from '../src/core/world';

export interface EconomyOptions {
  seed: number;
  daotu: string;
  heat: Heat;
  source: 'farm' | 'buy';
  disposition: 'sell' | 'use';
  cycles: number;
}

export function simulateEconomy(sourceWorld: World, options: EconomyOptions) {
  const world: World = { ...sourceWorld, events: [], dialogues: [], npcs: [] };
  const market = Object.values(world.map.nodes).find((node) => node.shop?.some(
    (entry) => entry.itemId === 'item_alchemy_furnace',
  ));
  const field = Object.values(world.map.nodes).find((node) => node.facilities.includes('farming'));
  const recipe = world.recipes.find((entry) => entry.id === 'rc_qi_pill');
  const crop = world.crops.find((entry) => entry.id === 'crop_qi_grass');
  if (!market || !field || !recipe || !crop) throw new Error('经济切片缺少坊市、灵田或配方');
  if (!world.daotu.some((entry) => entry.id === options.daotu)) throw new Error('未知道途');

  // 受控第三章检查点用于隔离经济机制，不替代新开局主线端到端验收。
  let state = createInitialState({
    seed: options.seed, pathId: world.pathId, daotuId: options.daotu,
    startNode: market.id, initial: world.initial, now: 0,
  });
  const checkpointQuests = world.quests.filter((quest) => quest.chapter !== undefined && quest.chapter <= 3
    && (quest.chapter < 3 || (quest.ring ?? 0) <= 2));
  const checkpointRng = new Rng(state.rng);
  for (const quest of checkpointQuests) {
    state.quests[quest.id] = { status: 'done', progress: {} };
    state = applyEffects(state, quest.rewards, checkpointRng, {
      grantItem: (current, id, amount, rng) => grantItems(current, world, id, amount, rng),
    }).state;
  }
  state = { ...state, rng: checkpointRng.snapshot() };
  const checkpointIncome = checkpointQuests.flatMap((quest) => quest.rewards).reduce(
    (total, effect) => total + (effect.target === 'g.attrs.lingshi' && effect.op === 'add'
      && typeof effect.value === 'number' ? effect.value : 0), 0,
  );
  const openingLingshi = state.attrs.lingshi;
  let spent = 0;
  let earned = 0;
  let materialsBought = 0;
  let materialsHarvested = 0;
  let materialsConsumed = 0;
  let attempts = 0;
  let successes = 0;
  let sold = 0;
  let used = 0;
  let medicineBenefit = 0;
  let danduAdded = 0;
  let peakDandu = 0;
  let chanceTotal = 0;
  let toolDay: number | null = null;
  let manualDay: number | null = null;
  let blocked: string | null = null;
  const count = (id: string) => state.inventory.filter((item) => item.defId === id).length;
  const rows = shopRows(state, world, market.id);
  const furnace = rows.find((row) => row.itemId === 'item_alchemy_furnace');
  const manual = rows.find((row) => world.items[row.itemId]?.technique);
  if (!furnace || !manual) throw new Error('经济切片缺少丹炉或功法书货架');

  const buy = (index: number): boolean => {
    const result = buyItem(state, world, market.id, index);
    if (!result.ok) return false;
    spent += result.price;
    state = result.state;
    return true;
  };
  const wait = (days: number) => {
    const rng = new Rng(state.rng);
    const outcome = advance(state, world, days, [], 0, rng, { eventChance: 0 });
    if (outcome.pending) throw new Error('受控经济切片意外遇到待决事件');
    state = { ...outcome.state, rng: rng.snapshot() };
  };
  const recover = (qili: number) => {
    if (state.attrs.qili < qili) wait(60);
  };
  const sync = () => {
    const result = syncQuests(state, world.quests, { kind: 'none' }, world);
    earned += result.state.attrs.lingshi - state.attrs.lingshi;
    state = result.state;
  };

  if (buy(furnace.index)) toolDay = state.day;
  else blocked = '丹炉不可负担';
  sync();
  if (!ownedFacilities(state, world).has('alchemy')) blocked = '缺少炼丹工具';

  for (let cycle = 0; cycle < options.cycles && !blocked; cycle++) {
    if (options.source === 'farm') {
      state = { ...state, location: field.id };
      for (let plot = 0; plot < state.plots.length; plot++) {
        recover(2);
        const planted = plant(state, world, crop.id);
        if (!planted.ok) throw new Error(`播种失败 ${planted.reason}`);
        state = planted.state;
      }
      wait(crop.growDays);
      for (let plot = 0; plot < state.plots.length; plot++) {
        const harvested = harvest(state, world, plot);
        if (!harvested.ok) throw new Error(`收获失败 ${harvested.reason}`);
        materialsHarvested += harvested.items.length;
        state = harvested.state;
      }
    } else {
      const needed = recipe.inputs.reduce((sum, input) => sum + input.count, 0);
      state = { ...state, location: market.id };
      for (const input of recipe.inputs) {
        const row = rows.find((entry) => entry.itemId === input.itemId);
        if (!row) throw new Error(`材料无货架 ${input.itemId}`);
        if (state.attrs.lingshi < row.price * input.count) { blocked = '采购材料不可负担'; break; }
        for (let i = 0; i < input.count; i++) {
          if (!buy(row.index)) throw new Error('材料购买失败');
          materialsBought++;
        }
      }
      if (blocked || needed === 0) break;
    }

    while (recipe.inputs.every((input) => count(input.itemId) >= input.count)) {
      recover(recipe.qili);
      chanceTotal += craftChance(state, world, recipe, options.heat);
      const crafted = craft(state, world, recipe.id, options.heat);
      if (!crafted.ok) throw new Error(`炼丹失败 ${crafted.reason}`);
      attempts++;
      materialsConsumed += recipe.inputs.reduce((sum, input) => sum + input.count, 0);
      state = crafted.state;
      peakDandu = Math.max(peakDandu, state.dandu);
      if (crafted.success && crafted.item) {
        successes++;
        const synced = syncQuests(state, world.quests, { kind: 'craft', item: crafted.item.defId }, world);
        earned += synced.state.attrs.lingshi - state.attrs.lingshi;
        state = synced.state;
        if (options.disposition === 'sell') {
          state = { ...state, location: market.id };
          const result = sellItem(state, world, market.id, crafted.item.uid);
          if (!result.ok) throw new Error(`出售失败 ${result.reason}`);
          earned += result.price;
          sold++;
          state = result.state;
        } else {
          const rng = new Rng(state.rng);
          const before = state;
          const result = useItem(state, world, crafted.item.uid, rng);
          if (!result.ok) throw new Error(`服丹失败 ${result.reason}`);
          used++;
          medicineBenefit += result.state.xiuwei - before.xiuwei;
          danduAdded += result.state.dandu - before.dandu;
          state = { ...result.state, rng: rng.snapshot() };
          peakDandu = Math.max(peakDandu, state.dandu);
        }
      }
      if (options.source === 'buy') break;
    }
    sync();
    if (manualDay === null && state.attrs.lingshi >= manual.price) {
      state = { ...state, location: market.id };
      if (!buy(manual.index)) throw new Error('功法书购买失败');
      manualDay = state.day;
      const book = state.inventory.find((item) => item.defId === manual.itemId);
      if (!book) throw new Error('功法书缺失');
      recover(4);
      const learned = learnTechnique(state, world, book.uid);
      if (!learned.ok) throw new Error(`研读失败 ${learned.reason}`);
      state = learned.state;
    }
  }
  const inventory: Record<string, number> = {};
  for (const item of state.inventory) inventory[item.defId] = (inventory[item.defId] ?? 0) + 1;
  return {
    ...options, checkpoint: '第三章第二环奖励后起步，后续任务正常同步，无旅行、随机事件、对话及故人变化',
    checkpointIncome, openingLingshi, spent, earned, finalLingshi: state.attrs.lingshi,
    netLingshi: state.attrs.lingshi - openingLingshi,
    materialsBought, materialsHarvested, materialsConsumed,
    materialsRemaining: count(crop.output), attempts, successes,
    successRate: attempts ? successes / attempts : 0,
    meanChance: attempts ? chanceTotal / attempts : 0,
    sold, used, medicineBenefit, danduAdded, peakDandu, finalDandu: state.dandu,
    toolDay, manualDay, days: state.day, learned: state.techniques, blocked,
    inventory,
  };
}

/** 本地循环审计（Task 12）：按冷却计算重复委托的灵石日上限，不扣旅行 / 交谈耗时，用作乐观上限 */
export interface LocalLoopCommissionAudit {
  id: string;
  faction: string;
  title: string;
  repeatable: boolean;
  cooldownDays: number;
  lingshi: number;
  lingshiPerDay: number;
  /** 至少包含一步需要玩家实际操作的步骤（交谈 / 异点抵达 / 收集 / 炼丹 / 事件） */
  needsAction: boolean;
}

export interface LocalLoopAudit {
  pathId: string;
  commissionCount: number;
  repeatableCount: number;
  onceCount: number;
  upperLingshiPerDay: number;
  /** 空任务即可完成（或仅需可预设的 flag / realm / 同点 reach）的委托 id */
  zeroAction: string[];
  /** 可重复但冷却 <= 0 的委托 id（可能无限刷新） */
  zeroCooldownRepeatable: string[];
  commissions: LocalLoopCommissionAudit[];
}

function lingshiReward(def: World['loops']['commissions'][number]): number {
  return def.rewards.reduce((total, effect) => {
    if (effect.target !== 'g.attrs.lingshi' || effect.op !== 'add' || typeof effect.value !== 'number') return total;
    return total + effect.value;
  }, 0);
}

function needsPlayerAction(def: World['loops']['commissions'][number]): boolean {
  return def.tasks.some((task) => {
    if (task.type === 'talk' || task.type === 'event' || task.type === 'craft' || task.type === 'collect') return true;
    if (task.type === 'reach') return task.node !== def.node;
    return false;
  });
}

/** 六图本地循环经济上限审计：不改变世界，可被测试与 `balance audit` 复用 */
export function auditLocalLoops(world: World): LocalLoopAudit {
  const commissions = world.loops.commissions.map((def) => {
    const repeatable = !def.once;
    const cooldownDays = def.cooldownDays ?? 0;
    const lingshi = lingshiReward(def);
    const lingshiPerDay = repeatable && cooldownDays > 0 ? lingshi / cooldownDays : 0;
    return {
      id: def.id,
      faction: def.faction,
      title: def.title,
      repeatable,
      cooldownDays,
      lingshi,
      lingshiPerDay,
      needsAction: needsPlayerAction(def),
    };
  });
  const upperLingshiPerDay = commissions.reduce((total, row) => total + row.lingshiPerDay, 0);
  return {
    pathId: world.pathId,
    commissionCount: commissions.length,
    repeatableCount: commissions.filter((row) => row.repeatable).length,
    onceCount: commissions.filter((row) => !row.repeatable).length,
    upperLingshiPerDay,
    zeroAction: commissions.filter((row) => !row.needsAction).map((row) => row.id),
    zeroCooldownRepeatable: commissions
      .filter((row) => row.repeatable && row.cooldownDays <= 0)
      .map((row) => row.id),
    commissions,
  };
}

export interface ArtifactMarginRow {
  recipeId: string;
  output: string;
  outputName: string;
  kind: string;
  materialCost: number | null;
  sellLower: number;
  sellImmortal: number;
  maxMargin: number | null;
  profitable: boolean;
}

function cheapestShopPrice(world: World, itemId: string, depth = 0): number | null {
  let best: number | null = null;
  for (const node of Object.values(world.map.nodes)) {
    for (const entry of node.shop ?? []) {
      if (entry.itemId === itemId && (best === null || entry.price < best)) best = entry.price;
    }
  }
  if (best !== null) return best;
  if (depth > 6) return null;
  const recipe = world.recipes.find((entry) => entry.output === itemId);
  if (!recipe) return null;
  let total = 0;
  for (const input of recipe.inputs) {
    const cost = cheapestShopPrice(world, input.itemId, depth + 1);
    if (cost === null) return null;
    total += cost * input.count;
  }
  return total;
}

/** 构筑 / 锻造经济审计：按最高品质回收价对比最便宜材料成本，确认买入炼器再卖出不产生正套利 */
export function auditArtifactMarket(world: World): ArtifactMarginRow[] {
  return world.recipes
    .filter((recipe) => recipe.artId === 'forging')
    .map((recipe) => {
      const outputDef = world.items[recipe.output];
      const stockPrice = cheapestShopPrice(world, recipe.output);
      const materialCost = recipe.inputs.reduce((total, input) => {
        const price = cheapestShopPrice(world, input.itemId);
        return total + (price === null ? 0 : price * input.count);
      }, 0);
      const allPriced = recipe.inputs.every((input) => cheapestShopPrice(world, input.itemId) !== null);
      const sellLower = outputDef ? sellPrice(stockPrice ?? undefined, outputDef, 'lower') : 0;
      const sellImmortal = outputDef ? sellPrice(stockPrice ?? undefined, outputDef, 'immortal') : 0;
      const cost = allPriced ? materialCost : null;
      const maxMargin = cost === null ? null : sellImmortal - cost;
      return {
        recipeId: recipe.id,
        output: recipe.output,
        outputName: outputDef?.name ?? recipe.output,
        kind: outputDef?.kind ?? 'unknown',
        materialCost: cost,
        sellLower,
        sellImmortal,
        maxMargin,
        profitable: maxMargin !== null && maxMargin > 0,
      };
    });
}

export interface LegacyCapAudit {
  upgrades: number;
  maxStartLingshi: number;
  maxModifierByTarget: Record<string, number>;
  maxModifierTotal: number;
}

/** 轮回 meta 审计：满阶传承的总修正、新世初始灵石余荫 */
export function auditLegacyCaps(world: World): LegacyCapAudit {
  const maxModifierByTarget: Record<string, number> = {};
  let maxStartLingshi = 0;
  for (const upgrade of world.legacyUpgrades) {
    maxStartLingshi += upgrade.maxRank * (upgrade.startLingshi ?? 0);
    for (const modifier of upgrade.modifiers) {
      maxModifierByTarget[modifier.target] =
        (maxModifierByTarget[modifier.target] ?? 0) + modifier.value * upgrade.maxRank;
    }
  }
  return {
    upgrades: world.legacyUpgrades.length,
    maxStartLingshi,
    maxModifierByTarget,
    maxModifierTotal: Object.values(maxModifierByTarget).reduce((sum, value) => sum + value, 0),
  };
}
