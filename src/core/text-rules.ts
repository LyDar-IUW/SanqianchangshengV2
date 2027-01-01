import lexicon from '../content/lexicon.json';
import { questObjectives } from './quest';
import type { World } from './world';

/**
 * 文本巡检规则：唯一数据来源是 `src/content/lexicon.json`，这里不复制任何词表。
 * 硬错误（感叹号 / 省略号 / 拉丁字母 / 旧称 / 缺关键人物 / 池密度 / once 数量）会让 validate 失败；
 * 禁词按 lexicon 的说明只报警告，交给内容侧人工确认是误报还是真违规。
 */
export interface TextLexicon {
  banned: {
    modern: string[];
    game: string[];
    punct: { bang: string; ellipsis: string };
    /** 允许的固定搭配（命中其中的词不再报警） */
    allow?: string[];
  };
  maps: Record<
    string,
    {
      npcsCanonical?: string[];
      pendingRenames?: { from: string; to: string }[];
    }
  >;
  targets: {
    sampleStage: {
      nodes: { min: number; max: number };
      poolMinEvents: number;
      oncePerMap: number;
    };
  };
}

export const LEXICON = lexicon as unknown as TextLexicon;

export type TextLevel = 'error' | 'warning';

export interface TextProblem {
  level: TextLevel;
  message: string;
}

export interface TextEntry {
  /** 出问题时的定位，例如「事件 ev_x 选项 0」 */
  where: string;
  text: string;
}

/** 正文里的占位符不算拉丁字母 */
const PLACEHOLDERS = /\{(?:npc|place|tide)\}/g;

/** 引擎自带的行为池：不要求达到样板的池密度 */
const ENGINE_POOLS = new Set(['travel', 'hongchen', 'hongchen_death', 'seclude', 'study']);

