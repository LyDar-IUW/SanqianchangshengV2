import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { availableClues, surveyClue } from '../src/core/clues';
import { auditWorld } from '../src/core/homogenization';
import {
  EXPEDITION_AFFIX_IDS,
  descendExpedition,
  enterExpedition,
  exploreExpeditionNode,
  extractExpedition,
} from '../src/core/expedition';
import { isEventAvailable } from '../src/core/event';
import { questTasks } from '../src/core/quest';
import { Rng } from '../src/core/rng';
import { advance, resolvePending, restorePending, type PendingEvent } from '../src/core/sim';
import { createInitialState, type GameState } from '../src/core/state';
import { tideInfo } from '../src/core/tide';
import type { World } from '../src/core/world';

const world = loadWorld('xiandao');

function freshState(): GameState {
  return createInitialState({
    seed: 2027,
    pathId: 'xiandao',
    daotuId: 'lianqi',
    startNode: world.startNode,
    now: 0,
  });
}

function settleChain(state: GameState, worldArg: World, first: PendingEvent): { state: GameState; lastNext: string | null } {
  let currentState = state;
  let pending: PendingEvent | null = first;
  for (let guard = 0; guard < 60 && pending; guard += 1) {
    const idx = pending.def.choices.findIndex((c) => c.next);
    const choiceIndex = idx >= 0 ? idx : 0;
    const res = resolvePending(currentState, worldArg, pending, choiceIndex);
    currentState = res.state;
    if (res.conflict?.outcome === 'continue') {
      pending = res.pending ?? restorePending(currentState, worldArg);
      continue;
    }
    if (res.chainedNext) {
      pending = res.chainedNext;
    } else {
      pending = res.pending ?? restorePending(currentState, worldArg);
    }
  }
  return { state: currentState, lastNext: pending?.def.id ?? null };
}

