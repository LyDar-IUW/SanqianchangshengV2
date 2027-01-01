import type { Effect } from './effects';
import type { EventDef } from './event';
import { questTasks, type QuestTask } from './quest';
import type { World } from './world';

export type TaskType = QuestTask['type'];

export const TASK_TYPES: readonly TaskType[] = [
  'reach',
  'event',
  'flag',
  'realm',
  'craft',
  'talk',
  'collect',
];

/** 沧溟样板达标阈值常量（Task 0 冻结；Wave 3 Task 11 审计门禁据此断言，基线轮不断言当前已达标） */
export const XIANDAO_SAMPLE_THRESHOLDS = {
  minEndings: 3,
  minNpcArcs: 6,
  minArcSegments: 3,
  maxPureExploreCollectShare: 0.45,
  minExpeditionAffixes: 4,
} as const;

export interface NpcArcDetail {
  npcId: string;
  npcName: string;
  /** 归属该 NPC 的个人弧事件总段数（去重事件数，含入口幕与各 chainOnly 幕，不含纯闲聊对话） */
  arcSegments: number;
  /** 归属该 NPC 的多幕连通分量的事件并集 */
  arcEventIds: string[];
}

export interface MapHomogenization {
  pathId: string;
  mapId: string;
  mapName: string;
  nodeCount: number;
  mainlineQuestCount: number;
  sideQuestCount: number;
  mainlineTaskTypes: Record<TaskType, number>;
  mainlineStepTotal: number;
  /** 主线纯探索/采集步骤（reach + collect）计数与占比 */
  mainlineReachCollectCount: number;
  mainlineReachCollectShare: number;
  /** 全部任务（主线+支线）reach + collect 步骤占比 */
  allQuestReachCollectShare: number;
  eventCount: number;
  conflictEventCount: number;
  nonChainEventCount: number;
  /** 非 chainOnly 事件中 ≤2 选项的事件占比 */
  le2ChoiceCount: number;
  le2ChoiceShare: number;
  chainOnlyCount: number;
  chainOnlyShare: number;
  eventChoiceTotal: number;
  eventToneChoiceCount: number;
  eventToneChoiceShare: number;
  dialogueCount: number;
  dialogueChoiceTotal: number;
  dialogueToneChoiceCount: number;
  dialogueToneChoiceShare: number;
  endingFlags: string[];
  endingFlagCount: number;
  npcArcs: NpcArcDetail[];
  /** 弧段数 ≥ minArcSegments 的 NPC 数量 */
  qualifiedNpcArcCount: number;
  mainlineSignatureRepeatRate: number;
  allQuestSignatureRepeatRate: number;
  /** 远航秘境 2.0 可用词缀去重数（当前旧版 4 点子图不计入） */
  expeditionAffixCount: number;
}

export interface CrossMapSignatureSummary {
  pathIds: string[];
  mainlineSignaturesByPath: Record<string, Set<string>>;
  allSignaturesByPath: Record<string, Set<string>>;
  mainlineRepeatByPath: Record<string, number>;
  allRepeatByPath: Record<string, number>;
  mainlineOverallRepeatRate: number;
  allOverallRepeatRate: number;
}

/** 结局 flag 判定：effect target 为 flag.<name>，且 <name> 含独立 end 段（如 cm_end_tide / end_a，避免命中 weekend 等） */
const END_FLAG_PATTERN = /(^|_)end([_0-9]|$)/;

function share(part: number, total: number): number {
  return total > 0 ? part / total : 0;
}

function choiceTargetFlag(effects: readonly Effect[] | undefined): string[] {
  const result: string[] = [];
  for (const effect of effects ?? []) {
    if (!effect.target.startsWith('flag.')) continue;
    const name = effect.target.slice(5);
    if (END_FLAG_PATTERN.test(name)) result.push(name);
  }
  return result;
}

function collectEndingFlags(world: World): string[] {
  const flags = new Set<string>();
  for (const event of world.events) {
    const effects: Effect[] = [
      ...(event.victory ?? []),
      ...(event.timeout ?? []),
      ...event.choices.flatMap((choice) => [
        ...(choice.cost ?? []),
        ...(choice.effects ?? []),
        ...(choice.success ?? []),
        ...(choice.failure ?? []),
      ]),
    ];
    for (const flag of choiceTargetFlag(effects)) flags.add(flag);
  }
  for (const quest of world.quests) {
    for (const flag of choiceTargetFlag(quest.rewards)) flags.add(flag);
  }
  return [...flags].sort();
}