/** 收集需要巡检的展示文本；id、池名、条件表达式都不在内 */
export function worldTexts(world: World): TextEntry[] {
  const entries: TextEntry[] = [];
  const add = (where: string, text: string | undefined): void => {
    if (text) entries.push({ where, text });
  };

  add(`界域 ${world.realmId}`, world.realmName);
  add(`仙途 ${world.pathId}`, world.pathName);

  for (const region of world.regions) {
    add(`区域 ${region.id}`, region.name);
    add(`区域 ${region.id}`, region.summary);
  }
  for (const node of Object.values(world.map.nodes)) add(`地点 ${node.id}`, node.name);
  for (const submap of world.submaps) {
    add(`子图 ${submap.id}`, submap.name);
    for (const node of Object.values(submap.graph.nodes)) add(`子图 ${submap.id} 地点 ${node.id}`, node.name);
  }
  for (const action of Object.values(world.actions)) add(`行动 ${action.id}`, action.name);

  for (const event of world.events) {
    add(`事件 ${event.id}`, event.title);
    add(`事件 ${event.id}`, event.text);
    event.choices.forEach((choice, index) => {
      add(`事件 ${event.id} 选项 ${index}`, choice.label);
      add(`事件 ${event.id} 选项 ${index} 口吻`, choice.tone);
    });
  }

  for (const quest of world.quests) {
    add(`任务 ${quest.id}`, quest.title);
    add(`任务 ${quest.id}`, quest.summary);
    for (const objective of questObjectives(quest)) {
      add(`任务 ${quest.id} 环 ${objective.id}`, objective.title);
      for (const task of objective.tasks) add(`任务 ${quest.id} 步骤 ${task.id}`, task.label);
    }
  }

  for (const npc of world.npcs) {
    add(`人物 ${npc.id}`, npc.name);
    add(`人物 ${npc.id}`, npc.role);
    add(`人物 ${npc.id}`, npc.note);
  }

  /** 轮回 meta（C-019）：传承、目标与轮回说明同样纳入文本巡检 */
  for (const upgrade of world.legacyUpgrades ?? []) {
    add(`传承 ${upgrade.id}`, upgrade.name);
    add(`传承 ${upgrade.id}`, upgrade.description);
  }
  for (const goal of world.goals ?? []) {
    add(`目标 ${goal.id}`, goal.title);
    add(`目标 ${goal.id}`, goal.description);
  }
  (world.cycleNotes ?? []).forEach((note, index) => add(`轮回说明 ${index}`, note));

  /** 本地沙盒循环（C-020）：阵营、委托与地方事件的展示文本 */
  for (const faction of world.loops?.factions ?? []) {
    add(`地方阵营 ${faction.id}`, faction.name);
    add(`地方阵营 ${faction.id}`, faction.description);
    faction.tiers.forEach((tier, index) => add(`地方阵营 ${faction.id} 阶位 ${index}`, tier.name));
  }
  for (const commission of world.loops?.commissions ?? []) {
    add(`地方委托 ${commission.id}`, commission.title);
    add(`地方委托 ${commission.id}`, commission.description);
    for (const task of commission.tasks) add(`地方委托 ${commission.id} 步骤 ${task.id}`, task.label);
  }
  for (const incident of world.loops?.incidents ?? []) {
    add(`地方事件 ${incident.id}`, incident.title);
    add(`地方事件 ${incident.id}`, incident.description);
  }

  /** 帮助 / 百科与首次提示（C-021） */
  for (const category of world.help?.categories ?? []) {
    add(`百科分类 ${category.id}`, category.name);
  }
  for (const entry of world.help?.entries ?? []) {
    add(`帮助 ${entry.id}`, entry.title);
    add(`帮助 ${entry.id}`, entry.summary);
    entry.body.forEach((paragraph, index) => add(`帮助 ${entry.id} 第 ${index + 1} 段`, paragraph));
  }
  for (const tip of world.help?.tips ?? []) {
    add(`提示 ${tip.id}`, tip.title);
    add(`提示 ${tip.id}`, tip.text);
  }

  for (const dialogue of world.dialogues) {
    add(`对话 ${dialogue.id}`, dialogue.title);
    add(`对话 ${dialogue.id}`, dialogue.text);
    dialogue.choices.forEach((choice, index) => {
      add(`对话 ${dialogue.id} 选项 ${index}`, choice.label);
      add(`对话 ${dialogue.id} 选项 ${index} 口吻`, choice.tone);
    });
  }

  /** 探索线索与远航秘境（C-022） */
  for (const clue of world.clues ?? []) {
    add(`线索 ${clue.id}`, clue.title);
    add(`线索 ${clue.id}`, clue.text);
  }
  for (const expedition of world.expeditions ?? []) {
    add(`秘境 ${expedition.id}`, expedition.name);
    add(`秘境 ${expedition.id}`, expedition.desc);
    for (const affix of expedition.affixes) {
      add(`秘境 ${expedition.id} 词缀 ${affix.id}`, affix.name);
      add(`秘境 ${expedition.id} 词缀 ${affix.id}`, affix.text);
    }
  }
  for (const hook of world.hooks) {
    add(`钩子 ${hook.id}`, hook.title);
    add(`钩子 ${hook.id}`, hook.text);
  }

  for (const item of Object.values(world.items)) {
    add(`物品 ${item.id}`, item.name);
    add(`物品 ${item.id}`, item.description);
  }
  for (const art of world.arts) {
    add(`百艺 ${art.id}`, art.name);
    add(`百艺 ${art.id}`, art.description);
  }
  for (const affix of world.affixes) add(`词条 ${affix.id}`, affix.name);
  for (const technique of world.techniques) {
    add(`功法 ${technique.id}`, technique.name);
    add(`功法 ${technique.id}`, technique.description);
  }
  for (const daotu of world.daotu) {
    add(`道途 ${daotu.id}`, daotu.name);
    add(`道途 ${daotu.id}`, daotu.description);
  }
  for (const mark of world.marks) {
    add(`印记 ${mark.id}`, mark.name);
    add(`印记 ${mark.id}`, mark.description);
  }
  for (const recipe of world.recipes) add(`丹方 ${recipe.id}`, recipe.name);
  for (const crop of world.crops) add(`作物 ${crop.id}`, crop.name);

  return entries;
}

