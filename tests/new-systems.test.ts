import { describe, expect, it } from 'vitest';
import { PATHS, loadWorld } from '../src/content';
import { buyLegacyRank, legacyGain } from '../src/core/meta';
import { collectModifiers, createInstance, equipItem } from '../src/core/item';
import { reincarnate } from '../src/core/reincarnate';
import { createInitialState, type GameState } from '../src/core/state';
import { learnTechnique } from '../src/core/technique';
import type { World } from '../src/core/world';
import {
  auditArtifactMarket,
  auditLegacyCaps,
  auditLocalLoops,
  simulateEconomy,
} from '../tools/economy';

const world = loadWorld('sect');

function base(): GameState {
  return createInitialState({
    seed: 20261211,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: 'node_gate',
    knownNodes: ['node_market'],
    now: 0,
  });
}

function modifierSum(modifiers: readonly { target: 'cultivation' | 'breakthrough' | 'recovery' | 'yield'; value: number }[]) {
  const total: Record<'cultivation' | 'breakthrough' | 'recovery' | 'yield', number> = {
    cultivation: 0,
    breakthrough: 0,
    recovery: 0,
    yield: 0,
  };
  for (const modifier of modifiers) total[modifier.target] += modifier.value;
  return total;
}

describe('Task 12 六图本地循环经济上限审计', () => {
  const expectedUpper: Record<string, number> = {
    sect: 8.87,
    shijia: 11.19,
    yinshi: 15.41,
    sanxiu: 9.23,
    xiandao: 9.09,
    xingmo: 8.8,
  };

  it('六图乐观上限（奖励 ÷ 冷却，不计旅行与交谈）与内容审计一致且不超过 16 灵石/日', () => {
    for (const path of PATHS) {
      const mapWorld = loadWorld(path.id);
      const audit = auditLocalLoops(mapWorld);
      expect(audit.pathId).toBe(path.id);
      expect(audit.commissionCount, path.id).toBeGreaterThanOrEqual(5);
      expect(audit.repeatableCount, path.id).toBe(audit.commissionCount - 1);
      expect(audit.onceCount, path.id).toBe(1);
      expect(audit.upperLingshiPerDay, path.id).toBeCloseTo(expectedUpper[path.id] ?? -1, 2);
      expect(audit.upperLingshiPerDay, path.id).toBeLessThanOrEqual(16);
      expect(audit.zeroAction, path.id).toEqual([]);
      expect(audit.zeroCooldownRepeatable, path.id).toEqual([]);
    }
  });

  it('每条委托都需要实际玩家操作（交谈 / 异点抵达 / 收集 / 炼丹 / 事件），不存在零操作白拿', () => {
    for (const path of PATHS) {
      const mapWorld = loadWorld(path.id);
      for (const commission of mapWorld.loops.commissions) {
        const hasActionTask = commission.tasks.some((task) => {
          if (task.type === 'talk' || task.type === 'event' || task.type === 'craft' || task.type === 'collect') {
            return true;
          }
          return task.type === 'reach' && task.node !== commission.node;
        });
        expect(hasActionTask, `${path.id}/${commission.id}`).toBe(true);
      }
    }
  });
});

describe('Task 12 构筑与锻造经济审计', () => {
  it('全部锻造配方按最高品质回收价仍低于最便宜材料成本，不存在买入炼器再卖出的正套利', () => {
    const rows = auditArtifactMarket(world);
    expect(rows.length).toBeGreaterThanOrEqual(6);
    for (const row of rows) {
      expect(row.materialCost, row.recipeId).not.toBeNull();
      expect(row.kind, row.recipeId).not.toBe('unknown');
      expect(row.profitable, `${row.recipeId} 材料 ${row.materialCost} / 回收上限 ${row.sellImmortal}`).toBe(false);
      expect(row.maxMargin ?? 0, row.recipeId).toBeLessThan(0);
      expect(row.sellImmortal, row.recipeId).toBeGreaterThanOrEqual(row.sellLower);
    }
    const artifacts = rows.filter((row) => row.kind === 'artifact');
    expect(artifacts.map((row) => row.output).sort()).toEqual(['item_lingxi_pearl', 'item_zhenyue_bell']);
  });

  it('真实构筑组合：双槽装备 + 词条 + 主动功法修正正确叠加进 collectModifiers', () => {
    let state = base();
    const before = collectModifiers(state, world);

    const weapon = createInstance(state, 'item_qingfeng_sword', 'upper', [{ id: 'af_temper', tier: 1 }]);
    state = weapon.state;
    const equippedWeapon = equipItem(state, world.items, weapon.item.uid);
    expect(equippedWeapon.ok).toBe(true);
    if (!equippedWeapon.ok) return;
    state = equippedWeapon.state;

    const artifact = createInstance(state, 'item_lingxi_pearl', 'upper', [
      { id: 'af_echo', tier: 1 },
      { id: 'af_ward', tier: 1 },
    ]);
    state = artifact.state;
    const equippedArtifact = equipItem(state, world.items, artifact.item.uid);
    expect(equippedArtifact.ok).toBe(true);
    if (!equippedArtifact.ok) return;
    state = equippedArtifact.state;

    const affixModifiers = [
      ...(world.affixes.find((affix) => affix.id === 'af_temper')?.tiers.find((tier) => tier.tier === 1)?.modifiers ?? []),
      ...(world.affixes.find((affix) => affix.id === 'af_echo')?.tiers.find((tier) => tier.tier === 1)?.modifiers ?? []),
      ...(world.affixes.find((affix) => affix.id === 'af_ward')?.tiers.find((tier) => tier.tier === 1)?.modifiers ?? []),
    ];
    const expected =
      modifierSum([
        ...(world.items.item_qingfeng_sword?.equipModifiers ?? []),
        ...(world.items.item_lingxi_pearl?.equipModifiers ?? []),
        ...affixModifiers,
      ]);
    const equipped = collectModifiers(state, world);
    for (const target of ['cultivation', 'breakthrough', 'recovery', 'yield'] as const) {
      expect(equipped[target] - before[target], `装备与词条 ${target}`).toBeCloseTo(expected[target], 6);
    }

    const manual = createInstance(state, 'item_manual_sword_heart', 'lower', []);
    state = manual.state;
    const learned = learnTechnique(state, world, manual.item.uid);
    expect(learned.ok).toBe(true);
    if (!learned.ok) return;
    expect(learned.state.techniques).toContain('tech_sword_heart');
    const technique = world.techniques.find((def) => def.id === 'tech_sword_heart');
    expect(technique?.active).toBeDefined();
    const withTechnique = collectModifiers(learned.state, world);
    const techniqueExpected = modifierSum(technique?.modifiers ?? []);
    for (const target of ['cultivation', 'breakthrough', 'recovery', 'yield'] as const) {
      expect(withTechnique[target] - equipped[target], `功法修正 ${target}`).toBeCloseTo(techniqueExpected[target], 6);
    }
  });
});