interface ChainComponent {
  eventIds: Set<string>;
  chainOnlyCount: number;
  pools: Set<string>;
}

/** 沿 next / failureNext 边构建事件无向连通分量（仅保留含 ≥1 个 chainOnly 且 ≥2 个事件的多幕链） */
function collectChainComponents(events: readonly EventDef[]): ChainComponent[] {
  const ids = new Set(events.map((event) => event.id));
  const adjacency = new Map<string, Set<string>>();
  for (const event of events) {
    if (!adjacency.has(event.id)) adjacency.set(event.id, new Set());
  }
  for (const event of events) {
    for (const choice of event.choices) {
      for (const target of [choice.next, choice.failureNext]) {
        if (!target || !ids.has(target)) continue;
        adjacency.get(event.id)?.add(target);
        adjacency.get(target)?.add(event.id);
      }
    }
  }

  const visited = new Set<string>();
  const components: ChainComponent[] = [];
  for (const id of ids) {
    if (visited.has(id)) continue;
    const eventIds = new Set<string>([id]);
    visited.add(id);
    const stack = [id];
    while (stack.length > 0) {
      const current = stack.pop()!;
      for (const next of adjacency.get(current) ?? []) {
        if (visited.has(next)) continue;
        visited.add(next);
        eventIds.add(next);
        stack.push(next);
      }
    }
    const members = events.filter((event) => eventIds.has(event.id));
    const chainOnlyCount = members.filter((event) => event.chainOnly === true).length;
    if (chainOnlyCount === 0 || eventIds.size < 2) continue;
    components.push({
      eventIds,
      chainOnlyCount,
      pools: new Set(members.flatMap((event) => event.pools)),
    });
  }
  return components;
}

function npcShortTokens(npcs: readonly { id: string }[]): Map<string, string[]> {
  const tokenToNpcs = new Map<string, Set<string>>();
  for (const npc of npcs) {
    const parts = npc.id.replace(/^npc_/, '').split('_').filter((part) => part.length >= 3);
    for (const part of parts) {
      const set = tokenToNpcs.get(part) ?? new Set<string>();
      set.add(npc.id);
      tokenToNpcs.set(part, set);
    }
  }
  const result = new Map<string, string[]>();
  for (const [token, owners] of tokenToNpcs) {
    if (owners.size !== 1) continue;
    const owner = [...owners][0]!;
    result.set(owner, [...(result.get(owner) ?? []), token]);
  }
  return result;
}

function computeNpcArcs(world: World): NpcArcDetail[] {
  const components = collectChainComponents(world.events);
  const tokensByNpc = npcShortTokens(world.npcs);

  return world.npcs.map((npc) => {
    const arcEventIds = new Set<string>();
    const tokens = tokensByNpc.get(npc.id) ?? [];
    for (const component of components) {
      const members = world.events.filter((event) => component.eventIds.has(event.id));
      let matched = false;

      // 信号 1：显式弧池标签 arc:<npcId>（推荐内容侧使用，不受公共池密度约束）
      if (component.pools.has(`arc:${npc.id}`)) matched = true;

      // 信号 2：事件 id 含唯一 NPC 短 token，或正文/标题出现该 NPC 名称
      if (!matched) {
        matched = members.some(
          (event) =>
            tokens.some((token) => event.id.includes(token)) ||
            (npc.name.length >= 2 && (event.text.includes(npc.name) || event.title.includes(npc.name))),
        );
      }

      // 信号 3：同一任务同时以 event 步骤引用链内事件、以 talk 步骤指向该 NPC
      if (!matched) {
        matched = world.quests.some(
          (quest) =>
            questTasks(quest).some((task) => task.type === 'event' && task.event && component.eventIds.has(task.event)) &&
            questTasks(quest).some((task) => task.type === 'talk' && task.npc === npc.id),
        );
      }

      if (matched) {
        for (const id of component.eventIds) arcEventIds.add(id);
      }
    }
    return {
      npcId: npc.id,
      npcName: npc.name,
      arcSegments: arcEventIds.size,
      arcEventIds: [...arcEventIds].sort(),
    };
  });
}

