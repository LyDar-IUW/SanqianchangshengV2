import { describe, expect, it } from 'vitest';
import { PATHS, loadWorld } from '../src/content';
import { GameStateSchema } from '../src/core/state';
import { createInitialState } from '../src/core/state';
import { decodeSave, encodeSave } from '../src/core/save';
import { buyItem, sellItem, shopRows } from '../src/core/shop';
import { learnTechnique } from '../src/core/technique';
import { simulateEconomy, type EconomyOptions } from '../tools/economy';

const world = loadWorld('sect');
const options: EconomyOptions = {
  seed: 20261211, daotu: 'dandu', heat: 'wen', source: 'farm', disposition: 'sell', cycles: 20,
};

describe('受控炼丹经济切片', () => {
  it('固定种子和操作序列可复现', () => {
    expect(simulateEconomy(world, options)).toEqual(simulateEconomy(world, options));
  });

  it('检查点奖励来自实际内容，买炉后不产生隐含资金', () => {
    const report = simulateEconomy(world, options);
    expect(report.openingLingshi).toBe(170);
    expect(report.toolDay).toBe(0);
    expect(report.finalLingshi).toBe(report.openingLingshi + report.earned - report.spent);
    expect(report.spent).toBeGreaterThanOrEqual(120);
  });

  it('真实种植、炼丹、卖丹可积攒书钱并完成研读', () => {
    const report = simulateEconomy(world, options);
    expect(report.materialsHarvested).toBeGreaterThan(0);
    expect(report.materialsBought).toBe(0);
    expect(report.materialsHarvested).toBe(report.materialsConsumed + report.materialsRemaining);
    expect(report.materialsConsumed).toBe(report.attempts * 2);
    expect(report.sold).toBe(report.successes);
    expect(report.manualDay).not.toBeNull();
    expect(report.learned).toContain('tech_qi_flow');
    expect(report.blocked).toBeNull();
    expect(report.days).toBeGreaterThan(0);
  });

  it('炼丹任务发放灵石时也计入经济账本', () => {
    const rewardWorld = {
      ...world,
      quests: [...world.quests, {
        id: 'q_economy_craft', title: '试炼', summary: '试炼',
        tasks: [{ id: 'craft', type: 'craft' as const, item: 'item_qi_pill', count: 1, label: '成丹' }],
        rewards: [{ target: 'g.attrs.lingshi', op: 'add' as const, value: 17 }],
      }],
    };
    const baseline = simulateEconomy(world, { ...options, cycles: 1 });
    const report = simulateEconomy(rewardWorld, { ...options, cycles: 1 });
    expect(report.successes).toBeGreaterThan(0);
    expect(report.earned).toBe(baseline.earned + 17);
    expect(report.finalLingshi).toBe(report.openingLingshi + report.earned - report.spent);
  });

  it('买料炼丹不凭空补钱，资金耗尽时报告阻塞', () => {
    const report = simulateEconomy(world, { ...options, source: 'buy' });
    expect(report.materialsHarvested).toBe(0);
    expect(report.blocked).toBe('采购材料不可负担');
    expect(report.finalLingshi).toBeGreaterThanOrEqual(0);
    expect(report.finalLingshi).toBeLessThan(20);
    expect(report.manualDay).toBeNull();
    expect(report.finalLingshi).toBe(report.openingLingshi + report.earned - report.spent);
  });

  it('服丹实际消耗产出并记录修为收益、丹毒和药性递减', () => {
    const report = simulateEconomy(world, { ...options, disposition: 'use', cycles: 3 });
    expect(report.used).toBe(report.successes);
    expect(report.used).toBeGreaterThan(0);
    expect(report.sold).toBe(0);
    expect(report.medicineBenefit).toBeGreaterThan(0);
    expect(report.danduAdded).toBeGreaterThan(0);
    expect(report.peakDandu).toBeGreaterThan(0);
    expect(report.finalDandu).toBeGreaterThanOrEqual(0);
    expect(report.finalDandu).toBeLessThanOrEqual(100);
  });

  it('两道途和三火候的多种子报告收支守恒且成功率有效', () => {
    for (const daotu of ['lianqi', 'dandu']) {
      for (const heat of ['wen', 'zhong', 'wu'] as const) {
        for (const seed of [1, 977, 20261211]) {
          const report = simulateEconomy(world, { ...options, seed, daotu, heat, cycles: 3 });
          expect(report.finalLingshi).toBe(report.openingLingshi + report.earned - report.spent);
          expect(report.successes).toBeLessThanOrEqual(report.attempts);
          expect(report.meanChance).toBeGreaterThanOrEqual(0.05);
          expect(report.meanChance).toBeLessThanOrEqual(0.95);
        }
      }
    }
  });

  it('跨越红尘劫周期的受控模拟不会触发场外事件', () => {
    const report = simulateEconomy(world, { ...options, cycles: 100 });
    expect(report.days).toBeGreaterThan(3600);
    expect(report.blocked).toBeNull();
    expect(report.finalLingshi).toBe(report.openingLingshi + report.earned - report.spent);
  });

  it('模拟不修改共享世界内容', () => {
    const before = structuredClone(world);
    simulateEconomy(world, options);
    expect(world).toEqual(before);
  });

  it('所有货架买入再卖出不会增资，同一实例不能重复出售', () => {
    const state = createInitialState({
      seed: 1, pathId: world.pathId, daotuId: 'lianqi', startNode: 'node_market',
      initial: { lingshi: 1000 }, now: 0,
    });
    for (const row of shopRows(state, world, 'node_market')) {
      const bought = buyItem(state, world, 'node_market', row.index);
      expect(bought.ok).toBe(true);
      if (!bought.ok) throw new Error('购买失败');
      const item = bought.state.inventory[0];
      if (!item) throw new Error('实例缺失');
      const sold = sellItem(bought.state, world, 'node_market', item.uid);
      expect(sold.ok).toBe(true);
      if (!sold.ok) throw new Error('出售失败');
      expect(sold.state.attrs.lingshi).toBeLessThan(state.attrs.lingshi);
      expect(sellItem(sold.state, world, 'node_market', item.uid)).toEqual({ ok: false, reason: 'not-found' });
      expect(GameStateSchema.safeParse(sold.state).success).toBe(true);
    }
  });

  it('六图所有货架买入后再卖出都不增资', () => {
    for (const path of PATHS) {
      const mapWorld = loadWorld(path.id);
      for (const [nodeId, node] of Object.entries(mapWorld.map.nodes)) {
        for (let index = 0; index < (node.shop?.length ?? 0); index++) {
          const start = createInitialState({
            seed: 1, pathId: mapWorld.pathId, daotuId: 'lianqi', startNode: nodeId,
            initial: { lingshi: 2000 }, now: 0,
          });
          const bought = buyItem(start, mapWorld, nodeId, index);
          expect(bought.ok, `${path.id}/${nodeId}#${index}`).toBe(true);
          if (!bought.ok) continue;
          const item = bought.state.inventory[0];
          if (!item) throw new Error('实例缺失');
          const sold = sellItem(bought.state, mapWorld, nodeId, item.uid);
          expect(sold.ok, `${path.id}/${nodeId}#${index}`).toBe(true);
          if (!sold.ok) continue;
          expect(sold.state.attrs.lingshi, `${path.id}/${nodeId}#${index}`).toBeLessThan(start.attrs.lingshi);
        }
      }
    }
  });

  it('首本功法书在 365 日内可负担并研读，两道途均成立', () => {
    for (const daotu of ['lianqi', 'dandu']) {
      const report = simulateEconomy(world, { ...options, daotu });
      expect(report.manualDay, daotu).not.toBeNull();
      expect(report.manualDay ?? Infinity, daotu).toBeLessThanOrEqual(365);
      expect(report.blocked).toBeNull();
    }
  });

  it('模拟后的行囊库存与账本一致', () => {
    const report = simulateEconomy(world, options);
    expect(report.inventory.item_alchemy_furnace).toBe(1);
    expect(report.inventory.item_qi_grass ?? 0).toBe(report.materialsRemaining);
    expect(report.inventory.item_qi_pill ?? 0).toBe(0);
  });

  it('买卖与研读后的经济状态经存档往返保持一致', () => {
    const start = createInitialState({
      seed: 7, pathId: world.pathId, daotuId: 'dandu', startNode: 'node_market',
      initial: { lingshi: 400 }, now: 0,
    });
    const state = { ...start, attrs: { ...start.attrs, qili: start.attrs.qiliMax } };
    const rows = shopRows(state, world, 'node_market');
    const furnace = rows.find((row) => row.itemId === 'item_alchemy_furnace');
    const manual = rows.find((row) => row.itemId === 'item_manual_qi_flow');
    if (!furnace || !manual) throw new Error('货架缺少丹炉或功法书');

    const boughtFurnace = buyItem(state, world, 'node_market', furnace.index);
    expect(boughtFurnace.ok).toBe(true);
    if (!boughtFurnace.ok) return;
    const boughtManual = buyItem(boughtFurnace.state, world, 'node_market', manual.index);
    expect(boughtManual.ok).toBe(true);
    if (!boughtManual.ok) return;

    const book = boughtManual.state.inventory.find((item) => item.defId === 'item_manual_qi_flow');
    if (!book) throw new Error('功法书缺失');
    const learned = learnTechnique(boughtManual.state, world, book.uid);
    expect(learned.ok).toBe(true);
    if (!learned.ok) return;

    const decoded = decodeSave(encodeSave(learned.state, 5000));
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.state.attrs.lingshi).toBe(learned.state.attrs.lingshi);
    expect(decoded.state.inventory).toEqual(learned.state.inventory);
    expect(decoded.state.techniques).toEqual(['tech_qi_flow']);
    expect(GameStateSchema.safeParse(decoded.state).success).toBe(true);
  });
});