/** 禁词命中的豁免：命中 allow 里的固定搭配时不报（如「小时候」不算时间单位「小时」） */
function hitsBanned(value: string, word: string, allow: readonly string[]): boolean {
  if (!value.includes(word)) return false;
  return !allow.some((phrase) => phrase.includes(word) && value.includes(phrase));
}

/** 禁词、标点与拉丁字母 */
export function checkTextRules(entries: readonly TextEntry[]): TextProblem[] {
  const problems: TextProblem[] = [];
  const banned = [...LEXICON.banned.modern, ...LEXICON.banned.game];
  const allow = LEXICON.banned.allow ?? [];

  for (const entry of entries) {
    const value = entry.text.replace(PLACEHOLDERS, '');

    for (const word of banned) {
      if (hitsBanned(value, word, allow)) {
        problems.push({ level: 'warning', message: `${entry.where} 命中禁词「${word}」：${entry.text}` });
      }
    }

    if (value.includes(LEXICON.banned.punct.bang)) {
      problems.push({ level: 'error', message: `${entry.where} 用了感叹号：${entry.text}` });
    }
    if (value.includes(LEXICON.banned.punct.ellipsis)) {
      problems.push({ level: 'error', message: `${entry.where} 用了省略号：${entry.text}` });
    }
    if (/[A-Za-z]/.test(value)) {
      problems.push({ level: 'error', message: `${entry.where} 出现拉丁字母：${entry.text}` });
    }
  }

  return problems;
}

/** 旧称与关键人物：按 lexicon.maps.<地图 id> 的 npcsCanonical / pendingRenames */
export function checkNamingRules(
  mapId: string,
  npcNames: readonly string[],
  entries: readonly TextEntry[],
): TextProblem[] {
  const rules = LEXICON.maps[mapId];
  if (!rules) return [];

  const problems: TextProblem[] = [];
  const names = new Set(npcNames);

  for (const rename of rules.pendingRenames ?? []) {
    for (const entry of entries) {
      if (entry.text.includes(rename.from)) {
        problems.push({
          level: 'error',
          message: `${entry.where} 仍用旧称「${rename.from}」，应为「${rename.to}」`,
        });
      }
    }
  }

  for (const canonical of rules.npcsCanonical ?? []) {
    if (!names.has(canonical)) {
      problems.push({ level: 'error', message: `缺少 lexicon 规定的关键人物「${canonical}」` });
    }
  }

  return problems;
}

/**
 * 样板图的池密度与 once 数量。
 * 「样板图」按 lexicon.targets.sampleStage.nodes.min 判定（地点数含子图），旧图不套这条线。
 */
export function checkDensityRules(
  events: readonly {
    pools: readonly string[];
    once?: boolean | undefined;
    chainOnly?: boolean | undefined;
  }[],
  poolRefs: readonly string[],
  nodeCount: number,
): TextProblem[] {
  const stage = LEXICON.targets.sampleStage;
  if (nodeCount < stage.nodes.min) return [];

  const counts = new Map<string, number>();
  for (const event of events) {
    if (event.chainOnly === true) continue;
    for (const pool of event.pools) counts.set(pool, (counts.get(pool) ?? 0) + 1);
  }

  const problems: TextProblem[] = [];
  for (const pool of poolRefs) {
    if (ENGINE_POOLS.has(pool)) continue;
    const count = counts.get(pool) ?? 0;
    if (count < stage.poolMinEvents) {
      problems.push({
        level: 'error',
        message: `事件池 ${pool} 只有 ${count} 个事件，样板要求至少 ${stage.poolMinEvents}`,
      });
    }
  }

  const once = events.filter((event) => event.once === true).length;
  if (once < stage.oncePerMap) {
    problems.push({
      level: 'error',
      message: `一次性事件只有 ${once} 条，样板要求至少 ${stage.oncePerMap}`,
    });
  }

  return problems;
}