export function taskTypeSignature(quest: Parameters<typeof questTasks>[0]): string {
  return questTasks(quest)
    .map((task) => task.type)
    .join('>');
}

/** 计算跨图步骤类型签名（去掉具体 id / 数值 / 物品 / NPC）的重复率 */
export function computeCrossMapSignatures(worlds: readonly World[]): CrossMapSignatureSummary {
  const pathIds = worlds.map((world) => world.pathId);
  const mainlineOwners = new Map<string, Set<string>>();
  const allOwners = new Map<string, Set<string>>();
  const mainlineSignaturesByPath: Record<string, Set<string>> = {};
  const allSignaturesByPath: Record<string, Set<string>> = {};

  for (const world of worlds) {
    const mainSet = new Set<string>();
    const allSet = new Set<string>();
    for (const quest of world.quests) {
      const sig = taskTypeSignature(quest);
      allSet.add(sig);
      const allSetOwners = allOwners.get(sig) ?? new Set<string>();
      allSetOwners.add(world.pathId);
      allOwners.set(sig, allSetOwners);
      if (quest.chapter !== undefined) {
        mainSet.add(sig);
        const mainSetOwners = mainlineOwners.get(sig) ?? new Set<string>();
        mainSetOwners.add(world.pathId);
        mainlineOwners.set(sig, mainSetOwners);
      }
    }
    mainlineSignaturesByPath[world.pathId] = mainSet;
    allSignaturesByPath[world.pathId] = allSet;
  }

  const repeatRate = (
    sigs: Set<string>,
    owners: Map<string, Set<string>>,
    self: string,
  ): number => {
    if (sigs.size === 0) return 0;
    let repeated = 0;
    for (const sig of sigs) {
      const set = owners.get(sig);
      if (set && [...set].some((id) => id !== self)) repeated += 1;
    }
    return repeated / sigs.size;
  };

  const mainlineRepeatByPath: Record<string, number> = {};
  const allRepeatByPath: Record<string, number> = {};
  for (const pathId of pathIds) {
    mainlineRepeatByPath[pathId] = repeatRate(mainlineSignaturesByPath[pathId]!, mainlineOwners, pathId);
    allRepeatByPath[pathId] = repeatRate(allSignaturesByPath[pathId]!, allOwners, pathId);
  }

  const overall = (owners: Map<string, Set<string>>, pick: (pathId: string) => Set<string>): number => {
    let total = 0;
    let repeated = 0;
    for (const pathId of pathIds) {
      const set = pick(pathId);
      total += set.size;
      for (const sig of set) {
        if ((owners.get(sig)?.size ?? 0) >= 2) repeated += 1;
      }
    }
    return share(repeated, total);
  };

  return {
    pathIds,
    mainlineSignaturesByPath,
    allSignaturesByPath,
    mainlineRepeatByPath,
    allRepeatByPath,
    mainlineOverallRepeatRate: overall(mainlineOwners, (id) => mainlineSignaturesByPath[id]!),
    allOverallRepeatRate: overall(allOwners, (id) => allSignaturesByPath[id]!),
  };
}