describe('第二阶段 Task 10.2：沧溟样板真实内容断言（潮汐 / 线索 / 链 / 秘境 / 个人弧）', () => {
  it('潮汐与航线：地图 tide 周期 20 且存在受潮位影响的事件内容', () => {
    expect(world.tide?.periodDays).toBe(60);
    // 按界面「第 N 日」（day+1）：第 1–30 日涨潮（day 0..29）、第 31–60 日退潮（day 30..59）
    expect(tideInfo({ day: 0 }, world)).toEqual({ value: 1, label: '涨潮', daysToSwitch: 30 });
    expect(tideInfo({ day: 29 }, world)).toEqual({ value: 1, label: '涨潮', daysToSwitch: 1 });
    expect(tideInfo({ day: 30 }, world)).toEqual({ value: 0, label: '退潮', daysToSwitch: 30 });
    expect(tideInfo({ day: 59 }, world)).toEqual({ value: 0, label: '退潮', daysToSwitch: 1 });

    const TIDE_VAR = /(?:^|[^\w.])tide\s*[=!<>]/;
    const tideEvents = world.events.filter(
      (e) => TIDE_VAR.test(e.cond ?? '') || e.choices.some((c) => TIDE_VAR.test(c.cond ?? '')),
    );
    expect(tideEvents.length).toBeGreaterThanOrEqual(1);

    // 在自身 cond 直接引用独立变量 tide 的事件上验证可用性随潮位切换
    const condTideEvent = world.events.find((e) => TIDE_VAR.test(e.cond ?? ''));
    if (condTideEvent) {
      const flags: Record<string, number> = {};
      for (const m of (condTideEvent.cond ?? '').matchAll(/flag\.([A-Za-z0-9_]+)\s*==\s*1/g)) {
        flags[m[1]!] = 1;
      }
      const base: GameState = { ...freshState(), day: 5, flags };
      const flood = isEventAvailable(base, condTideEvent, 60);
      const ebb = isEventAvailable({ ...base, day: 35 }, condTideEvent, 60);
      expect(flood).not.toBe(ebb);
    }
  });

  it('探索线索：沧溟线索 ≥8 条且 known/deep 兼有，按条件出现后堪舆推进并不可重复', () => {
    const clues = world.clues ?? [];
    expect(clues.length).toBeGreaterThanOrEqual(8);
    expect(new Set(clues.map((c) => c.id)).size).toBe(clues.length);
    const grants = new Set(clues.map((c) => c.grantExplore));
    expect(grants.has('known')).toBe(true);
    expect(grants.has('deep')).toBe(true);

    const knownClue = clues.find((c) => c.grantExplore === 'known')!;
    const deepClue = clues.find((c) => c.grantExplore === 'deep')!;

    // 用真实任务完成状态满足 cond（提取 cond 中 quest.<id> 前置任务，在夹具中置为完成）
    const unlockCond = (cond: string | undefined, state: GameState): GameState => {
      if (!cond) return state;
      const matches = [...cond.matchAll(/quest\.([A-Za-z0-9_]+)/g)];
      const quests = { ...state.quests };
      for (const m of matches) {
        const qid = m[1]!;
        quests[qid] = { status: 'done', progress: {} };
      }
      return { ...state, quests };
    };

    let s = unlockCond(knownClue.cond, freshState());
    s = { ...s, attrs: { ...s.attrs, qili: s.attrs.qiliMax } };
    expect(availableClues(s, world).some((i) => i.clue.id === knownClue.id && i.canSurvey)).toBe(true);
    const rKnown = surveyClue(s, world, knownClue.id);
    expect(rKnown.ok).toBe(true);
    expect(['known', 'explored', 'deep']).toContain(rKnown.state.nodes[knownClue.targetNode]?.explore);
    expect(availableClues(rKnown.state, world).some((i) => i.clue.id === knownClue.id)).toBe(false);

    let sd = unlockCond(deepClue.cond, freshState());
    sd = { ...sd, attrs: { ...sd.attrs, qili: sd.attrs.qiliMax } };
    const rDeep = surveyClue(sd, world, deepClue.id);
    expect(rDeep.ok).toBe(true);
    expect(['explored', 'deep']).toContain(rDeep.state.nodes[deepClue.targetNode]?.explore);
  });

  it('多幕事件链：chainOnly ≥12，≥3 条链，含检定成败不同分支且失败可真实路由到 failureNext', () => {
    const chainOnly = world.events.filter((e) => e.chainOnly === true);
    expect(chainOnly.length).toBeGreaterThanOrEqual(12);

    const byId = new Map(world.events.map((e) => [e.id, e]));
    const roots = ['ev_cm_branch_guard_intro', 'ev_cm_branch_sail_intro', 'ev_cm_branch_abyss_intro'];
    for (const rootId of roots) {
      const root = world.events.find((e) => e.id === rootId)!;
      const firstNext = root.choices.find((c) => c.next)?.next;
      expect(firstNext, `${rootId} 应衔接 chainOnly 首幕`).toBeTruthy();

      // 沿 next 走到终点统计链长（chainOnly 幕数 ≥3）
      let cursor: string | undefined = firstNext;
      const visited: string[] = [];
      while (cursor && !visited.includes(cursor)) {
        visited.push(cursor);
        const def = byId.get(cursor)!;
        expect(def.chainOnly).toBe(true);
        cursor = def.choices.find((c) => c.next)?.next;
      }
      expect(visited.length, `${rootId} 链长度应 ≥3`).toBeGreaterThanOrEqual(3);
    }

    const branchChoice = chainOnly.find((e) => e.choices.some((c) => c.failureNext));
    expect(branchChoice, '应存在检定失败分流事件').toBeDefined();
    const choice = branchChoice!.choices.find((c) => c.failureNext)!;
    expect(choice.failureNext).not.toBe(choice.next);
    expect(byId.get(choice.failureNext!)?.chainOnly).toBe(true);
    expect(byId.get(choice.next!)?.chainOnly).toBe(true);

    // 用真实 resolvePending 跑多次直到抽到一次检定失败，验证链式跳转目标是 failureNext
    let sawFailureJump = false;
    for (let seed = 1; seed <= 200 && !sawFailureJump; seed += 1) {
      const state = freshState();
      const pending: PendingEvent = {
        def: branchChoice!,
        view: {
          id: branchChoice!.id,
          kind: branchChoice!.kind,
          title: branchChoice!.title,
          text: branchChoice!.text,
          choices: [],
        },
        remainingDays: 0,
        pools: branchChoice!.pools,
        cultivation: 0,
        eventChance: 0,
        minGap: 0,
        npcName: null,
        conflict: null,
      };
      const res = resolvePending(
        { ...state, rng: Rng.create(seed * 7919).snapshot() },
        world,
        pending,
        branchChoice!.choices.indexOf(choice),
      );
      if (res.check && !res.check.success) {
        expect(res.chainedNext?.def.id).toBe(choice.failureNext);
        sawFailureJump = true;
      }
    }
    expect(sawFailureJump, '应至少抽到一次检定失败样本').toBe(true);
  });

  it('远航秘境 2.0：3 层 4 词缀、专属池隔离、Boss 合规；真实探索两层并收帆撤离落袋', () => {
    const exps = world.expeditions ?? [];
    expect(exps.length).toBeGreaterThanOrEqual(1);
    const exp = exps[0]!;
    expect(exp.maxLayers).toBe(3);
    expect(exp.layers.length).toBe(3);
    expect(exp.affixes.length).toBeGreaterThanOrEqual(4);
    const affixIds = new Set(exp.affixes.map((a) => a.id));
    for (const id of EXPEDITION_AFFIX_IDS) expect(affixIds.has(id)).toBe(true);
    expect(Boolean(world.map.nodes[exp.entryNode])).toBe(true);

    for (const layer of exp.layers) {
      expect(layer.pools.length).toBeGreaterThan(0);
      for (const pool of layer.pools) {
        expect(pool.startsWith('cm_exp_')).toBe(true);
        expect(['explore', 'travel']).not.toContain(pool);
        const inPool = world.events.filter((e) => e.pools.includes(pool) && e.chainOnly !== true);
        expect(inPool.length, `秘境池 ${pool} 应有非链事件`).toBeGreaterThanOrEqual(1);
      }
      for (const itemId of layer.rewardPool) expect(Boolean(world.items[itemId])).toBe(true);
    }

    const boss = world.events.find((e) => e.id === exp.bossEventId)!;
    expect(boss?.kind).toBe('conflict');
    expect(boss?.choices.some((c) => c.retreat === true && !c.cond)).toBe(true);

    // 真实闭环：高仙力护体排除随机战败干扰，专注验证「岔路探索 → 深入 → 收帆撤离 stash 落袋」
    let state: GameState = {
      ...freshState(),
      location: exp.entryNode,
      quests: { q_main_cm_09: { status: 'done', progress: {} } },
      attrs: { ...freshState().attrs, xianliMax: 50000, xianli: 50000, qili: 500, qiliMax: 500 },
    };
    const entered = enterExpedition(state, world, exp.id);
    expect(entered.ok).toBe(true);
    state = entered.state;

    // 清完第 1 层岔路（遇到链事件时跟随多幕链收尾，由 core 自动标记 done 与入 stash）
    for (let guard = 0; guard < 30; guard += 1) {
      const run = state.expedition!;
      const nextIdx = run.nodes.findIndex((n) => !n.done);
      if (nextIdx === -1) break;
      const r = exploreExpeditionNode(state, world, nextIdx);
      expect(r.ok).toBe(true);
      if (r.pending) {
        state = settleChain(r.state, world, r.pending).state;
      } else {
        state = r.state;
      }
    }
    expect(state.expedition?.nodes.every((n) => n.done)).toBe(true);
    const stashAfterL1 = state.expedition!.stash.reduce((sum, i) => sum + i.count, 0);
    expect(stashAfterL1).toBeGreaterThan(0);

    const desc = descendExpedition(state, world);
    expect(desc.ok).toBe(true);
    state = desc.state;
    expect(state.expedition?.layer).toBe(2);

    // 第 2 层再探索 1 个岔路
    const r2 = exploreExpeditionNode(state, world, 0);
    expect(r2.ok).toBe(true);
    state = r2.pending ? settleChain(r2.state, world, r2.pending).state : r2.state;

    const runBeforeExtract = state.expedition!;
    const totalStash = runBeforeExtract.stash.reduce((sum, i) => sum + i.count, 0);
    expect(totalStash).toBeGreaterThan(stashAfterL1);
    const bagBefore = new Map<string, number>();
    for (const item of state.inventory) bagBefore.set(item.defId, (bagBefore.get(item.defId) ?? 0) + 1);

    const ext = extractExpedition(state, world);
    expect(ext.ok).toBe(true);
    expect(ext.state.expedition).toBeNull();
    expect(ext.state.location).toBe(exp.entryNode);
    for (const item of runBeforeExtract.stash) {
      const gained =
        ext.state.inventory.filter((i) => i.defId === item.defId).length - (bagBefore.get(item.defId) ?? 0);
      expect(gained).toBe(item.count);
    }
  });

  it('NPC 个人弧：≥6 位核心 NPC 各有真实多段递进事件链（含 ≥2 张 chainOnly 与 ≥3 事件连通路径）', () => {
    const row = auditWorld(world);
    const qualified = row.npcArcs.filter((arc) => arc.arcSegments >= 3);
    expect(qualified.length).toBeGreaterThanOrEqual(6);

    const arcIds = new Set(world.events.filter((e) => e.chainOnly).map((e) => e.id));
    for (const arc of qualified.slice(0, 6)) {
      const chainCount = arc.arcEventIds.filter((id) => arcIds.has(id)).length;
      expect(chainCount, `${arc.npcName} 个人弧应含 ≥2 张 chainOnly 幕`).toBeGreaterThanOrEqual(2);

      // 在归属事件集合内验证存在长度 ≥3 的有向跳转路径（递进链而非无序堆叠）
      const inArc = new Set(arc.arcEventIds);
      const byId = new Map(world.events.filter((e) => inArc.has(e.id)).map((e) => [e.id, e]));
      let longest = 0;
      const dfs = (id: string, seen: string[]): void => {
        longest = Math.max(longest, seen.length);
        const def = byId.get(id);
        for (const c of def?.choices ?? []) {
          const nxt = c.failureNext ?? c.next;
          if (nxt && inArc.has(nxt) && !seen.includes(nxt)) dfs(nxt, [...seen, nxt]);
        }
      };
      for (const id of inArc) dfs(id, [id]);
      expect(longest, `${arc.npcName} 个人弧应有 ≥3 段递进路径`).toBeGreaterThanOrEqual(3);
    }
  });

  it('新三派分支与支线任务步骤：纯 reach+collect 占比 ≤45%，任务 event 目标全部非 chainOnly', () => {
    const newQuests = world.quests.filter((q) => q.id.startsWith('q_cm2_'));
    expect(newQuests.length).toBeGreaterThanOrEqual(18);
    let total = 0;
    let reachCollect = 0;
    for (const q of newQuests) {
      for (const t of questTasks(q)) {
        total += 1;
        if (t.type === 'reach' || t.type === 'collect') reachCollect += 1;
        if (t.type === 'event') {
          const target = world.events.find((e) => e.id === t.event);
          expect(target?.chainOnly).not.toBe(true);
        }
      }
    }
    expect(reachCollect / total).toBeLessThanOrEqual(0.45);
  });
});