describe('Task 12 轮回 meta 上限与多世累计', () => {
  it('满阶传承总修正与新世初始灵石余荫在安全上限内', () => {
    const caps = auditLegacyCaps(world);
    expect(caps.upgrades).toBe(5);
    expect(caps.maxModifierTotal).toBeCloseTo(0.15, 6);
    expect(caps.maxModifierByTarget.cultivation).toBeCloseTo(0.06, 6);
    expect(caps.maxModifierByTarget.breakthrough).toBeCloseTo(0.03, 6);
    expect(caps.maxModifierByTarget.recovery).toBeCloseTo(0.03, 6);
    expect(caps.maxModifierByTarget.yield).toBeCloseTo(0.03, 6);
    expect(Object.keys(caps.maxModifierByTarget).sort()).toEqual(['breakthrough', 'cultivation', 'recovery', 'yield']);
    expect(caps.maxStartLingshi).toBe(39);
  });

  it('多世累计道韵并购买传承：跨世保留且新世初始灵石与修正生效', () => {
    const metaWorld: World = {
      ...world,
      legacyUpgrades: world.legacyUpgrades,
    };
    const upgrade = metaWorld.legacyUpgrades
      .filter((def) => def.maxRank >= 1)
      .sort((a, b) => (a.cost[0] ?? 0) - (b.cost[0] ?? 0))[0]!;

    let state = base();
    state = {
      ...state,
      realm: 12,
      day: 1200,
      origin: 3,
      attrs: { ...state.attrs, lingshi: 100 },
    };
    const firstGain = legacyGain(state);
    const firstLife = reincarnate(state, metaWorld, '坐化', 1);
    expect(firstLife.ok).toBe(true);
    if (!firstLife.ok) return;
    expect(firstLife.state.legacy).toBe(firstGain);
    expect(firstLife.state.life).toBe(2);

    /** 同名升级若为 cultivation/等等价修正或带 startLingshi；用实际内容第一项确认扣费与阶数 */
    let purchased = firstLife.state;
    let spent = 0;
    let ranks = 0;
    while (spent + (upgrade.cost[ranks] ?? Infinity) <= purchased.legacy && ranks < upgrade.maxRank) {
      const result = buyLegacyRank(purchased, metaWorld, upgrade.id);
      expect(result.ok).toBe(true);
      if (!result.ok) break;
      purchased = result.state;
      spent += result.cost;
      ranks += 1;
    }
    expect(ranks).toBeGreaterThan(0);
    expect(purchased.legacyRanks[upgrade.id]).toBe(ranks);
    expect(purchased.legacy).toBe(firstLife.state.legacy - spent);

    /** 第二世结束再转世：道韵继续累计、已购阶数保留、新世初始灵石带余荫 */
    const second = reincarnate({ ...purchased, realm: 4, day: 600 }, metaWorld, '坐化', 2);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.state.life).toBe(3);
    expect(second.state.legacyRanks[upgrade.id]).toBe(ranks);
    expect(second.state.legacy).toBe(purchased.legacy + legacyGain({ ...purchased, realm: 4, day: 600 }));
    const startBonus = ranks * (upgrade.startLingshi ?? 0);
    expect(second.state.attrs.lingshi).toBe(
      createInitialState({
        seed: 20261211,
        pathId: 'sect',
        daotuId: 'lianqi',
        startNode: 'node_gate',
        knownNodes: ['node_market'],
        now: 0,
      }).attrs.lingshi + startBonus,
    );
  });
});

describe('Task 12 新道途经济切片覆盖', () => {
  it('qihun / xianfa 同样满足收支守恒与成功率边界，模拟可复现', () => {
    for (const daotu of ['qihun', 'xianfa']) {
      const options = {
        seed: 20261211,
        daotu,
        heat: 'zhong' as const,
        source: 'farm' as const,
        disposition: 'sell' as const,
        cycles: 6,
      };
      const report = simulateEconomy(world, options);
      expect(report, daotu).toEqual(simulateEconomy(world, options));
      expect(report.finalLingshi).toBe(report.openingLingshi + report.earned - report.spent);
      expect(report.successes).toBeLessThanOrEqual(report.attempts);
      expect(report.attempts).toBeGreaterThan(0);
      expect(report.days).toBeGreaterThan(0);
      expect(report.meanChance).toBeGreaterThanOrEqual(0.05);
      expect(report.meanChance).toBeLessThanOrEqual(0.95);
    }
  });
});