export function auditWorld(world: World, cross?: CrossMapSignatureSummary): MapHomogenization {
  const mainline = world.quests.filter((quest) => quest.chapter !== undefined);
  const mainlineTaskTypes: Record<TaskType, number> = {
    reach: 0,
    event: 0,
    flag: 0,
    realm: 0,
    craft: 0,
    talk: 0,
    collect: 0,
  };
  let mainlineStepTotal = 0;
  for (const quest of mainline) {
    for (const task of questTasks(quest)) {
      mainlineTaskTypes[task.type] += 1;
      mainlineStepTotal += 1;
    }
  }
  const mainlineReachCollect = mainlineTaskTypes.reach + mainlineTaskTypes.collect;

  let allSteps = 0;
  let allReachCollect = 0;
  for (const quest of world.quests) {
    for (const task of questTasks(quest)) {
      allSteps += 1;
      if (task.type === 'reach' || task.type === 'collect') allReachCollect += 1;
    }
  }

  const nonChain = world.events.filter((event) => event.chainOnly !== true);
  const le2ChoiceCount = nonChain.filter((event) => event.choices.length <= 2).length;
  const chainOnlyCount = world.events.length - nonChain.length;
  const eventChoices = world.events.flatMap((event) => event.choices);
  const eventToneChoiceCount = eventChoices.filter((choice) => choice.tone !== undefined).length;
  const dialogueChoices = world.dialogues.flatMap((dialogue) => dialogue.choices);
  const dialogueToneChoiceCount = dialogueChoices.filter((choice) => choice.tone !== undefined).length;

  const endingFlags = collectEndingFlags(world);
  const npcArcs = computeNpcArcs(world);
  const expeditionAffixIds = new Set((world.expeditions ?? []).flatMap((exp) => exp.affixes.map((a) => a.id)));

  return {
    pathId: world.pathId,
    mapId: world.realmId,
    mapName: world.realmName,
    nodeCount: Object.keys(world.map.nodes).length,
    mainlineQuestCount: mainline.length,
    sideQuestCount: world.quests.length - mainline.length,
    mainlineTaskTypes,
    mainlineStepTotal,
    mainlineReachCollectCount: mainlineReachCollect,
    mainlineReachCollectShare: share(mainlineReachCollect, mainlineStepTotal),
    allQuestReachCollectShare: share(allReachCollect, allSteps),
    eventCount: world.events.length,
    conflictEventCount: world.events.filter((event) => event.kind === 'conflict').length,
    nonChainEventCount: nonChain.length,
    le2ChoiceCount,
    le2ChoiceShare: share(le2ChoiceCount, nonChain.length),
    chainOnlyCount,
    chainOnlyShare: share(chainOnlyCount, world.events.length),
    eventChoiceTotal: eventChoices.length,
    eventToneChoiceCount,
    eventToneChoiceShare: share(eventToneChoiceCount, eventChoices.length),
    dialogueCount: world.dialogues.length,
    dialogueChoiceTotal: dialogueChoices.length,
    dialogueToneChoiceCount,
    dialogueToneChoiceShare: share(dialogueToneChoiceCount, dialogueChoices.length),
    endingFlags,
    endingFlagCount: endingFlags.length,
    npcArcs,
    qualifiedNpcArcCount: npcArcs.filter((arc) => arc.arcSegments >= XIANDAO_SAMPLE_THRESHOLDS.minArcSegments).length,
    mainlineSignatureRepeatRate: cross?.mainlineRepeatByPath[world.pathId] ?? 0,
    allQuestSignatureRepeatRate: cross?.allRepeatByPath[world.pathId] ?? 0,
    expeditionAffixCount: expeditionAffixIds.size,
  };
}

export function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

/** 渲染六图基线报告 Markdown（日期固定为 2027-01-01 基线口径，重复运行不产生时间戳抖动） */
export function renderBaselineMarkdown(
  rows: readonly MapHomogenization[],
  cross: CrossMapSignatureSummary,
): string {
  const sample = rows.find((row) => row.pathId === 'xiandao');
  const lines: string[] = [];
  lines.push('# 第二阶段 Task 0：六图同质化基线报告（2027-01-01）');
  lines.push('');
  lines.push('> 状态：**Wave 0 基线已测（存档 v24 / C-022 生效前内容快照）**。本报告只记录现状与沧溟改进目标对照，**不在本轮断言沧溟已达标**（达标断言属 Wave 3 Task 11）。');
  lines.push('> 复现方式：在仓库根目录执行 `npx vite-node tools/homogenization.ts`（纯函数实现位于 `src/core/homogenization.ts`）。');
  lines.push('');
  lines.push('## 1. 指标口径（全部可复算）');
  lines.push('');
  lines.push('- **主线 / 支线**：任务 `chapter` 有值为分章主线，否则为支线；统计 `questTasks` 展平后的步骤。');
  lines.push('- **步骤类型分布与纯探索/采集占比**：真实任务步骤类型为 `reach / event / flag / realm / craft / talk / collect` 七种。「纯探索/采集」口径 = `reach`（赶路抵达）+ `collect`（收集持有），另列全部任务口径供参考。');
  lines.push('- **≤2 选项事件占比**：非 `chainOnly` 事件（含普通事件与冲突事件）中 `choices.length <= 2` 的占比。');
  lines.push('- **带 `tone` 选项占比**：事件全部选项（与对话全部选项分开统计）中带非空 `tone` 的比例。');
  lines.push('- **`chainOnly` 占比**：`chainOnly === true` 的事件数占本图事件总数（`world.events`）的比例。');
  lines.push('- **结局 flag 数**：扫描事件选项 `cost/effects/success/failure`、事件 `victory/timeout` 与任务 `rewards` 中 `target = flag.<name>`，且 `<name>` 匹配 `(^|_)end([_0-9]|$)` 的去重 flag 数（覆盖约定命名 `flag.cm_end_*`，不误命中 `weekend` 等词）。');
  lines.push('- **NPC 个人弧（启发式归属口径，防闲聊对话凑数）**：先按 `choice.next` / `choice.failureNext` 求无向连通分量，仅保留含 ≥1 张 `chainOnly` 且 ≥2 个事件的「多幕链」；再将多幕链归属给满足以下任一信号的 NPC：① 分量内事件 `pools` 含显式标签 `arc:<npcId>`（推荐内容侧使用，专用标签不会被节点引用，不触发非引擎池 ≥3 计数）；② 事件 id 含该 NPC 唯一短 token（`npc.id` 去 `npc_` 后长度 ≥3 的字段，如 `keeper`、`diver`）或标题/正文含该 NPC 名称；③ 同一任务既有指向分量内事件的 `event` 步骤、又有指向该 NPC 的 `talk` 步骤。每位 NPC 的 `arcSegments` = 归属链分量去重事件总段数（含入口幕与各 chainOnly 幕，不计入普通对话卡）。**≥3 段的 NPC 记为 1 条达标个人弧**。');
  lines.push('- **跨图任务步骤类型签名重复率**：将任务步骤序列去掉 id/数值/物品/NPC 后只留类型序列（如 `reach>talk>collect`）作为签名；某签名在 ≥2 张仙途地图出现即算跨图重复。按「签名去重集合」计算每图重复率与六图整体重复率。');
  lines.push('- **远航秘境词缀**：统计 `expeditions.json` 中本图秘境 `affixes` 的去重词缀枚举 id 数；旧版 4 节点固定子图没有词缀机制，基线记为 0。');
  lines.push('');
  lines.push('## 2. 六图核心指标对比表');
  lines.push('');
  lines.push('| 指标 | ' + rows.map((row) => `${row.mapName}（${row.pathId}）`).join(' | ') + ' |');
  lines.push('|---|' + rows.map(() => '---:').join('|') + '|');
  const line = (label: string, pick: (row: MapHomogenization) => string | number) =>
    lines.push(`| ${label} | ` + rows.map((row) => String(pick(row))).join(' | ') + ' |');
  line('主图地点数', (r) => r.nodeCount);
  line('主线 / 支线任务数', (r) => `${r.mainlineQuestCount} / ${r.sideQuestCount}`);
  line('主线步骤类型分布（reach/event/flag/realm/craft/talk/collect）', (r) => {
    const t = r.mainlineTaskTypes;
    return `${t.reach}/${t.event}/${t.flag}/${t.realm}/${t.craft}/${t.talk}/${t.collect}（共${r.mainlineStepTotal}）`;
  });
  line('主线纯 reach+collect 占比', (r) => `${pct(r.mainlineReachCollectShare)}（${r.mainlineReachCollectCount}/${r.mainlineStepTotal}）`);
  line('全任务纯 reach+collect 占比', (r) => pct(r.allQuestReachCollectShare));
  line('事件总数（含冲突）', (r) => r.eventCount);
  line('非 chainOnly 事件数', (r) => r.nonChainEventCount);
  line('≤2 选项事件占比（非 chainOnly）', (r) => `${pct(r.le2ChoiceShare)}（${r.le2ChoiceCount}/${r.nonChainEventCount}）`);
  line('事件带 tone 选项占比', (r) => `${pct(r.eventToneChoiceShare)}（${r.eventToneChoiceCount}/${r.eventChoiceTotal}）`);
  line('对话带 tone 选项占比', (r) => `${pct(r.dialogueToneChoiceShare)}（${r.dialogueToneChoiceCount}/${r.dialogueChoiceTotal}）`);
  line('chainOnly 占比 / 数量', (r) => `${pct(r.chainOnlyShare)}（${r.chainOnlyCount}）`);
  line('结局 flag 标记数', (r) => r.endingFlagCount);
  line('达标 NPC 个人弧数（≥3 段）', (r) => r.qualifiedNpcArcCount);
  line('主线签名跨图重复率（去重签名）', (r) => pct(r.mainlineSignatureRepeatRate));
  line('全部任务签名跨图重复率（去重签名）', (r) => pct(r.allQuestSignatureRepeatRate));
  line('远航秘境词缀数', (r) => r.expeditionAffixCount);
  lines.push('');
  lines.push(`六图整体跨图签名重复率：主线 **${pct(cross.mainlineOverallRepeatRate)}**，全部任务 **${pct(cross.allOverallRepeatRate)}**。`);
  lines.push('');
  lines.push('## 3. 各图结局 flag 与个人弧明细');
  lines.push('');
  for (const row of rows) {
    lines.push(`### ${row.mapName}（${row.pathId}）`);
    lines.push(`- 结局 flag（${row.endingFlagCount}）：${row.endingFlags.length > 0 ? row.endingFlags.map((f) => `\`${f}\``).join('、') : '无'}`);
    const topArcs = [...row.npcArcs].sort((a, b) => b.arcSegments - a.arcSegments).slice(0, 4);
    lines.push(`- 个人弧段数前几位 NPC（启发式归属）：${topArcs.map((a) => `${a.npcName} ${a.arcSegments} 段`).join('；')}。`);
  }
  lines.push('');
  lines.push('## 4. 沧溟样板现状 vs Wave 3 达标阈值');
  lines.push('');
  lines.push('| 指标 | 沧溟当前基线 | 达标阈值（`XIANDAO_SAMPLE_THRESHOLDS`） | 差距 |');
  lines.push('|---|---:|---:|---|');
  if (sample) {
    const t = XIANDAO_SAMPLE_THRESHOLDS;
    lines.push(`| 结局 flag 数 | ${sample.endingFlagCount} | ≥ ${t.minEndings} | 需新增三派分歧结局各 1 个独立 \`flag.cm_end_*\` |`);
    lines.push(`| 达标 NPC 个人弧数 | ${sample.qualifiedNpcArcCount}（要求每位 ≥${t.minArcSegments} 段） | ≥ ${t.minNpcArcs} 位 | 需 ≥6 位核心 NPC 各完成 ≥3 段递进链 |`);
    lines.push(`| 主线纯 reach+collect 占比 | ${pct(sample.mainlineReachCollectShare)} | ≤ ${pct(t.maxPureExploreCollectShare)} | 新三派主线与支线新增步骤控制纯赶路/采集占比（Task 7.2 口径针对新增主线+支线步骤，门禁测试同时核对全图占比趋势） |`);
    lines.push(`| 远航秘境词缀数 | ${sample.expeditionAffixCount} | ≥ ${t.minExpeditionAffixes} | core 枚举已备 4 种（\`lowQi\`/\`yinSha\`/\`beastTide\`/\`richTide\`），待写 \`expeditions.json\` 引用 |`);
  }
  lines.push(`| （附加规模参考）chainOnly 链事件数 | ${sample?.chainOnlyCount ?? 0} | Task 7.3 要求 ≥12 张、≥3 条链 | 当前 0 张 |`);
  lines.push(`| （附加规模参考）线索 clues.json 条数 | ${sample ? '0（文件尚未创建）' : 0} | Task 7.3 要求 ≥8 条 | 待 C-022 生效广播后由 WorkBuddy 写入 |`);
  lines.push('');
  lines.push('## 5. 结论摘要');
  lines.push('');
  lines.push('- 六图骨架高度同构：主线章节/环结构一致，纯 `reach + collect` 与 `event` 短问答占主导，`chainOnly`、`tone`、独立结局 flag、远航词缀基线全部为 0。');
  lines.push('- 各图对话卡数量相近（每 NPC 约 3 条日常对话），但多为独立短对话而非跨幕递进事件链，因此启发式口径下多幕个人弧基线普遍偏低。');
  lines.push('- Wave 0 已冻结 schema、存档 v24 与阈值常量；后续差异化增量应以「多幕事件链 + 结局 flag + 线索堪舆 + 远航词缀 + NPC 个人弧」拉动指标，而非继续增加同质单幕事件。');
  lines.push('');
  return lines.join('\n');
}

/** Wave 0 基线快照中沧溟关键指标（来自 docs/reviews/第二阶段-同质化基线报告-2027-01-01.md，固定留存） */
export const WAVE0_CANGMING_SNAPSHOT = {
  mainlineReachCollectShare: 0.4,
  le2ChoiceShare: 0.681,
  endingFlagCount: 0,
  qualifiedNpcArcCount: 0,
  chainOnlyCount: 0,
  allQuestSignatureRepeatRate: 1,
  expeditionAffixCount: 0,
} as const;

/** Task 11 六图验收对比报告（保留 Wave 0 基线快照对照，不覆盖原基线报告） */
export function renderAcceptanceMarkdown(
  rows: readonly MapHomogenization[],
  cross: CrossMapSignatureSummary,
): string {
  const sample = rows.find((row) => row.pathId === 'xiandao');
  if (!sample) throw new Error('缺少沧溟（xiandao）审计数据');
  const t = XIANDAO_SAMPLE_THRESHOLDS;
  const others = rows.filter((row) => row.pathId !== 'xiandao');
  const minOtherSigRepeat = Math.min(...others.map((row) => row.allQuestSignatureRepeatRate));
  const checks: [string, boolean][] = [
    [`结局 flag ≥ ${t.minEndings}`, sample.endingFlagCount >= t.minEndings],
    [`达标 NPC 个人弧 ≥ ${t.minNpcArcs}（每位 ≥${t.minArcSegments} 段）`, sample.qualifiedNpcArcCount >= t.minNpcArcs],
    [`主线纯 reach+collect ≤ ${pct(t.maxPureExploreCollectShare)}`, sample.mainlineReachCollectShare <= t.maxPureExploreCollectShare],
    [`全任务纯 reach+collect ≤ ${pct(t.maxPureExploreCollectShare)}`, sample.allQuestReachCollectShare <= t.maxPureExploreCollectShare],
    [`远航秘境词缀 ≥ ${t.minExpeditionAffixes}`, sample.expeditionAffixCount >= t.minExpeditionAffixes],
    [`跨图任务签名重复率低于旧模板（< 0.75 且低于其余五图最低 ${pct(minOtherSigRepeat)}）`, sample.allQuestSignatureRepeatRate < 0.75 && sample.allQuestSignatureRepeatRate < minOtherSigRepeat],
  ];

  const lines: string[] = [];
  lines.push('# 第二阶段 Task 11：六图同质化验收对比报告（2027-01-01）');
  lines.push('');
  lines.push('> 验收时点：WorkBuddy Wave 2 沧溟内容与 UI 接线提交（`9590f8f`）+ Trae Wave 1 core（`1b836ca`）之后。Wave 0 基线报告保留于 `第二阶段-同质化基线报告-2027-01-01.md` 不覆盖。');
  lines.push('> 复现：`npx vite-node tools/homogenization.ts --acceptance`；门禁断言位于 `tests/homogenization.test.ts`。');
  lines.push('');
  lines.push('## 1. 沧溟样板：Wave 0 基线 vs Wave 3 验收');
  lines.push('');
  lines.push('| 指标 | Wave 0 基线 | 本次实测 | 验收门槛 | 结果 |');
  lines.push('|---|---:|---:|---:|:---:|');
  const b = WAVE0_CANGMING_SNAPSHOT;
  lines.push(`| 结局 flag 标记数 | ${b.endingFlagCount} | ${sample.endingFlagCount}（${sample.endingFlags.map((f) => `\`${f}\``).join('、')}） | ≥ ${t.minEndings} | ${sample.endingFlagCount >= t.minEndings ? '✅' : '❌'} |`);
  lines.push(`| 达标 NPC 个人弧（≥3 段） | ${b.qualifiedNpcArcCount} | ${sample.qualifiedNpcArcCount} | ≥ ${t.minNpcArcs} | ${sample.qualifiedNpcArcCount >= t.minNpcArcs ? '✅' : '❌'} |`);
  lines.push(`| chainOnly 链事件数 | ${b.chainOnlyCount} | ${sample.chainOnlyCount} | Task 7.3 ≥ 12 | ${sample.chainOnlyCount >= 12 ? '✅' : '❌'} |`);
  lines.push(`| 主线纯 reach+collect 占比 | ${pct(b.mainlineReachCollectShare)} | ${pct(sample.mainlineReachCollectShare)} | ≤ ${pct(t.maxPureExploreCollectShare)} | ${sample.mainlineReachCollectShare <= t.maxPureExploreCollectShare ? '✅' : '❌'} |`);
  lines.push(`| 全任务纯 reach+collect 占比 | 33.3% | ${pct(sample.allQuestReachCollectShare)} | ≤ ${pct(t.maxPureExploreCollectShare)} | ${sample.allQuestReachCollectShare <= t.maxPureExploreCollectShare ? '✅' : '❌'} |`);
  lines.push(`| ≤2 选项事件占比（非 chainOnly） | ${pct(b.le2ChoiceShare)} | ${pct(sample.le2ChoiceShare)} | 观察项（不设硬门槛） | 观察（含新增专属池短卡） |`);
  lines.push(`| 远航秘境词缀去重数 | ${b.expeditionAffixCount} | ${sample.expeditionAffixCount} | ≥ ${t.minExpeditionAffixes} | ${sample.expeditionAffixCount >= t.minExpeditionAffixes ? '✅' : '❌'} |`);
  lines.push(`| 全任务跨图签名重复率 | ${pct(b.allQuestSignatureRepeatRate)} | ${pct(sample.allQuestSignatureRepeatRate)} | < 0.75 且低于其余五图最低值 | ${sample.allQuestSignatureRepeatRate < 0.75 && sample.allQuestSignatureRepeatRate < minOtherSigRepeat ? '✅' : '❌'} |`);
  lines.push('');
  lines.push('## 2. 六图当前指标横向对比');
  lines.push('');
  lines.push('| 指标 | ' + rows.map((r) => `${r.mapName}（${r.pathId}）`).join(' | ') + ' |');
  lines.push('|---|' + rows.map(() => '---:').join('|') + '|');
  const line = (label: string, pick: (r: MapHomogenization) => string | number) =>
    lines.push(`| ${label} | ` + rows.map((r) => String(pick(r))).join(' | ') + ' |');
  line('任务数（主线/支线口径 chapter）', (r) => `${r.mainlineQuestCount}/${r.sideQuestCount}（共${r.mainlineQuestCount + r.sideQuestCount}）`);
  line('主线纯 reach+collect 占比', (r) => pct(r.mainlineReachCollectShare));
  line('全任务纯 reach+collect 占比', (r) => pct(r.allQuestReachCollectShare));
  line('事件总数 / chainOnly 数', (r) => `${r.eventCount} / ${r.chainOnlyCount}`);
  line('≤2 选项事件占比（非 chainOnly）', (r) => pct(r.le2ChoiceShare));
  line('事件带 tone 选项占比', (r) => `${pct(r.eventToneChoiceShare)}（${r.eventToneChoiceCount}/${r.eventChoiceTotal}）`);
  line('结局 flag 数', (r) => r.endingFlagCount);
  line('达标个人弧 NPC 数（≥3 段）', (r) => r.qualifiedNpcArcCount);
  line('主线签名跨图重复率', (r) => pct(r.mainlineSignatureRepeatRate));
  line('全任务签名跨图重复率', (r) => pct(r.allQuestSignatureRepeatRate));
  line('远航秘境词缀数', (r) => r.expeditionAffixCount);
  lines.push('');
  lines.push(`六图整体跨图签名重复率：主线 ${pct(cross.mainlineOverallRepeatRate)}，全部任务 ${pct(cross.allOverallRepeatRate)}。`);
  lines.push('');
  lines.push('## 3. 沧溟达标个人弧明细');
  lines.push('');
  for (const arc of sample.npcArcs.filter((a) => a.arcSegments > 0)) {
    lines.push(`- ${arc.npcName}（\`${arc.npcId}\`）：${arc.arcSegments} 段${arc.arcSegments >= t.minArcSegments ? '（达标）' : ''}`);
  }
  lines.push('');
  lines.push(`**门禁总评**：${checks.every(([, ok]) => ok) ? '全部通过 ✅' : '存在未达标项 ❌'}（${checks.filter(([, ok]) => ok).length}/${checks.length}）。`);
  lines.push('');
  lines.push('说明：本报告仅对沧溟样板设新门槛，其余五图保持原阶段基线不做改动（spec §3.3 口径）。');
  lines.push('');
  return lines.join('\n');
}
