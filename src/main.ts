import './styles.css';
import { DEFAULT_PATH_ID, PATHS, loadWorld, realmName } from './content';
import {
  DEFAULT_DAOTU_ID,
  daotuOf,
  daotuTraits,
  switchDaotu as switchDaotuCore,
  type DaotuSwitchFailure,
} from './core/daotu';
import {
  BOND_TRANSFER_COST,
  bindArtifact,
  bondedBonus,
  nurtureCap,
  supportsBond,
  type BondFailure,
} from './core/bonded';
import { artLevel, craft, craftChance, harvest, plant, HEAT_EFFECT, type CraftFailure, type FarmFailure, type Heat, type RecipeDef } from './core/art';
import { xiuweiNeed } from './core/balance';
import { attemptBreakthrough, breakthroughOdds } from './core/breakthrough';
import { backgroundDays, maxSpeedFor, offlineDays, type SpeedTier } from './core/clock';
import { codexProgress } from './core/codex';
import type { EffectDelta } from './core/effects';
import type { CheckOutcome } from './core/event';
import {
  AFFIX_SLOTS,
  QUALITY_LABEL,
  equipItem,
  groupInventory,
  ownedFacilities,
  useItem,
  useItemsBatch,
  type InventoryGroup,
  type ItemDef,
  type ItemFailure,
} from './core/item';
import { reforge, reforgeCost, type ReforgeFailure } from './core/reforge';
import {
  activeFormation,
  deployFormation,
  type DeployFormationFailure,
} from './core/formations';
import {
  MAX_PUPPETS,
  dispatchPuppet,
  puppetStatus,
  recallPuppet,
  type DispatchPuppetFailure,
  type PuppetStatus,
} from './core/puppets';
import { neighbors, type ExploreState, type MapGraph } from './core/map';
import { activeMap, activeWorld, canEnterSubmap, enterSubmap, exitSubmap, visibleNodes } from './core/region';
import { asEvent, fallbackDialogue, pickDialogue, presentDialogue } from './core/dialogue';
import { nodePlaceLabel, questTaskGuidance, type TaskGuidance } from './core/guidance';
import { qualityTier } from './ui/render-quality';
import {
  HELP_CATEGORY_IDS,
  activeTip,
  helpCategoryName,
  helpEntryById,
  markTipSeen,
  resetTipsSeen,
  searchHelpEntries,
  sortedHelpCategories,
  type HelpCategoryId,
} from './core/help';
import {
  acceptCommission,
  commissionTaskLines,
  commissionView,
  factionTier,
  incidentView,
  nextFactionTier,
  syncCommissions,
  type CommissionBlock,
  type CommissionDef,
  type CommissionFailure,
} from './core/local-loop';
import {
  buyLegacyRank,
  evaluateAchievements,
  goalStatuses,
  legacyGain,
  nextSteps,
  type GoalKind,
  type LegacyFailure,
} from './core/meta';
import { presentHook } from './core/hook';
import { npcView, relationTier, type NpcView } from './core/npc';
import { questTasks, questView, syncQuests, type QuestSignal, type SyncResult } from './core/quest';
import { isDead, reincarnate } from './core/reincarnate';
import { Rng } from './core/rng';
import { SAVE_KEY, decodeSave, encodeSave, exportSave, formatSaveFileName, importSave, readSave, writeSave, type LoadFailure } from './core/save';
import { buyItem, sellItem, sellPrice, shopRows, type ShopFailure } from './core/shop';
import { TECHNIQUE_SLOTS, learnTechnique, techniqueSlotCap, type LearnFailure } from './core/technique';
import {
  advanceBackground,
  performAction,
  resolvePending,
  restorePending,
  travelTo,
  withPending,
  type ActionFailure,
  type PendingEvent,
} from './core/sim';
import { createInitialState, type GameState } from './core/state';
import { isRevealed, type TravelFailure } from './core/travel';
import { MapView } from './ui/map-view';
import { ambienceAt } from './ui/map-render/ambience';
import { layoutMap } from './ui/map-render/layout';
import type { MapScene } from './ui/map-render/render';
import { styleFor } from './ui/map-render/styles';
import { SceneAnimator } from './ui/anim';
import { applySceneBackdrop, decorativeImage, eventArtFor, installArtDecor, itemIconSrc, portraitSrcForNpc, PROTAGONIST_PORTRAIT, sceneSrcFor } from './ui/art';
import { availableClues, surveyClue } from './core/clues';
import { tideDayNumber, tideInfo } from './core/tide';
import { MapWeatherLayer } from './ui/map-render/weather-layer';
import { parseWeatherOverride } from './ui/weather-core';
import { createHeroPanelView, createHeroTooltip, createModuleScrollWrap } from './ui/hero-panel';
import {
  challengeExpeditionBoss,
  descendExpedition,
  enterExpedition,
  expeditionView,
  exploreExpeditionNode,
  extractExpedition,
  type ExpeditionActionResult,
} from './core/expedition';
import {
  MAX_STRATEGY_RULES,
  STRATEGY_METRIC_OPTIONS,
  STRATEGY_OP_OPTIONS,
  setStrategyConfig,
  strategyActionOptions,
  type StrategyReport,
} from './core/strategy';
import { renderDialogueChoices } from './ui/dialogue-panel';
import { createCluePanel } from './ui/clue-panel';
import { createExpeditionPanel } from './ui/expedition-panel';
import {
  createStrategyPanel,
  readCachedStrategyReport,
  toStrategyReportData,
  writeCachedStrategyReport,
  type StrategyRulePatch,
  type StrategyRuleView,
} from './ui/strategy-panel';
import { sceneBackdropDebug } from './ui/map-render/scene-backdrop';
import { audio } from './ui/audio';
import {
  AUDIO_GROUPS,
  AUDIO_GROUP_LABEL,
  sceneIdFor,
  volumePercent,
} from './ui/audio-core';
import { browserStore } from './ui/storage';
import {
  FONT_SCALES,
  FONT_SCALE_LABEL,
  FONT_SCALE_PX,
  readFontScale,
  writeFontScale,
  type FontScale,
} from './ui/preferences';

const TERRAIN_SEED = 20261211;

const EXPLORE_LABEL: Record<ExploreState, string> = {
  unknown: '未知',
  known: '已知',
  explored: '已探索',
  deep: '深度探索',
};

const TRAVEL_REASON: Record<TravelFailure, string> = {
  'unknown-node': '此地不存在',
  'same-node': '你已在此处',
  'not-known': '尚未知晓此地方位',
  'not-reachable': '无路可通',
};

const ACTION_REASON: Record<ActionFailure, string> = {
  'unknown-action': '没有这个行动',
  'not-available-here': '此地无法进行该行动',
  'not-enough-qili': '气力不足',
};

const DAOTU_REASON: Record<DaotuSwitchFailure, string> = {
  'unknown-daotu': '没有这条道途',
  'same-daotu': '已在此道途',
  'not-initial-realm': '只有大境初期才能改修',
  'already-switched': '本大境已改修过一次',
};

const COMMISSION_BLOCK_TEXT: Record<CommissionBlock, string> = {
  cond: '条件未满足',
  renown: '声望不足',
  npc: '尚未结识发布人',
  location: '不在接取地点',
};

const COMMISSION_FAILURE_TEXT: Record<CommissionFailure, string> = {
  'unknown-commission': '没有这项委托',
  active: '委托已在进行中',
  done: '这项委托已完成',
  cooldown: '委托冷却中',
  cond: '条件未满足',
  renown: '声望不足',
  npc: '尚未结识发布人',
  location: '不在接取地点',
};

const LEGACY_REASON: Record<LegacyFailure, string> = {
  'unknown-legacy': '没有这项传承',
  'max-rank': '这项传承已满阶',
  'not-enough-legacy': '道韵不足',
};

const BOND_REASON: Record<BondFailure, string> = {
  'not-found': '找不到这件仙器',
  'not-weapon': '只有仙器可设为本命',
  'no-trait': '当前道途无法祭炼本命法器',
  'same-bonded': '已是本命法器',
  'not-enough-lingshi': '灵石不足',
  'not-enough-qili': '气力不足',
};

const TARGET_LABEL: Record<string, string> = {
  'g.attrs.xianli': '仙力',
  'g.attrs.fali': '法力',
  'g.attrs.qili': '气力',
  'g.dandu': '丹毒',
  'g.attrs.lingshi': '灵石',
  'g.attrs.xinjing': '心境',
  'g.attrs.xinmo': '心魔',
  'g.xiuwei': '修为',
  'g.day': '岁月',
  'g.realm': '境界',
  'g.origin': '本源',
};

const CRAFT_REASON: Record<CraftFailure, string> = {
  'unknown-recipe': '没有这个配方',
  'missing-facility': '此地没有可用的百艺设施，行囊里也没有',
  'missing-material': '材料不足',
  'not-enough-qili': '气力不足',
};

/** 各工艺对应的设施名，用于门槛提示与失败文案 */
const ART_FACILITY_LABEL: Record<string, string> = {
  alchemy: '丹炉',
  forging: '锻造炉',
  farming: '灵田',
};

function craftFailureText(reason: CraftFailure, recipe: RecipeDef | undefined): string {
  if (reason !== 'missing-facility') return CRAFT_REASON[reason];
  const facility = recipe ? ART_FACILITY_LABEL[recipe.artId] : undefined;
  return facility ? `此地没有${facility}，行囊里也没有` : CRAFT_REASON[reason];
}

const FARM_REASON: Record<FarmFailure, string> = {
  'unknown-crop': '没有这种灵种',
  'missing-facility': '不在灵田边，也没有可用的灵田工具',
  'no-empty-plot': '灵田已满',
  'empty-plot': '这块地是空的',
  'not-mature': '尚未成熟',
  'not-enough-qili': '气力不足',
};

const ITEM_REASON: Record<ItemFailure, string> = {
  'not-found': '找不到这件物品',
  'not-usable': '此物不可服用或使用',
  'not-equippable': '此物不可装备',
};

const FORMATION_REASON: Record<DeployFormationFailure, string> = {
  'not-found': '找不到这枚阵盘',
  'not-formation': '这不是可以布置的阵盘',
  'invalid-formation': '阵盘上的阵纹残缺，无法布置',
};

const PUPPET_DISPATCH_REASON: Record<DispatchPuppetFailure, string> = {
  'not-found': '找不到这只傀儡',
  'not-puppet': '这不是可派驻的傀儡',
  'invalid-puppet': '这只傀儡灵枢缺损，无法派驻',
  'wrong-node': '此地不是它可以值守的地方',
  'node-occupied': '此地已经有一只在值守',
  'limit-reached': `同时最多派驻 ${MAX_PUPPETS} 只傀儡`,
};

const PUPPET_STATUS_LABEL: Record<PuppetStatus, string> = {
  working: '值守中',
  halted: '已满期，待召回',
  'missing-formation': '缺阵法停工',
  starved: '给养不足停工',
};

function puppetConfigText(def: ItemDef): string {
  const config = def.puppet;
  if (!config) return '';
  const parts = [`周期 ${config.cycleDays} 日`, `上限 ${config.maxDays} 日`];
  const outputs = config.outputs
    .map((output) => `${world.items[output.itemId]?.name ?? output.itemId}×${output.count}`)
    .join(' ');
  parts.push(`产出 ${outputs}`);
  const upkeep: string[] = [];
  if ((config.upkeep?.lingshi ?? 0) > 0) upkeep.push(`灵石 ${config.upkeep?.lingshi}`);
  for (const need of config.upkeep?.items ?? []) {
    upkeep.push(`${world.items[need.itemId]?.name ?? need.itemId}×${need.count}`);
  }
  if (upkeep.length > 0) parts.push(`每轮供养 ${upkeep.join(' + ')}`);
  if (config.requiresFormation) parts.push('须有阵法');
  return parts.join(' · ');
}

const LEARN_REASON: Record<LearnFailure, string> = {
  'not-found': '没有这本功法书',
  'not-a-manual': '这不是功法书',
  'already-learned': '这门功法已经学会了',
  'no-slot': `已学满 ${TECHNIQUE_SLOTS} 门功法`,
  'not-enough-qili': '气力不足',
};

const SHOP_REASON: Record<ShopFailure, string> = {
  'no-shop': '此地没有坊市',
  'not-enough-lingshi': '灵石不足',
  'not-found': '没有这件东西',
  'not-accepted': '掌柜不收这件东西',
};

const CHECK_ATTR_LABEL: Record<string, string> = {
  xianli: '仙力',
  fali: '法力',
  qili: '气力',
  xinjing: '心境',
};

const THREAT_LABEL: Record<'low' | 'mid' | 'high', string> = {
  low: '低威胁',
  mid: '中威胁',
  high: '高威胁',
};

const LETHAL_LABEL: Record<'none' | 'possible' | 'certain', string> = {
  none: '',
  possible: '可能致命',
  certain: '致命',
};

const MODIFIER_LABEL: Record<string, string> = {
  cultivation: '修炼',
  breakthrough: '突破',
  recovery: '恢复',
  yield: '百艺产出',
};

const REFORGE_REASON: Record<ReforgeFailure, string> = {
  'not-found': '找不到这件仙器',
  'not-weapon': '只有仙器或法宝可以重铸词条',
  'no-affix-slots': '此器品质不足，没有词条可重铸',
  'missing-facility': '此地没有锻造炉，行囊里也没有',
  'not-enough-lingshi': '灵石不足',
  'not-enough-qili': '气力不足',
  'invalid-seal': '无法封印这条词条',
};

/** 词条可读化：名称 + 阶数 + 修正明细（负值显示为取舍） */
function affixText(picked: { id: string; tier: number }): string {
  const affix = world.affixes.find((candidate) => candidate.id === picked.id);
  if (!affix) return picked.id;
  const tier = affix.tiers.find((candidate) => candidate.tier === picked.tier);
  const modifiers = (tier?.modifiers ?? [])
    .map((modifier) => `${MODIFIER_LABEL[modifier.target] ?? modifier.target}${percent(modifier.value)}`)
    .join(' ');
  const tierLabel = picked.tier > 1 ? `·${picked.tier}阶` : '';
  return modifiers ? `${affix.name}${tierLabel}（${modifiers}）` : `${affix.name}${tierLabel}`;
}

const TRACKED_TARGETS = [
  'g.xiuwei',
  'g.day',
  'g.attrs.xianli',
  'g.attrs.fali',
  'g.attrs.lingshi',
  'g.attrs.xinjing',
  'g.dandu',
  'g.attrs.xinmo',
] as const;

const FIGURE_SVG = `
  <svg viewBox="0 0 96 96" class="figure-svg" aria-hidden="true">
    <defs>
      <radialGradient id="fig-halo" cx="50%" cy="42%" r="58%">
        <stop offset="0%" stop-color="#E6FFF6" stop-opacity="0.95" />
        <stop offset="100%" stop-color="#9FE0CC" stop-opacity="0" />
      </radialGradient>
      <linearGradient id="fig-robe" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#3E9282" />
        <stop offset="100%" stop-color="#1F5B50" />
      </linearGradient>
      <linearGradient id="fig-inner" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#FFFFFF" />
        <stop offset="100%" stop-color="#E6FFF6" />
      </linearGradient>
    </defs>

    <circle cx="48" cy="48" r="46" fill="#F5F1E8" />
    <circle cx="48" cy="48" r="44" fill="url(#fig-halo)" />
    <circle cx="48" cy="48" r="45" fill="none" stroke="#2F7A6B" stroke-width="1.6" />
    <circle cx="48" cy="48" r="41" fill="none" stroke="#7A9AA6" stroke-width="0.7" stroke-dasharray="2 3" />

    <path d="M28 26 L68 72" stroke="#7A9AA6" stroke-width="2.2" stroke-linecap="round" />
    <path d="M24 22 L31 29" stroke="#2F7A6B" stroke-width="2.6" stroke-linecap="round" />
    <path d="M26 20 L22 24" stroke="#9FE0CC" stroke-width="1.6" stroke-linecap="round" />

    <circle cx="48" cy="19" r="5.2" fill="#2E3B42" stroke="#2F7A6B" stroke-width="0.9" />
    <path d="M39 19 H57" stroke="#2F7A6B" stroke-width="1.3" stroke-linecap="round" />

    <ellipse cx="48" cy="31" rx="8.6" ry="9.6" fill="#F5F1E8" stroke="#2F7A6B" stroke-width="0.9" />
    <path d="M39.4 31 C39.6 21, 56.4 21, 56.6 31 C54 26, 42 26, 39.4 31 Z" fill="#2E3B42" />
    <path d="M43.6 33 H46 M50 33 H52.4" stroke="#2E3B42" stroke-width="1.1" stroke-linecap="round" />

    <path d="M31 45 C36 38, 60 38, 65 45 L69 79 C60 85, 36 85, 27 79 Z" fill="url(#fig-robe)" stroke="#2F7A6B" stroke-width="1.1" />
    <path d="M40 41 L48 54 L56 41" fill="none" stroke="url(#fig-inner)" stroke-width="2.6" />
    <path d="M40 41 L48 54 L56 41" fill="none" stroke="#2F7A6B" stroke-width="0.6" />

    <path d="M33 59 H63" stroke="#2E3B42" stroke-width="3.2" />
    <circle cx="48" cy="59" r="2.4" fill="#9FE0CC" stroke="#2F7A6B" stroke-width="0.7" />
    <path d="M48 61.4 V70" stroke="#2E3B42" stroke-width="1.2" />
    <circle cx="48" cy="71.5" r="1.8" fill="#9FE0CC" stroke="#2F7A6B" stroke-width="0.6" />

    <path d="M31 45 L20 64 L29 68 Z" fill="#2F7A6B" stroke="#1F5B50" stroke-width="0.9" />
    <path d="M65 45 L76 64 L67 68 Z" fill="#2F7A6B" stroke="#1F5B50" stroke-width="0.9" />
    <path d="M20 64 L29 68 M76 64 L67 68" stroke="#E6FFF6" stroke-width="1.4" stroke-linecap="round" />

    <path d="M42 63 L39 81 M54 63 L57 81 M48 63 V83" stroke="#E6FFF6" stroke-width="0.5" opacity="0.7" />
  </svg>
`;

const store = browserStore();
/** 字号 / 可读性：根字号按设置缩放（标准 16 / 大 17 / 特大 18.5），持久化在 localStorage */
let fontScale: FontScale = readFontScale(store);
function applyFontScale(): void {
  document.documentElement.dataset.fontScale = fontScale;
  document.documentElement.style.fontSize = `${FONT_SCALE_PX[fontScale]}px`;
}
applyFontScale();
function setFontScale(next: FontScale): void {
  if (next === fontScale) return;
  fontScale = next;
  writeFontScale(store, next);
  applyFontScale();
  pushBubble(`字号：${FONT_SCALE_LABEL[next]}`, 'notice');
  if (menuView === 'settings') renderMenu();
}

const SLOT_KEYS = ['sanqian-changsheng/slot-1', 'sanqian-changsheng/slot-2', 'sanqian-changsheng/slot-3'] as const;
const PENDING_SLOT_KEY = 'sanqian-changsheng/pending-slot';
/** 跨仙途导入的临时槽位：避免页面跳转前的自动保存覆盖导入进度 */
const IMPORT_SLOT_KEY = 'sanqian-changsheng/pending-import';
let savedGame = readSave(store);

/** 跨仙途读档：先把目标槽位记下，再带 ?path= 重新载入对应世界 */
const pendingSlotKey = store.getItem(PENDING_SLOT_KEY);

function readSlotState(key: string): GameState | null {
  const text = store.getItem(key);
  if (!text) return null;
  const result = decodeSave(text);
  return result.ok ? result.state : null;
}

const pendingSlot = pendingSlotKey ? readSlotState(pendingSlotKey) : null;
if (pendingSlotKey) {
  store.removeItem(PENDING_SLOT_KEY);
  if (pendingSlotKey === IMPORT_SLOT_KEY) store.removeItem(IMPORT_SLOT_KEY);
}

/**
 * 载入哪条仙途：优先 URL 的 ?path=，其次待读取的存档槽位，再次存档里记录的仙途，最后回到默认。
 * 地点 id 按仙途独立，跨仙途无法复用存档，因此仙途必须在这里一次定下。
 */
function resolvePathId(): string {
  const requested = new URLSearchParams(location.search).get('path');
  if (requested && PATHS.some((path) => path.id === requested)) return requested;
  if (pendingSlot) return pendingSlot.pathId;
  if (savedGame.ok) return savedGame.state.pathId;
  return DEFAULT_PATH_ID;
}

const world = loadWorld(resolvePathId());
/** 世界画布是节点区域的两倍，四周留给地形与留白；横屏横向展开，竖屏纵向展开 */
const LANDSCAPE_WORLD = { width: 3200, height: 2000 };
const PORTRAIT_WORLD = { width: 2000, height: 3200 };
const mobileLayout = window.matchMedia('(max-width: 720px), (orientation: portrait)');
function isPortraitViewport(): boolean {
  return window.innerHeight >= window.innerWidth;
}
let portraitLayout = isPortraitViewport();
const layouts = new Map<string, ReturnType<typeof layoutMap>>();
function layoutFor(id: string, graph: MapGraph): ReturnType<typeof layoutMap> {
  const key = `${id}:${portraitLayout ? 'p' : 'l'}`;
  let cached = layouts.get(key);
  if (!cached) {
    const size = portraitLayout ? PORTRAIT_WORLD : LANDSCAPE_WORLD;
    cached = layoutMap(graph, size.width, size.height);
    layouts.set(key, cached);
  }
  return cached;
}
/** 地图样式按 map.style（world.styleId）解析：世家图 map.id 为 lingshan_shijia、style 为 shijia，不能误用 realmId 回退成灵山 */
const style = styleFor(world.styleId);

function newGame(daotuId = resolveDaotuId()): GameState {
  return createInitialState({
    seed: TERRAIN_SEED,
    pathId: world.pathId,
    daotuId,
    startNode: world.startNode,
    knownNodes: neighbors(world.map, world.startNode),
    initial: world.initial,
    now: Date.now(),
  });
}

/** 开局道途：URL 的 ?daotu= 优先，非法或缺省时回到炼气 */
function resolveDaotuId(): string {
  const requested = new URLSearchParams(location.search).get('daotu');
  if (requested && world.daotu.some((candidate) => candidate.id === requested)) return requested;
  return DEFAULT_DAOTU_ID;
}

function loadGame(): GameState {
  if (pendingSlot && pendingSlot.pathId === world.pathId && locationExists(pendingSlot.location)) {
    writeSave(store, pendingSlot, Date.now());
    savedGame = readSave(store);
    return pendingSlot;
  }

  const loaded = readSave(store);
  if (!loaded.ok || loaded.state.pathId !== world.pathId) return newGame();
  if (!locationExists(loaded.state.location)) return newGame();
  if (loaded.state.pendingEvent) return loaded.state;

  const seconds = (Date.now() - loaded.state.savedAt) / 1000;
  return advanceBackground(loaded.state, world, offlineDays(seconds), false).state;
}

let state = syncQuestsNow(loadGame(), { kind: 'none' }).state;
/** 窄屏 / 竖屏不自动弹出节点面板，先看全图；点击地点后再从底部展开 */
let selected: string | null = mobileLayout.matches ? null : state.location;
let pending: PendingEvent | null = restorePending(state, activeWorld(world, state));
let resultView: {
  title: string;
  deltas: EffectDelta[];
  notices: string[];
  check: CheckOutcome | null;
} | null = null;
let breakthroughDialog = false;
let statsPinned = false;
let heroTooltipVisible = false;
let heroTooltipHideTimer = 0;
let heroTooltipRemoveTimer = 0;
const pageTransitionTimers = new WeakMap<HTMLElement, number>();
/** 各百艺当前选择的火候（按 artId 记）；只是界面选择，不入存档 */
const heats: Partial<Record<string, Heat>> = {};
function heatFor(artId: string): Heat {
  return heats[artId] ?? 'zhong';
}
/** 二级界面「卷宗」页签：主界面只留任务简略视窗，完整信息都收进卷宗 */
type DrawerTab = 'quests' | 'people' | 'local' | 'goals' | 'codex';
const DRAWER_TABS: readonly DrawerTab[] = ['quests', 'people', 'local', 'goals', 'codex'];
let drawerOpen = false;
let drawerTab: DrawerTab = 'quests';
const panelAvailable: Record<DrawerTab, boolean> = {
  quests: false,
  people: false,
  local: false,
  goals: true,
  codex: true,
};
const panelBadges: Record<DrawerTab, string> = { quests: '', people: '', local: '', goals: '', codex: '' };
/** 主界面任务简略视窗：当前任务标题 + 当前步骤 + 可定位地点 */
let questBrief: { title: string; step: string; nodeId: string | null } | null = null;

let endingShown = false;
/** 已完成任务挂出的章末钩子；等当前弹窗关掉后按顺序补上 */
const hookQueue: string[] = [];

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('找不到 #app 容器');

app.innerHTML = `
  <canvas class="map" id="map"></canvas>
  <canvas class="map-weather" id="map-weather" aria-hidden="true"></canvas>
  <div class="anim-layer" id="anim-layer" hidden aria-hidden="true">
    <canvas class="anim-canvas" id="anim-canvas"></canvas>
    <span class="anim-hint" id="anim-hint">轻触跳过</span>
  </div>
  <div class="hud-top" id="hud-top">
    <header class="top-bar" id="top-bar"></header>
    <div class="quest-brief" id="quest-brief" hidden>
      <button class="quest-brief-main" id="quest-brief-main" type="button" title="打开卷宗查看完整任务">
        <span class="quest-brief-title" id="quest-brief-title"></span>
        <span class="quest-brief-step" id="quest-brief-step"></span>
      </button>
      <button class="mini quest-brief-locate" id="quest-brief-locate" type="button" hidden>定位</button>
    </div>
  </div>
  <div class="event side-drawer page-view" id="side-drawer" hidden>
    <div class="event-card drawer-card" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
      <div class="menu-head">
        <h2 class="menu-heading" id="drawer-title">卷宗</h2>
        <button class="mini" id="drawer-close" type="button">关闭</button>
      </div>
      <div class="drawer-tabs" id="drawer-tabs" role="tablist" aria-label="卷宗分类">
        <button class="mini drawer-tab" id="drawer-tab-quests" data-drawer-tab="quests" type="button" role="tab">任务<span class="drawer-tab-count" id="drawer-count-quests"></span></button>
        <button class="mini drawer-tab" id="drawer-tab-people" data-drawer-tab="people" type="button" role="tab">故人<span class="drawer-tab-count" id="drawer-count-people"></span></button>
        <button class="mini drawer-tab" id="drawer-tab-local" data-drawer-tab="local" type="button" role="tab">地方<span class="drawer-tab-count" id="drawer-count-local"></span></button>
        <button class="mini drawer-tab" id="drawer-tab-goals" data-drawer-tab="goals" type="button" role="tab">目标<span class="drawer-tab-count" id="drawer-count-goals"></span></button>
        <button class="mini drawer-tab" id="drawer-tab-codex" data-drawer-tab="codex" type="button" role="tab">图鉴<span class="drawer-tab-count" id="drawer-count-codex"></span></button>
      </div>
      <div class="drawer-body" id="drawer-body">
        <aside class="quests drawer-panel" id="quests" hidden><div class="quest-list" id="quest-list"></div></aside>
        <aside class="quests drawer-panel" id="people" hidden><div class="quest-list" id="people-list"></div></aside>
        <aside class="quests drawer-panel" id="local" hidden><div class="quest-list" id="local-list"></div></aside>
        <aside class="quests drawer-panel" id="goals" hidden><div class="quest-list" id="goals-list"></div></aside>
        <aside class="quests drawer-panel" id="codex" hidden><div class="quest-list" id="codex-list"></div></aside>
      </div>
    </div>
  </div>
  <div class="figure">
    <div class="bubble-stack" id="bubbles" aria-live="polite"></div>
    <div class="hero-tooltip" id="hero-tooltip" role="tooltip" aria-label="主角状态摘要" hidden></div>
    <button class="figure-button" id="figure-button" aria-expanded="false" aria-controls="stats" aria-label="修仙者状态">${FIGURE_SVG}<img class="figure-portrait" id="figure-portrait" src="${PROTAGONIST_PORTRAIT}" alt="" aria-hidden="true" decoding="async"></button>
  </div>
  <div class="stats hero-detail page-view" id="stats" hidden aria-hidden="true"></div>
  <div class="talisman node-menu" id="node-menu" hidden></div>
  <div class="tip-banner" id="tip-banner" hidden role="status"></div>
  <div class="event" id="event" hidden>
    <div class="event-card" role="dialog" aria-modal="true">
      <div class="event-art" id="event-art" hidden></div>
      <h2 class="event-title" id="event-title"></h2>
      <div class="conflict-panel" id="conflict-panel" hidden></div>
      <p class="event-text" id="event-text"></p>
      <div class="event-choices" id="event-choices"></div>
      <div class="event-result" id="event-result" hidden>
        <ul class="delta-list" id="delta-list"></ul>
        <button class="choice" id="event-continue">继续</button>
      </div>
    </div>
  </div>
  <div class="event ending" id="ending" hidden>
    <div class="event-card" role="dialog" aria-modal="true">
      <h2 class="event-title" id="ending-title"></h2>
      <p class="event-text" id="ending-text"></p>
      <ul class="delta-list" id="ending-list"></ul>
      <div class="event-choices" id="ending-choices"></div>
    </div>
  </div>
  <div class="event path-picker" id="path-picker" hidden>
    <div class="event-card" role="dialog" aria-modal="true">
      <h2 class="event-title">择一仙途</h2>
      <p class="event-text" id="path-intro"></p>
      <div class="path-daotu" id="path-daotu"></div>
      <div class="path-grid" id="path-grid"></div>
      <div class="path-footer">
        <button class="mini" id="path-cancel" type="button">返回</button>
      </div>
    </div>
  </div>
  <div class="event confirm-overlay" id="confirm-overlay" hidden>
    <div class="event-card confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="confirm-text">
      <p class="confirm-text" id="confirm-text"></p>
      <div class="confirm-actions">
        <button class="choice confirm-yes" id="confirm-yes" type="button" data-confirm="yes">确认</button>
        <button class="choice confirm-no" id="confirm-no" type="button" data-confirm="no">取消</button>
      </div>
    </div>
  </div>
  <div class="event confirm-overlay" id="qty-overlay" hidden>
    <div class="event-card confirm-card qty-card" role="dialog" aria-modal="true" aria-labelledby="qty-title">
      <h2 class="event-title" id="qty-title"></h2>
      <p class="confirm-text" id="qty-desc"></p>
      <div class="qty-controls">
        <button class="mini" id="qty-minus" type="button" aria-label="减少数量">−</button>
        <input class="qty-input" id="qty-input" type="number" min="1" step="1" value="1" aria-label="使用数量" />
        <button class="mini" id="qty-plus" type="button" aria-label="增加数量">＋</button>
        <button class="mini" id="qty-max" type="button">全部</button>
      </div>
      <div class="confirm-actions">
        <button class="choice confirm-yes" id="qty-yes" type="button">确认使用</button>
        <button class="choice confirm-no" id="qty-no" type="button">取消</button>
      </div>
    </div>
  </div>
  <div class="event menu-overlay page-view" id="main-menu" hidden>
    <div class="event-card menu-card" role="dialog" aria-modal="true" aria-labelledby="main-menu-title">
      <div id="main-menu-content"></div>
    </div>
  </div>
  <svg width="0" height="0" style="position:absolute" aria-hidden="true">
    <filter id="burnt-edge" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="3" seed="7" result="noise" />
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="8" xChannelSelector="R" yChannelSelector="G" />
    </filter>
  </svg>
`;

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`缺少元素 ${selector}`);
  return element;
}

const canvas = requireElement<HTMLCanvasElement>('#map');
const weatherCanvas = requireElement<HTMLCanvasElement>('#map-weather');
const topBarEl = requireElement<HTMLElement>('#top-bar');
const hudTopEl = requireElement<HTMLElement>('#hud-top');
const questBriefEl = requireElement<HTMLElement>('#quest-brief');
const questBriefMain = requireElement<HTMLButtonElement>('#quest-brief-main');
const questBriefTitleEl = requireElement<HTMLElement>('#quest-brief-title');
const questBriefStepEl = requireElement<HTMLElement>('#quest-brief-step');
const questBriefLocateEl = requireElement<HTMLButtonElement>('#quest-brief-locate');
const sideDrawerEl = requireElement<HTMLElement>('#side-drawer');
const drawerBodyEl = requireElement<HTMLElement>('#drawer-body');
const drawerCloseButton = requireElement<HTMLButtonElement>('#drawer-close');
const drawerTabButtons: Record<DrawerTab, HTMLButtonElement> = {
  quests: requireElement<HTMLButtonElement>('#drawer-tab-quests'),
  people: requireElement<HTMLButtonElement>('#drawer-tab-people'),
  local: requireElement<HTMLButtonElement>('#drawer-tab-local'),
  goals: requireElement<HTMLButtonElement>('#drawer-tab-goals'),
  codex: requireElement<HTMLButtonElement>('#drawer-tab-codex'),
};
const drawerCountEls: Record<DrawerTab, HTMLElement> = {
  quests: requireElement<HTMLElement>('#drawer-count-quests'),
  people: requireElement<HTMLElement>('#drawer-count-people'),
  local: requireElement<HTMLElement>('#drawer-count-local'),
  goals: requireElement<HTMLElement>('#drawer-count-goals'),
  codex: requireElement<HTMLElement>('#drawer-count-codex'),
};
const questsEl = requireElement<HTMLElement>('#quests');
const questListEl = requireElement<HTMLElement>('#quest-list');
const peopleEl = requireElement<HTMLElement>('#people');
const peopleListEl = requireElement<HTMLElement>('#people-list');
const codexEl = requireElement<HTMLElement>('#codex');
const codexListEl = requireElement<HTMLElement>('#codex-list');
const goalsEl = requireElement<HTMLElement>('#goals');
const goalsListEl = requireElement<HTMLElement>('#goals-list');
const localEl = requireElement<HTMLElement>('#local');
const localListEl = requireElement<HTMLElement>('#local-list');
const endingEl = requireElement<HTMLElement>('#ending');
const endingTitleEl = requireElement<HTMLElement>('#ending-title');
const endingTextEl = requireElement<HTMLElement>('#ending-text');
const endingListEl = requireElement<HTMLElement>('#ending-list');
const endingChoicesEl = requireElement<HTMLElement>('#ending-choices');
const bubblesEl = requireElement<HTMLElement>('#bubbles');
const figureButton = requireElement<HTMLButtonElement>('#figure-button');
const statsEl = requireElement<HTMLElement>('#stats');
const heroTooltipEl = requireElement<HTMLElement>('#hero-tooltip');
const heroPanelView = createHeroPanelView(document, PROTAGONIST_PORTRAIT, {
  onClose: () => closePinnedStats(),
});
const heroTooltipView = createHeroTooltip(document);
heroTooltipEl.append(heroTooltipView.root);
statsEl.append(heroPanelView.root);
const menuEl = requireElement<HTMLElement>('#node-menu');
const tipBannerEl = requireElement<HTMLElement>('#tip-banner');
const eventEl = requireElement<HTMLElement>('#event');
const eventTitleEl = requireElement<HTMLElement>('#event-title');
const conflictPanelEl = requireElement<HTMLElement>('#conflict-panel');
const eventTextEl = requireElement<HTMLElement>('#event-text');
const eventChoicesEl = requireElement<HTMLElement>('#event-choices');
const eventResultEl = requireElement<HTMLElement>('#event-result');
const deltaListEl = requireElement<HTMLElement>('#delta-list');
const continueButton = requireElement<HTMLButtonElement>('#event-continue');
const pathPickerEl = requireElement<HTMLElement>('#path-picker');
const pathIntroEl = requireElement<HTMLElement>('#path-intro');
const pathDaotuEl = requireElement<HTMLElement>('#path-daotu');
const pathGridEl = requireElement<HTMLElement>('#path-grid');
const pathCancelButton = requireElement<HTMLButtonElement>('#path-cancel');
const confirmOverlayEl = requireElement<HTMLElement>('#confirm-overlay');
const confirmTextEl = requireElement<HTMLElement>('#confirm-text');
const confirmYesButton = requireElement<HTMLButtonElement>('#confirm-yes');
const confirmNoButton = requireElement<HTMLButtonElement>('#confirm-no');
const qtyOverlayEl = requireElement<HTMLElement>('#qty-overlay');
const qtyTitleEl = requireElement<HTMLElement>('#qty-title');
const qtyDescEl = requireElement<HTMLElement>('#qty-desc');
const qtyMinusButton = requireElement<HTMLButtonElement>('#qty-minus');
const qtyPlusButton = requireElement<HTMLButtonElement>('#qty-plus');
const qtyMaxButton = requireElement<HTMLButtonElement>('#qty-max');
const qtyInputEl = requireElement<HTMLInputElement>('#qty-input');
const qtyYesButton = requireElement<HTMLButtonElement>('#qty-yes');
const qtyNoButton = requireElement<HTMLButtonElement>('#qty-no');
const mainMenuEl = requireElement<HTMLElement>('#main-menu');
const mainMenuContentEl = requireElement<HTMLElement>('#main-menu-content');
const eventArtEl = requireElement<HTMLElement>('#event-art');
const figurePortrait = requireElement<HTMLImageElement>('#figure-portrait');
figurePortrait.addEventListener('load', () => figureButton.classList.add('has-portrait'));
figurePortrait.addEventListener('error', () => figurePortrait.remove());
installArtDecor();
applySceneBackdrop(mainMenuEl, world.pathId);
applySceneBackdrop(pathPickerEl, world.pathId);
applySceneBackdrop(endingEl, world.pathId);
const animator = new SceneAnimator({
  layer: requireElement<HTMLElement>('#anim-layer'),
  canvas: requireElement<HTMLCanvasElement>('#anim-canvas'),
  hint: requireElement<HTMLElement>('#anim-hint'),
});
document.documentElement.classList.toggle('fx-calm', !animator.effectiveEnabled());

interface GuideInfo {
  /** 当前活动地图里第一个可定位的指引地点，地图上用金环标出 */
  primaryNode: string | null;
  /** 各任务步骤的指引：key 为 `${questId}#${taskId}` */
  byTask: Map<string, TaskGuidance>;
}

let guideMemo: { state: GameState; info: GuideInfo } | null = null;

/** 按当前状态计算各活动任务的步骤指引；同一份状态只算一次 */
function guideInfo(): GuideInfo {
  if (guideMemo && guideMemo.state === state) return guideMemo.info;

  const active = activeMap(world, state);
  const byTask = new Map<string, TaskGuidance>();
  let primaryNode: string | null = null;

  for (const def of world.quests) {
    const record = state.quests[def.id];
    if (record?.status !== 'active') continue;
    for (const task of questTasks(def)) {
      if ((record.progress[task.id] ?? 0) >= task.count) continue;
      const guidance = questTaskGuidance(task, world, state);
      if (!guidance) continue;
      byTask.set(`${def.id}#${task.id}`, guidance);
      if (
        primaryNode === null &&
        guidance.nodeId &&
        active.graph.nodes[guidance.nodeId] &&
        state.nodes[guidance.nodeId]
      ) {
        primaryNode = guidance.nodeId;
      }
    }
  }

  const info: GuideInfo = { primaryNode, byTask };
  guideMemo = { state, info };
  return info;
}

/** 把镜头移到任务目标或人物所在地，并选中该地点 */
function focusNode(nodeId: string): void {
  const active = activeMap(world, state);
  if (!active.graph.nodes[nodeId] || !state.nodes[nodeId]) {
    pushBubble('尚不知此处方位，先沿已知路径探访', 'notice');
    return;
  }
  closeDrawer();
  selected = nodeId;
  view.setScene(scene());
  view.focus(nodeId);
  renderNodeMenu();
}

function scene(): MapScene {
  const active = activeMap(world, state);
  return {
    map: active.graph,
    layout: layoutFor(active.id, active.graph),
    progress: state.nodes,
    location: state.location,
    selected,
    guide: guideInfo().primaryNode,
    terrainSeed: TERRAIN_SEED,
    ambience: ambienceAt(performance.now() / 1000),
    style,
    /** Phase 2：仅主地图叠场景底层（灵山有映射），秘境与其他仙途回退代码天空 */
    sceneBackdrop: state.submapId ? null : sceneSrcFor(world.pathId),
  };
}

function revealed(): string[] {
  const allowed = visibleNodes(world, state);
  return Object.keys(state.nodes).filter(
    (nodeId) => allowed.has(nodeId) && state.nodes[nodeId]?.explore !== 'unknown',
  );
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function row(label: string, value: string): HTMLElement {
  const line = el('div', 'row');
  line.append(el('span', 'label', label), el('span', 'value', value));
  return line;
}

function sectionTitle(text: string): HTMLElement {
  return el('h2', 'section-title', text);
}

/** 行动/配方按钮标题：命中图标白名单时在名称前嵌小图标，未命中保持纯文字 */
function actionName(text: string, defId: string | null | undefined): HTMLElement {
  const wrap = el('span', 'action-name');
  const icon = decorativeImage(itemIconSrc(defId), 'action-icon');
  if (icon) wrap.append(icon);
  wrap.append(document.createTextNode(text));
  return wrap;
}

function fmt(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function readTarget(current: GameState, target: string): number {
  switch (target) {
    case 'g.xiuwei':
      return current.xiuwei;
    case 'g.dandu':
      return current.dandu;
    case 'g.day':
      return current.day;
    case 'g.attrs.xianli':
      return current.attrs.xianli;
    case 'g.attrs.fali':
      return current.attrs.fali;
    case 'g.attrs.lingshi':
      return current.attrs.lingshi;
    case 'g.attrs.xinjing':
      return current.attrs.xinjing;
    case 'g.attrs.xinmo':
      return current.attrs.xinmo;
    default:
      return 0;
  }
}

function diffState(before: GameState, after: GameState): EffectDelta[] {
  return TRACKED_TARGETS.map((target) => ({
    target,
    before: readTarget(before, target),
    after: readTarget(after, target),
  })).filter((delta) => delta.after !== delta.before);
}

function pushBubble(text: string, kind: 'gain' | 'loss' | 'notice'): void {
  const bubble = el('div', `bubble ${kind}`, text);
  bubblesEl.append(bubble);
  bubble.addEventListener('animationend', () => bubble.remove());
}

function itemName(target: string): string | null {
  if (!target.startsWith('item.')) return null;
  return world.items[target.slice(5)]?.name ?? null;
}

/** 把一条数值变化写成可读文本；大道印记与物品奖励有各自的写法 */
function describeDelta(delta: EffectDelta): string {
  if (delta.target.startsWith('mark.')) {
    const name = world.marks.find((mark) => mark.id === delta.target.slice(5))?.name;
    return name ? `领悟 ${name}` : '';
  }

  const label = TARGET_LABEL[delta.target] ?? itemName(delta.target);
  if (!label) return '';

  const diff = delta.after - delta.before;
  if (diff === 0) return '';
  return `${label} ${diff > 0 ? '+' : ''}${fmt(diff)}`;
}

function pushBubbles(deltas: readonly EffectDelta[]): void {
  for (const delta of deltas) {
    const text = describeDelta(delta);
    if (!text) continue;
    pushBubble(text, delta.after >= delta.before ? 'gain' : 'loss');
  }
}

function pushNotices(notices: readonly string[]): void {
  for (const notice of notices) pushBubble(notice, 'notice');
}

function chip(label: string, value: string, className = ''): HTMLElement {
  const box = el('div', className ? `chip ${className}` : 'chip');
  box.append(el('span', 'chip-label', label), el('span', 'chip-value', value));
  return box;
}

function progressChip(label: string, value: number, max: number, className = ''): HTMLElement {
  const box = el('div', className ? `chip chip-progress ${className}` : 'chip chip-progress');
  const bar = el('span', 'bar');
  const fill = el('span', 'bar-fill');
  fill.style.width = `${Math.min(100, (value / Math.max(1, max)) * 100).toFixed(1)}%`;
  bar.append(fill);
  const compact = max >= 100 ? `${Math.floor(value)}/${Math.round(max)}` : `${fmt(value)}/${fmt(max)}`;
  box.append(el('span', 'chip-label', label), bar, el('span', 'chip-value', compact));
  return box;
}

function renderTopBar(): void {
  const attrs = state.attrs;
  const tide = tideInfo(state, world);
  topBarEl.replaceChildren(
    pathChip(),
    chip('境界', realmName(state.realm), 'chip-realm'),
    progressChip('修为', state.xiuwei, xiuweiNeed(state.realm)),
    chip('仙力', `${fmt(attrs.xianli)}/${fmt(attrs.xianliMax)}`, 'chip-xianli'),
    chip('气力', `${fmt(attrs.qili)}/${fmt(attrs.qiliMax)}`, 'chip-qili'),
    chip('灵石', fmt(attrs.lingshi), 'chip-lingshi'),
    chip('岁月', `第${tideDayNumber(state)}日`, 'chip-day'),
    ...(tide ? [tideChip(tide)] : []),
    speedChip(),
    soundChip(),
    drawerChip(),
    menuChip(),
  );

  if (breakthroughOdds(state, world).eligible) {
    const button = el('button', 'chip chip-button chip-ready');
    button.type = 'button';
    button.append(el('span', 'chip-label', '突破'), el('span', 'chip-value', '可冲击'));
    button.addEventListener('click', () => {
      breakthroughDialog = true;
      renderEvent();
    });
    topBarEl.append(button);
  }
}

function tideChip(tide: { value: 0 | 1; label: string; daysToSwitch: number }): HTMLElement {
  const node = chip('潮位', tide.label, 'chip-tide');
  node.title = `当前第${tideDayNumber(state)}日，${tide.label}，距下次转潮还有 ${tide.daysToSwitch} 日`;
  return node;
}

function pathChip(): HTMLElement {
  const button = el('button', 'chip chip-button chip-path');
  button.type = 'button';
  button.title = '另择仙途（会重新开局）';
  button.append(el('span', 'chip-label', '仙途'), el('span', 'chip-value', world.pathName));
  button.addEventListener('click', () => openPathPicker());
  return button;
}

function soundChip(): HTMLElement {
  const button = el('button', 'chip chip-button chip-sound');
  button.type = 'button';
  button.title = '切换音效';
  button.append(el('span', 'chip-label', '音效'), el('span', 'chip-value', audio.isMuted() ? '关' : '开'));
  button.addEventListener('click', toggleSound);
  return button;
}

function toggleSound(): void {
  audio.unlock();
  audio.setMuted(!audio.isMuted());
  /** 开启时响一声，让玩家确认音效确实可用 */
  if (!audio.isMuted()) audio.play('notice');
  renderTopBar();
  if (menuView === 'settings') renderMenu();
}

function speedChip(): HTMLElement {
  const max = maxSpeedFor(state.realm);
  const button = el('button', 'chip chip-button chip-speed');
  button.type = 'button';
  button.title = max > 1 ? '切换倍速' : '突破至筑基后解锁更高倍速';
  button.append(el('span', 'chip-label', '倍速'), el('span', 'chip-value', `${state.speed}×`));
  button.addEventListener('click', cycleSpeed);
  return button;
}

function drawerChip(): HTMLElement {
  const button = el('button', 'chip chip-button chip-drawer');
  button.type = 'button';
  button.id = 'drawer-open';
  button.title = '卷宗：完整任务、故人、地方、目标与图鉴';
  button.append(el('span', 'chip-label', '卷宗'));
  button.addEventListener('click', () => openDrawer());
  return button;
}

function menuChip(): HTMLElement {
  const button = el('button', 'chip chip-button chip-menu');
  button.type = 'button';
  button.title = '主菜单';
  button.textContent = '菜单';
  button.addEventListener('click', () => openMenu('pause'));
  return button;
}

function cycleSpeed(): void {
  const tiers: readonly SpeedTier[] = [1, 4, 16];
  const allowed = tiers.filter((tier) => tier <= maxSpeedFor(state.realm));
  const index = allowed.indexOf(state.speed);
  const next = allowed[(index + 1) % allowed.length] ?? 1;

  state = { ...state, speed: next };
  persist();
  renderTopBar();
}

function renderStats(): void {
  const modulesEl = heroPanelView.modulesEl;
  const scrollEl = heroPanelView.scrollEl;
  const prevScroll = scrollEl.scrollTop;
  const prevLeft = modulesEl.scrollLeft;
  const bodyScrollTops = new Map<string, number>();
  for (const mod of Array.from(modulesEl.querySelectorAll<HTMLElement>("[data-module-key]"))) {
    const key = mod.dataset.moduleKey;
    const body = mod.querySelector<HTMLElement>(".hero-module-body");
    if (key && body) bodyScrollTops.set(key, body.scrollTop);
  }
  modulesEl.replaceChildren();
  heroPanelView.daotuBarEl.replaceChildren();

  const attrs = state.attrs;
  const daotu = daotuOf(state, world);
  const tideStatus = tideInfo(state, world);
  const tideText = tideStatus
    ? `${tideStatus.label} · 第${tideDayNumber(state)}日（${tideStatus.daysToSwitch}日后转潮）`
    : "此地无潮汐";
  heroPanelView.update({
    pathName: world.pathName,
    daotuName: daotu?.name ?? state.daotuId,
    life: state.life,
    dayText: `第 ${tideDayNumber(state)} 日`,
    realm: realmName(state.realm),
    leftStats: [
      { label: "修为", value: `${fmt(state.xiuwei)} / ${fmt(xiuweiNeed(state.realm))}` },
      { label: "气力", value: `${fmt(attrs.qili)} / ${fmt(attrs.qiliMax)}` },
      { label: "心境", value: fmt(attrs.xinjing) },
    ],
    rightStats: [
      { label: "法力", value: `${fmt(attrs.fali)} / ${fmt(attrs.faliMax)}` },
      { label: "灵石", value: fmt(attrs.lingshi) },
      { label: "仙力", value: `${fmt(attrs.xianli)} / ${fmt(attrs.xianliMax)}` },
    ],
    tide: tideText,
    note: `丹毒 ${fmt(state.dandu)}/100 · 心魔 ${fmt(attrs.xinmo)} · 属性随境界与道途增减`,
  });
  if (heroTooltipVisible || heroTooltipEl.classList.contains("is-visible")) updateHeroTooltip();

  // 「改修道途」紧邻角色立绘下方
  const actionsEl = heroPanelView.daotuBarEl;
  if (daotu?.description) actionsEl.append(el("p", "hero-daotu-desc", daotu.description));
  if (world.daotu.length > 1) {
    const daotuRow = el("div", "actions persistent hero-daotu-switch");
    for (const option of world.daotu) {
      const button = el("button", option.id === state.daotuId ? "mini active" : "mini", option.name);
      button.type = "button";
      button.addEventListener("click", () => switchDaotu(option.id));
      daotuRow.append(button);
    }
    actionsEl.append(daotuRow);
    actionsEl.append(el("div", "hero-switch-hint", "改修：仅大境初期，每个大境一次；修为清零，仙力与心境受损"));
  }

  // 横向滑动属性分区（每个分区标题固定、内容区可独立细滚动）
  const moduleScrollSyncs: Array<() => void> = [];
  const makeModule = (key: string, title: string, extraClass = ""): HTMLElement => {
    const box = el("section", extraClass ? `hero-module ${extraClass}` : "hero-module");
    box.dataset.moduleKey = key;
    if (title) box.append(sectionTitle(title));
    const { wrap, body, sync } = createModuleScrollWrap(document);
    moduleScrollSyncs.push(sync);
    box.append(wrap);
    modulesEl.append(box);
    return body;
  };

  const artsBody = makeModule("arts", "百艺");
  for (const art of world.arts) artsBody.append(row(art.name, `Lv.${artLevel(state, art.id)}`));

  const equipBody = makeModule("equip", "装备");
  for (const [slotLabel, uid] of [
    ["兵器", state.equipment.weapon],
    ["法宝", state.equipment.artifact],
  ] as const) {
    const item = uid ? state.inventory.find((entry) => entry.uid === uid) : undefined;
    const def = item ? world.items[item.defId] : undefined;
    equipBody.append(row(slotLabel, item && def ? `${QUALITY_LABEL[item.quality]}·${def.name}` : "无"));
  }

  const techBody = makeModule("tech", "功法");
  const techniqueCap = techniqueSlotCap(state, world);
  techBody.append(row("已学", `${state.techniques.length} / ${Number.isFinite(techniqueCap) ? techniqueCap : "无上限"}`));
  for (const techniqueId of state.techniques) {
    const technique = world.techniques.find((candidate) => candidate.id === techniqueId);
    if (!technique) continue;
    techBody.append(row(technique.name, technique.active ? "主动" : "被动"));
    if (technique.active) {
      techBody.append(el("div", "quest-task", `${technique.active.label}：${technique.active.description}（冷却 ${technique.active.cooldown ?? 1} 回合）`));
    }
  }

  if (state.marks.length > 0) {
    const marksBody = makeModule("marks", "大道印记");
    for (const markId of state.marks) {
      const mark = world.marks.find((candidate) => candidate.id === markId);
      if (mark) marksBody.append(row(mark.name, ""));
    }
  }

  const legacyBody = makeModule("legacy", "轮回传承");
  legacyBody.append(row("道韵", String(state.legacy)), row("世数", `第 ${state.life} 世`));
  if (world.legacyUpgrades.length > 0) {
    for (const upgrade of world.legacyUpgrades) {
      const rank = state.legacyRanks[upgrade.id] ?? 0;
      const maxed = rank >= upgrade.maxRank;
      const cost = upgrade.cost[rank] ?? 0;
      const line = el("div", "item");
      line.append(el("span", "item-name", `${upgrade.name} · ${rank}/${upgrade.maxRank}`), el("small", "item-affix", upgrade.description));
      const button = el("button", "mini", maxed ? "已满阶" : `提升（${cost} 道韵）`);
      button.type = "button";
      button.disabled = maxed || state.legacy < cost;
      button.dataset.legacyId = upgrade.id;
      button.title = maxed ? "已达上限" : `消耗 ${cost} 道韵提升一阶`;
      button.addEventListener("click", () => runBuyLegacy(upgrade.id));
      line.append(button);
      legacyBody.append(line);
    }
  } else {
    legacyBody.append(el("div", "quest-task", "转世与达成目标可得道韵，用以兑换传承。"));
  }

  const assignedPuppets = Object.entries(state.puppets);
  if (assignedPuppets.length > 0) {
    const puppetBody = makeModule("puppets", "傀儡");
    for (const [nodeId, record] of assignedPuppets) {
      const def = world.items[record.item.defId];
      if (!def?.puppet) continue;
      const status = puppetStatus(state, world, nodeId) ?? "working";
      const nodeName = world.map.nodes[nodeId]?.name ?? nodeId;
      const bufferText = Object.entries(record.buffer)
        .filter(([, count]) => count > 0)
        .map(([itemId, count]) => `${world.items[itemId]?.name ?? itemId}×${count}`)
        .join(" ");
      const line = el("div", "item");
      line.append(
        el("span", "item-name", `${def.name} · ${nodeName}`),
        el("small", "item-affix", `${PUPPET_STATUS_LABEL[status]} · 已工作 ${record.workedDays}/${def.puppet.maxDays} 日 · 本轮 ${record.cycleProgress}/${def.puppet.cycleDays} 日${bufferText ? ` · 待取 ${bufferText}` : ""}`),
      );
      const button = el("button", "mini", "召回");
      button.dataset.recallNode = nodeId;
      button.addEventListener("click", () => runRecallPuppet(nodeId));
      line.append(button);
      puppetBody.append(line);
    }
  }

  const formation = activeFormation(state, world);
  if (formation?.def.formation) {
    const formBody = makeModule("formation", "阵法");
    formBody.append(row(formation.def.name, `余 ${formation.remainingDays} 日`));
    const bonuses = formation.def.formation.modifiers
      .map((modifier) => `${MODIFIER_LABEL[modifier.target] ?? modifier.target}${percent(modifier.value)}`)
      .join(" ");
    formBody.append(el("div", "quest-task", `所在之地：${bonuses}`));
  }

  const bondedRecord = state.bonded;
  const bondedItem = bondedRecord ? state.inventory.find((item) => item.uid === bondedRecord.uid) : undefined;
  const bondedDef = bondedItem ? world.items[bondedItem.defId] : undefined;
  if (bondedRecord && bondedItem && bondedDef) {
    const bondBody = makeModule("bond", "本命法器");
    const bonus = bondedBonus(bondedRecord.nurture);
    const active = supportsBond(state, world);
    bondBody.append(row(`${QUALITY_LABEL[bondedItem.quality]}·${bondedDef.name}`, `蕴养 ${bondedRecord.nurture} / ${nurtureCap(state.realm)}`));
    const bonusText = `修为 +${(bonus.cultivation * 100).toFixed(1)}% · 突破 +${(bonus.breakthrough * 100).toFixed(1)}%`;
    bondBody.append(el("div", "quest-task", active ? (bonus.steps > 0 ? `${bonusText}（${bonus.steps} 档）` : "蕴养满 5 点后生效") : "当前道途不生效"));
  }

  const strategyBody = makeModule("strategy", "自律策略", "hero-module-strategy");
  const strategyDetails = el("details", "strategy-details") as HTMLDetailsElement;
  strategyDetails.id = "stats-strategy-details";
  strategyDetails.open = strategySectionOpen;
  strategyDetails.addEventListener("toggle", () => {
    strategySectionOpen = strategyDetails.open;
  });
  strategyDetails.append(el("summary", "strategy-summary", "展开 / 收起规则"), strategyPanel.element);
  strategyBody.append(strategyDetails);
  refreshStrategyPanel();

  const bagBody = makeModule("bag", "行囊", "hero-module-bag");
  if (state.inventory.length === 0) {
    bagBody.append(el("div", "row bag-empty", "空"));
  } else {
    const bagList = el("div", "hero-bag-list");
    bagBody.append(bagList);
  for (const group of groupInventory(state.inventory, world.items)) {
    const item = group.items[0]!;
    const def = world.items[group.defId];
    if (!def) continue;

    const line = el('div', 'item');
    const icon = decorativeImage(itemIconSrc(def.id), 'item-icon');
    if (icon) line.append(icon);
    const name = el('span', 'item-name', `${QUALITY_LABEL[group.quality]}·${def.name}`);
    line.append(name);
    line.append(el('span', 'item-count', `×${group.count}`));
    const affixes = item.affixes.map((picked) => affixText(picked)).join(' ');
    if (affixes) line.append(el('small', 'item-affix', affixes));

    if (def.kind === 'pill' || def.kind === 'talisman') {
      const verb = def.kind === 'talisman' ? '使用' : '服用';
      const button = el('button', 'mini', verb);
      button.addEventListener('click', () => {
        if (group.count > 1) openQuantityDialog(group, def, verb);
        else runUseItem(item.uid);
      });
      line.append(button);
    }

    if (def.kind === 'weapon' || def.kind === 'artifact') {
      const slotUid = def.kind === 'weapon' ? state.equipment.weapon : state.equipment.artifact;
      const equipped = slotUid === item.uid;
      const button = el('button', 'mini', equipped ? '已装备' : '装备');
      button.disabled = equipped;
      button.addEventListener('click', () => runEquip(item.uid));
      line.append(button);

      if (def.kind === 'weapon' && supportsBond(state, world)) {
        const isBonded = state.bonded?.uid === item.uid;
        const bondedElsewhere = Boolean(state.bonded && state.bonded.uid !== item.uid);
        const bondButton = el(
          'button',
          'mini',
          isBonded ? '本命' : bondedElsewhere ? '改绑本命' : '设为本命',
        );
        bondButton.disabled = isBonded;
        bondButton.dataset.bondUid = item.uid;
        bondButton.title = isBonded
          ? '已是本命法器'
          : bondedElsewhere
            ? `改绑耗灵石 ${BOND_TRANSFER_COST.lingshi}、气力 ${BOND_TRANSFER_COST.qili}、${BOND_TRANSFER_COST.days} 日，蕴养减半`
            : '首次绑定免费；锻造成功 +2、重铸成功 +1 蕴养';
        bondButton.addEventListener('click', () => runBind(item.uid));
        line.append(bondButton);
      }
    }

    if (def.kind === 'manual') {
      const button = el('button', 'mini', '研读');
      button.addEventListener('click', () => runLearn(item.uid));
      line.append(button);
    }

    bagList.append(line);
  }
  }
  // 恢复横滑位置与内滚动位置，避免每秒刷新跳回左侧
  for (const mod of Array.from(modulesEl.querySelectorAll<HTMLElement>("[data-module-key]"))) {
    const key = mod.dataset.moduleKey;
    const body = mod.querySelector<HTMLElement>(".hero-module-body");
    if (key && body && bodyScrollTops.has(key)) body.scrollTop = bodyScrollTops.get(key)!;
  }
  modulesEl.scrollLeft = prevLeft;
  for (const sync of moduleScrollSyncs) sync();
  heroPanelView.syncRailIndicator();
  window.requestAnimationFrame(() => { heroPanelView.syncRailIndicator(); for (const sync of moduleScrollSyncs) sync(); });
  scrollEl.scrollTop = prevScroll;
}

function renderQuests(): void {
  const active = world.quests.filter((def) => state.quests[def.id]?.status === 'active');
  panelAvailable.quests = active.length > 0;
  panelBadges.quests = active.length > 0 ? String(active.length) : '';
  questBrief = null;
  const prevScroll = questListEl.scrollTop;
  questListEl.replaceChildren();
  if (active.length === 0) {
    syncSidePanels();
    return;
  }

  const guide = guideInfo();
  const activeGraph = activeMap(world, state).graph;

  for (const def of active) {
    const view = questView(def, state.quests[def.id]?.progress);
    const item = el('div', 'quest');
    const heading =
      view.chapter !== null && view.ring !== null
        ? `${view.title}（第${view.chapter}章 · ${view.ring}环）`
        : view.title;
    item.append(el('h3', 'quest-title', heading));
    const shortTitle =
      view.chapter !== null && view.ring !== null
        ? `第${view.chapter}章·${view.ring}环 ${view.title}`
        : view.title;

    for (const objective of view.objectives) {
      if (objective.title) item.append(el('div', 'quest-objective', objective.title));
      for (const task of objective.tasks) {
        const line = el('div', task.done ? 'quest-task done' : 'quest-task');
        line.append(
          el('span', 'quest-mark', task.done ? '◆' : '◇'),
          el('span', 'quest-label', task.text ? `${task.label} ${task.text}` : task.label),
        );
        item.append(line);
      }
      const objectiveDef = def.objectives?.find((candidate) => candidate.id === objective.id);
      for (const taskDef of objectiveDef?.tasks ?? []) {
        const record = state.quests[def.id];
        if ((record?.progress[taskDef.id] ?? 0) >= taskDef.count) continue;
        const guidance = guide.byTask.get(`${def.id}#${taskDef.id}`);
        const targetNode = guidance?.nodeId ?? null;
        const canLocate =
          targetNode !== null &&
          Boolean(activeGraph.nodes[targetNode]) &&
          Boolean(state.nodes[targetNode]);
        if (!questBrief) {
          questBrief = {
            title: shortTitle,
            step: guidance?.text ?? taskDef.label,
            nodeId: canLocate ? targetNode : null,
          };
        }
        if (!guidance) continue;

        if (canLocate && targetNode) {
          const button = el('button', 'quest-guide', `↳ ${guidance.text}`);
          button.type = 'button';
          button.dataset.guideNode = targetNode;
          button.title = '点击定位到目标地点';
          button.addEventListener('click', () => focusNode(targetNode));
          item.append(button);
        } else {
          item.append(el('div', 'quest-guide', `↳ ${guidance.text}`));
        }
      }
    }
    if (!questBrief && view.title) {
      questBrief = { title: shortTitle, step: '任务进行中', nodeId: null };
    }
    questListEl.append(item);
  }
  questListEl.scrollTop = prevScroll;
  syncSidePanels();
}

function renderPeople(): void {
  const views = world.npcs
    .map((def) => npcView(def, state.npcs[def.id]))
    .filter((view): view is NpcView => view !== null);

  panelAvailable.people = views.length > 0;
  panelBadges.people = views.length > 0 ? String(views.length) : '';
  const prevScroll = peopleListEl.scrollTop;
  peopleListEl.replaceChildren();
  if (views.length === 0) {
    syncSidePanels();
    return;
  }

  for (const view of views) {
    const item = el('div', 'quest');
    const head = el('div', 'quest-head');
    const avatar = decorativeImage(portraitSrcForNpc(view.id), 'people-avatar');
    if (avatar) head.append(avatar);
    head.append(el('h3', 'quest-title', `${view.name} · ${view.role}`));
    item.append(head);

    const line = el('div', view.alive ? 'quest-task' : 'quest-task done');
    line.append(
      el('span', 'quest-mark', view.alive ? '◇' : '◆'),
      el('span', 'quest-label', `${view.alive ? '健在' : '已坐化'} · ${relationTier(view.relation)}`),
    );
    item.append(line);
    item.append(
      el('div', 'quest-task', `${realmName(view.realm)} · 最后相见：第 ${view.lastSeenDay} 日`),
    );

    /** 只有人在此处、且尚在世时才能当面交谈；对话卡按 talk:<npcId> 建池 */
    const def = world.npcs.find((candidate) => candidate.id === view.id);
    const place = def ? nodePlaceLabel(world, def.node) : null;
    if (def && place) {
      item.append(
        el(
          'div',
          def.node === state.location ? 'quest-task done' : 'quest-task',
          def.node === state.location ? `正在此处 · ${place}` : `所在：${place}`,
        ),
      );
    }

    if (view.alive && def?.node === state.location) {
      const talk = el('button', 'mini', '交谈');
      talk.dataset.talkNpc = view.id;
      talk.addEventListener('click', () => openDialogue(view.id));
      item.append(talk);
    } else if (view.alive && def && def.node !== state.location) {
      const locate = def.node && activeMap(world, state).graph.nodes[def.node] && state.nodes[def.node];
      if (locate) {
        const visit = el('button', 'mini', '寻访');
        visit.dataset.visitNpc = view.id;
        visit.title = `在地图上定位 ${def.name}`;
        visit.addEventListener('click', () => focusNode(def.node));
        item.append(visit);
      }
    }
    peopleListEl.append(item);
  }
  peopleListEl.scrollTop = prevScroll;
  syncSidePanels();
}

/**
 * 当面交谈：按 talk:<npcId> 从对话卡里抽一张，借事件卡展示。
 * 对话不推进修仙日、不写入存档（刷新即散），选项效果仍走事件引擎结算。
 */
function openDialogue(npcId: string): void {
  if (pending || resultView) return;

  const def = world.npcs.find((candidate) => candidate.id === npcId);
  if (!def || def.node !== state.location) {
    pushBubble('此人不在此处', 'notice');
    return;
  }
  if (state.npcs[npcId]?.alive === false) {
    pushBubble('斯人已逝', 'notice');
    return;
  }

  const rng = new Rng(state.rng);
  /** 对话卡抽尽或条件未满足时走兜底寒暄，保证 talk 类任务不会卡死 */
  const card = pickDialogue(state, world, npcId, rng) ?? fallbackDialogue(npcId, def.name);

  const placeName = activeMap(world, state).graph.nodes[state.location]?.name ?? state.location;
  const dialogue: PendingEvent = {
    def: asEvent(card),
    view: presentDialogue(state, card, def.name, placeName, activeWorld(world, state)),
    remainingDays: 0,
    pools: [],
    cultivation: 0,
    eventChance: 0,
    minGap: 0,
    npcName: def.name,
    dialogue: true,
    npcId,
  };

  closeDrawer();
  commit({ ...state, rng: rng.snapshot() }, dialogue);
}

function renderCodex(): void {
  const progress = codexProgress(state, world);
  const found =
    progress.items.found + progress.affixes.found + progress.nodes.found + progress.events.found;
  const total =
    progress.items.total + progress.affixes.total + progress.nodes.total + progress.events.total;

  panelAvailable.codex = true;
  panelBadges.codex = `${found}/${total}`;
  const prevScroll = codexListEl.scrollTop;
  codexListEl.replaceChildren();

  const line = (label: string, value: string, done: boolean): void => {
    const row = el('div', done ? 'quest-task done' : 'quest-task');
    row.append(el('span', 'quest-mark', done ? '◆' : '◇'), el('span', 'quest-label', `${label} ${value}`));
    codexListEl.append(row);
  };

  line('物品', `${progress.items.found}/${progress.items.total}`, progress.items.found > 0);
  line('词条', `${progress.affixes.found}/${progress.affixes.total}`, progress.affixes.found > 0);
  line('地点', `${progress.nodes.found}/${progress.nodes.total}`, progress.nodes.found > 0);
  line('事件', `${progress.events.found}/${progress.events.total}`, progress.events.found > 0);

  if (state.pastLives.length > 0) {
    codexListEl.append(el('h3', 'quest-title', '前世录'));
    for (const life of state.pastLives) {
      line(`第 ${life.life} 世`, `${realmName(life.realm)} · ${life.days} 日 · ${life.cause}`, true);
    }
  }
  codexListEl.scrollTop = prevScroll;
  syncSidePanels();
}

function renderGoals(): void {
  const statuses = goalStatuses(state, world);
  const unlocked = statuses.filter((status) => status.unlockedDay !== null).length;
  const steps = nextSteps(state, world);
  panelAvailable.goals = true;
  panelBadges.goals = statuses.length > 0 ? `${unlocked}/${statuses.length}` : '指引';
  const prevScroll = goalsListEl.scrollTop;
  goalsListEl.replaceChildren();

  if (steps.length > 0) {
    goalsListEl.append(el('h3', 'quest-title', '下一步'));
    for (const step of steps) {
      const line = el('div', 'quest-task');
      line.dataset.stepKind = step.kind;
      line.append(el('span', 'quest-mark', '↳'), el('span', 'quest-label', step.text));
      goalsListEl.append(line);
      const nodeId = step.nodeId;
      if (nodeId && activeMap(world, state).graph.nodes[nodeId] && state.nodes[nodeId]) {
        const button = el('button', 'quest-guide', '↳ 点击定位目标地点');
        button.type = 'button';
        button.dataset.goalNode = nodeId;
        button.title = '点击定位到目标地点';
        button.addEventListener('click', () => focusNode(nodeId));
        goalsListEl.append(button);
      }
    }
  }

  const groups: readonly [GoalKind, string][] = [
    ['milestone', '里程碑'],
    ['achievement', '成就'],
    ['codex', '图鉴目标'],
    ['goal', '长线目标'],
  ];
  for (const [kind, label] of groups) {
    const list = statuses.filter((status) => status.def.kind === kind);
    if (list.length === 0) continue;
    const doneCount = list.filter((status) => status.unlockedDay !== null).length;
    goalsListEl.append(el('h3', 'quest-title', `${label} ${doneCount}/${list.length}`));
    for (const status of list) {
      const done = status.unlockedDay !== null;
      const rowEl = el('div', done ? 'quest-task done' : 'quest-task');
      rowEl.dataset.goalId = status.def.id;
      rowEl.title = status.def.description;
      const progressText = done
        ? `已达成 · 第 ${status.unlockedDay} 日`
        : `${Math.floor(status.current)}/${status.target}`;
      rowEl.append(
        el('span', 'quest-mark', done ? '◆' : '◇'),
        el('span', 'quest-label', `${status.def.title} · ${progressText}`),
      );
      goalsListEl.append(rowEl);
    }
  }

  if (world.cycleNotes.length > 0) {
    goalsListEl.append(el('h3', 'quest-title', '轮回说明'));
    for (const note of world.cycleNotes) {
      goalsListEl.append(el('div', 'quest-task', note));
    }
  }
  goalsListEl.scrollTop = prevScroll;
  syncSidePanels();
}

function localNodeName(nodeId: string): string {
  return activeMap(world, state).graph.nodes[nodeId]?.name ?? nodeId;
}

function localNpcName(npcId: string): string {
  return world.npcs.find((npc) => npc.id === npcId)?.name ?? npcId;
}

function appendLocalLocate(parent: HTMLElement, nodeId: string, text: string): void {
  if (!activeMap(world, state).graph.nodes[nodeId]) return;
  const button = el('button', 'quest-guide', text);
  button.type = 'button';
  button.dataset.locateNode = nodeId;
  button.title = '点击定位到该地点';
  button.addEventListener('click', () => focusNode(nodeId));
  parent.append(button);
}

/** 卷宗「地方」页签（C-020）：地方声望 / 地方委托 / 地方事件循环；当前地图无循环内容时隐藏页签 */
function renderLocal(): void {
  const loops = world.loops;
  const hasLoops = loops.factions.length > 0 || loops.commissions.length > 0 || loops.incidents.length > 0;
  panelAvailable.local = hasLoops;
  panelBadges.local = '';
  const prevScroll = localListEl.scrollTop;
  localListEl.replaceChildren();
  if (!hasLoops) {
    syncSidePanels();
    return;
  }

  const views = loops.commissions.map((def) => commissionView(state, world, def));
  const incidents = loops.incidents.map((def) => incidentView(state, world, def));
  const actionable = views.filter((view) => view.status === 'available' || view.status === 'active').length;
  panelBadges.local = String(actionable);

  if (loops.factions.length > 0) {
    localListEl.append(el('h3', 'quest-title', '地方声望'));
    for (const faction of loops.factions) {
      const renown = state.localRenown[faction.id] ?? 0;
      const tier = factionTier(faction, renown);
      const nextTier = nextFactionTier(faction, renown);
      const row = el('div', 'quest-task');
      row.dataset.factionId = faction.id;
      row.title = faction.description;
      const suffix = nextTier
        ? `${tier.name} · 距下一阶 ${nextTier.value - renown}`
        : `${tier.name} · 已满阶`;
      row.append(
        el('span', 'quest-mark', '◆'),
        el('span', 'quest-label', `${faction.name} ${renown}（${suffix}）`),
      );
      localListEl.append(row);
    }
  }

  if (views.length > 0) {
    localListEl.append(el('h3', 'quest-title', '地方委托'));
    for (const view of views) {
      const def = view.def;
      const card = el('div', 'quest');
      card.dataset.commissionId = def.id;
      const repeat = def.once ? ' · 一次' : def.cooldownDays ? ` · 冷却 ${def.cooldownDays} 日` : ' · 可重复';
      card.append(el('h3', 'quest-title', `${def.title}${repeat}`));
      card.append(el('div', 'quest-task', def.description));

      const faction = loops.factions.find((candidate) => candidate.id === def.faction);
      const metaParts: string[] = [];
      if (faction) metaParts.push(`声望 ${faction.name}${def.renown ? ` +${def.renown}` : ''}`);
      if (def.node) metaParts.push(`地点 ${localNodeName(def.node)}`);
      if (def.npc) metaParts.push(`发布 ${localNpcName(def.npc)}`);
      if (metaParts.length > 0) card.append(el('div', 'quest-task', metaParts.join(' · ')));

      if (view.status === 'active') {
        const lines = commissionTaskLines(def, view.progress);
        for (const line of lines) {
          const row = el('div', line.done ? 'quest-task done' : 'quest-task');
          const suffix = line.task.count > 1 ? ` ${line.value}/${line.task.count}` : '';
          row.append(
            el('span', 'quest-mark', line.done ? '◆' : '◇'),
            el('span', 'quest-label', `${line.task.label}${suffix}`),
          );
          card.append(row);
        }
        const firstUndone = lines.find((line) => !line.done);
        if (firstUndone) {
          const guidance = questTaskGuidance(firstUndone.task, world, state);
          if (guidance) {
            card.append(el('div', 'quest-task', `↳ ${guidance.text}`));
            if (guidance.nodeId) appendLocalLocate(card, guidance.nodeId, '↳ 点击定位目标地点');
          }
        }
      } else if (view.status === 'available') {
        const accept = el('button', 'mini', '接取');
        accept.type = 'button';
        accept.dataset.acceptCommission = def.id;
        accept.title = '接下这项地方委托';
        accept.addEventListener('click', () => runAcceptCommission(def.id));
        card.append(accept);
      } else if (view.status === 'locked') {
        let reason = COMMISSION_BLOCK_TEXT[view.block ?? 'cond'];
        if (view.block === 'renown') {
          const min = def.minRenown ?? 0;
          reason = `需「${faction?.name ?? def.faction}」声望 ${min}（当前 ${state.localRenown[def.faction] ?? 0}）`;
        } else if (view.block === 'location' && def.node) {
          reason = `需前往「${localNodeName(def.node)}」接取`;
        } else if (view.block === 'npc' && def.npc) {
          reason = `需先结识「${localNpcName(def.npc)}」`;
        }
        card.append(el('div', 'quest-task', `↳ ${reason}`));
        if (view.block === 'location' && def.node) {
          appendLocalLocate(card, def.node, '↳ 前往接取地点');
        } else if (view.block === 'npc' && def.npc) {
          const npcNode = world.npcs.find((npc) => npc.id === def.npc)?.node;
          if (npcNode) appendLocalLocate(card, npcNode, '↳ 前往发布人所在');
        }
      } else if (view.status === 'cooldown') {
        const remain = Math.max(0, (view.readyDay ?? state.day) - state.day);
        card.append(el('div', 'quest-task', `↳ 冷却中 · 余 ${remain} 日可再接下`));
      } else {
        const times = view.completedCount > 1 ? `（共 ${view.completedCount} 次）` : '';
        card.append(el('div', 'quest-task done', `◆ 已完成${times}`));
      }
      localListEl.append(card);
    }
  }

  if (incidents.length > 0) {
    localListEl.append(el('h3', 'quest-title', '地方事件'));
    for (const view of incidents) {
      const def = view.def;
      const row = el('div', 'quest-task');
      row.dataset.incidentId = def.id;
      row.dataset.status = view.status;
      row.title = def.description;
      const where = def.node ? `在「${localNodeName(def.node)}」` : '任意地点';
      const how = def.action
        ? `执行「${world.actions[def.action]?.name ?? def.action}」`
        : '执行行动';
      let label = def.title;
      if (view.status === 'ready') {
        label = `${def.title} · 已解锁（${where}${how}）`;
      } else if (view.status === 'locked') {
        if (view.block === 'renown') {
          const faction = loops.factions.find((candidate) => candidate.id === def.faction);
          label = `${def.title} · 需「${faction?.name ?? def.faction}」声望 ${def.minRenown ?? 0}`;
        } else {
          label = `${def.title} · 尚未解锁`;
        }
      } else if (view.status === 'cooldown') {
        label = `${def.title} · 冷却中 余 ${view.remainingDays} 日`;
      } else {
        label = `${def.title} · 已完成`;
      }
      row.append(
        el('span', 'quest-mark', view.status === 'ready' ? '◆' : '◇'),
        el('span', 'quest-label', label),
      );
      localListEl.append(row);
    }
  }
  localListEl.scrollTop = prevScroll;
  syncSidePanels();
}

function firstAvailableTab(): DrawerTab {
  return DRAWER_TABS.find((key) => panelAvailable[key]) ?? 'goals';
}

/** 同步卷宗页签与面板显隐，并刷新主界面任务简略视窗 */
function syncSidePanels(): void {
  if (!panelAvailable[drawerTab]) drawerTab = firstAvailableTab();
  const panels: Record<DrawerTab, HTMLElement> = {
    quests: questsEl,
    people: peopleEl,
    local: localEl,
    goals: goalsEl,
    codex: codexEl,
  };
  for (const key of DRAWER_TABS) {
    const tab = drawerTabButtons[key];
    tab.hidden = !panelAvailable[key];
    tab.classList.toggle('active', key === drawerTab);
    tab.setAttribute('aria-selected', String(key === drawerTab));
    drawerCountEls[key].textContent = panelBadges[key];
    panels[key].hidden = key !== drawerTab || !panelAvailable[key];
  }
  renderQuestBrief();
}

function renderQuestBrief(): void {
  if (!questBrief) {
    questBriefEl.hidden = true;
    questBriefTitleEl.textContent = '';
    questBriefStepEl.textContent = '';
    questBriefLocateEl.hidden = true;
    delete questBriefLocateEl.dataset.briefNode;
    return;
  }
  questBriefEl.hidden = false;
  questBriefTitleEl.textContent = questBrief.title;
  questBriefStepEl.textContent = questBrief.step;
  if (questBrief.nodeId) {
    questBriefLocateEl.hidden = false;
    questBriefLocateEl.dataset.briefNode = questBrief.nodeId;
  } else {
    questBriefLocateEl.hidden = true;
    delete questBriefLocateEl.dataset.briefNode;
  }
}

function openDrawer(tab?: DrawerTab): void {
  drawerTab = tab && panelAvailable[tab] ? tab : firstAvailableTab();
  closePinnedStats();
  drawerOpen = true;
  syncSidePanels();
  openFullPage(sideDrawerEl);
}

function closeDrawer(): void {
  if (!drawerOpen) return;
  drawerOpen = false;
  closeFullPage(sideDrawerEl);
  view.setScene(scene());
}

function renderEnding(): void {
  if (!isDead(state)) {
    endingEl.hidden = true;
    endingShown = false;
    return;
  }

  if (!endingShown) {
    audio.play('death');
    endingShown = true;
  }

  endingEl.hidden = false;
  endingTitleEl.textContent = state.origin > 0 ? '道躯崩解' : '轮回中断';
  endingTextEl.textContent =
    state.origin > 0
      ? '仙力枯竭，道躯崩解。仙道本源尚存一线，可再入轮回，从头修起。'
      : '仙道本源已尽，轮回中断。这一世就此落幕。';

  endingListEl.replaceChildren(
    el('li', 'delta', `第 ${state.life} 世 · ${realmName(state.realm)} · 活了 ${state.day} 日`),
    el(
      'li',
      'delta',
      `经历事件 ${Object.keys(state.eventLog).length} 次 · 结识故人 ${Object.keys(state.npcs).length} 位`,
    ),
    el('li', 'delta', `转世可得道韵 ${legacyGain(state)}（现有 ${state.legacy}）`),
  );

  endingChoicesEl.replaceChildren();
  if (state.origin > 0) {
    const button = el('button', 'choice', `再入轮回（消耗一点本源，剩余 ${state.origin}）`);
    button.addEventListener('click', doReincarnate);
    endingChoicesEl.append(button);
    return;
  }

  const button = el('button', 'choice', '重新开始');
  button.addEventListener('click', restart);
  endingChoicesEl.append(button);
}

/** 换场景重开一局会话；进出秘境时把落地点当作一次「抵达」，否则 reach 任务会卡住 */
function syncQuestsNow(stateBefore: GameState, signal: QuestSignal): SyncResult {
  let combined = syncQuests(stateBefore, world.quests, signal, world);
  /** 完成当批不会解锁下一环：界面立刻再同步一次，让新任务即时出现在面板上 */
  for (let pass = 0; pass < 3 && combined.completed.length > 0; pass++) {
    const follow = syncQuests(combined.state, world.quests, { kind: 'none' }, world);
    if (follow.completed.length === 0) {
      combined = { ...combined, state: follow.state };
      break;
    }
    combined = {
      state: follow.state,
      completed: [...combined.completed, ...follow.completed],
      rewards: [...combined.rewards, ...follow.rewards],
    };
  }
  /** 地方委托（C-020）：与任务共用同一批信号，完成时把奖励并入同一气泡队列 */
  const local = syncCommissions(combined.state, world, signal);
  return {
    state: local.state,
    completed: combined.completed,
    rewards: [...combined.rewards, ...local.rewards],
  };
}

/** 本地循环变化提示：委托完成与阵营声望变化（比较前后状态，由 commit / 背景推进调用） */
function notifyLocalChanges(before: GameState, after: GameState): void {
  for (const def of world.loops.commissions) {
    const previous = before.commissions[def.id];
    const next = after.commissions[def.id];
    if (previous?.status === 'active' && next !== undefined && next.status !== 'active') {
      pushBubble(`委托完成：${def.title}`, 'gain');
    }
  }
  for (const faction of world.loops.factions) {
    const previous = before.localRenown[faction.id] ?? 0;
    const next = after.localRenown[faction.id] ?? 0;
    if (previous === next) continue;
    const diff = next - previous;
    pushBubble(`${faction.name} ${diff > 0 ? '+' : ''}${fmt(diff)}`, diff > 0 ? 'gain' : 'notice');
  }
}

/** 结算新达成目标：发放道韵 / 效果并提示；无新达成时原样返回 */
function settleAchievements(next: GameState): GameState {
  const outcome = evaluateAchievements(next, world);
  if (outcome.unlocked.length === 0) return outcome.state;

  for (const goal of outcome.unlocked) pushBubble(`达成：${goal.title}`, 'gain');
  pushBubbles(outcome.deltas);
  const gained = outcome.state.legacy - next.legacy;
  if (gained > 0) pushBubble(`道韵 +${gained}`, 'gain');
  audio.play('success');
  return outcome.state;
}

function resetSession(next: GameState, signal: QuestSignal = { kind: 'none' }): void {
  const before = state;
  state = syncQuestsNow(settleAchievements(next), signal).state;
  selected = mobileLayout.matches ? null : state.location;
  pending = null;
  resultView = null;
  breakthroughDialog = false;
  hookQueue.length = 0;
  persist();
  view.setScene(scene());
  frameMap();
  renderHud();
  notifyLocalChanges(before, state);
}

function doReincarnate(): void {
  const before = state;
  const result = reincarnate(state, world, '仙力枯竭', Date.now());
  if (!result.ok) return;
  resetSession(result.state);
  const gained = result.state.legacy - before.legacy;
  if (gained > 0) pushBubble(`轮回道韵 +${gained}`, 'gain');
}

function restart(): void {
  resetSession(newGame());
}

/** 开局选择：没有存档时自动弹出；也可以从顶栏「仙途」随时另择仙途重开 */
let pathPickerOpen = false;
/** 开局道途选择；与仙途一起写入 URL，读档后由存档里的 daotuId 接管 */
let pickedDaotu = resolveDaotuId();

/** 居中二次确认弹窗（不依赖 WebView 原生弹窗）：读取 / 删除 / 覆盖 / 导入 / 重开都走这里 */
interface ConfirmRequest {
  message: string;
  confirmLabel?: string;
  run: () => void;
}
let confirmRequest: ConfirmRequest | null = null;

function openConfirm(request: ConfirmRequest): void {
  confirmRequest = request;
  confirmTextEl.textContent = request.message;
  confirmYesButton.textContent = request.confirmLabel ?? '确认';
  confirmOverlayEl.hidden = false;
  /** 默认聚焦到取消，避免误触破坏性操作 */
  confirmNoButton.focus({ preventScroll: true });
}

function closeConfirm(): void {
  confirmRequest = null;
  confirmOverlayEl.hidden = true;
}

confirmYesButton.addEventListener('click', () => {
  const request = confirmRequest;
  closeConfirm();
  request?.run();
});
confirmNoButton.addEventListener('click', () => closeConfirm());
confirmOverlayEl.addEventListener('click', (event) => {
  if (event.target === confirmOverlayEl) closeConfirm();
});

function renderPathPicker(): void {
  pathIntroEl.textContent = savedGame.ok
    ? '另择仙途会从头开始，当前存档将被新的仙途取代。道途决定修炼方向，日后只能在大境初期改修。'
    : '初入此世，先定身份。各条仙途的起始地图、地点与初始资源各不相同；道途决定修炼方向。';

  const daotu = world.daotu.find((candidate) => candidate.id === pickedDaotu);
  const daotuRow = el('div', 'actions persistent');
  for (const option of world.daotu) {
    const button = el('button', pickedDaotu === option.id ? 'mini active' : 'mini', option.name);
    button.type = 'button';
    button.title = option.description;
    button.addEventListener('click', () => {
      pickedDaotu = option.id;
      renderPathPicker();
    });
    daotuRow.append(button);
  }
  pathDaotuEl.replaceChildren(
    el('div', 'quest-task', `道途 · ${daotu?.description ?? ''}`),
    daotuRow,
  );

  pathGridEl.replaceChildren(
    ...PATHS.map((path) => {
      const current = path.id === world.pathId;
      const card = el('button', current ? 'path-card current' : 'path-card');
      card.type = 'button';
      card.dataset.pathId = path.id;
      card.append(
        el('span', 'path-name', current ? `${path.name}（当前）` : path.name),
        el('span', 'path-summary', path.summary),
        el(
          'span',
          'path-meta',
          `初始仙力 ${Math.round(path.xianli * 100)}% · 法力 ${Math.round(path.fali * 100)}% · 灵石 ${path.lingshi}`,
        ),
      );
      card.addEventListener('click', () => {
        const restartSame = current && pickedDaotu === state.daotuId;
        const run = (): void => {
          if (restartSame) {
            /** 同仙途同道途：不重载页面，直接从头开局 */
            closePathPicker();
            resetSession(newGame(pickedDaotu));
            return;
          }
          /** 换仙途或同仙途换道途：先清掉自动存档再带参数重载，避免旧档忽略新选择 */
          if (savedGame.ok) store.removeItem(SAVE_KEY);
          closePathPicker();
          location.search = `?path=${path.id}&daotu=${pickedDaotu}`;
        };

        if (savedGame.ok) {
          openConfirm({
            message: '当前存档将被新的选择取代，从头开始。继续？',
            confirmLabel: '确认重开',
            run,
          });
          return;
        }
        run();
      });
      return card;
    }),
  );
}

/** 从标题菜单还是暂停菜单进入择仙途；取消时回到对应菜单 */
let pathPickerReturn: 'title' | 'pause' | null = null;

function openPathPicker(returnTo: 'title' | 'pause' | null = null): void {
  pathPickerReturn = returnTo;
  closeConfirm();
  renderPathPicker();
  pathPickerOpen = true;
  pathPickerEl.hidden = false;
  pathPickerEl.querySelector<HTMLElement>('.event-card')?.scrollTo({ top: 0 });
}

function closePathPicker(): void {
  closeConfirm();
  pathPickerOpen = false;
  pathPickerEl.hidden = true;
}

type MenuView = 'closed' | 'title' | 'pause' | 'saves' | 'settings' | 'help';
let menuView: MenuView = 'closed';
/** 存档 / 设置页的返回目标 */
let menuReturn: 'title' | 'pause' = 'title';
/** 百科页的返回目标（标题 / 暂歇 / 设置） */
let helpReturn: 'title' | 'pause' | 'settings' = 'title';
/** 百科面板的界面状态（不入存档） */
let helpUi: { tab: 'entries' | 'tips'; category: HelpCategoryId | 'all'; query: string; entryId: string | null } = {
  tab: 'entries',
  category: 'all',
  query: '',
  entryId: null,
};
let menuNotice: string | null = null;
/** 存档导出 / 导入界面状态（不入存档） */
type TransferNotice = { kind: 'ok' | 'info' | 'error'; text: string };
let transferSource = 'current';
let transferNotice: TransferNotice | null = null;
let importDraft = '';
const IMPORT_ERROR_TEXT: Record<LoadFailure, string> = {
  empty: '导入内容为空',
  malformed: '不是有效的 JSON 文本',
  'not-a-save': '不是三千长生存档',
  'checksum-mismatch': '存档校验和不匹配，可能已损坏或被改动',
  'unsupported-version': '存档版本过新，当前版本暂不支持',
  'invalid-payload': '存档结构不合法',
};

/** 校验导入文本并弹出二次确认；失败只给提示，不触碰任何现有存档 */
function attemptImport(raw: string): void {
  const result = importSave(raw);
  if (!result.ok) {
    transferNotice = { kind: 'error', text: `导入失败：${IMPORT_ERROR_TEXT[result.reason]}` };
    renderMenu();
    return;
  }
  const loaded = result.state;
  if (!locationExistsInWorld(loaded.pathId, loaded.location)) {
    transferNotice = { kind: 'error', text: '导入失败：存档中的仙途或地点已不存在' };
    renderMenu();
    return;
  }
  const pathName = PATHS.find((path) => path.id === loaded.pathId)?.name ?? loaded.pathId;
  transferNotice = {
    kind: 'info',
    text: `校验通过：${pathName} · ${realmName(loaded.realm)} · 第 ${loaded.day} 日`,
  };
  renderMenu();
  openConfirm({
    message: `导入会覆盖当前自动存档并读取进度（${pathName}），手动槽位不受影响。继续？`,
    run: () => importLoadedState(loaded),
  });
}

/** 校验导入的存档路径与地点；跨仙途时载入目标世界校验，避免把存档写到错误世界 */
function locationExistsInWorld(pathId: string, locationId: string): boolean {
  if (pathId === world.pathId) return locationExists(locationId);
  if (!PATHS.some((path) => path.id === pathId)) return false;
  try {
    const target = loadWorld(pathId as Parameters<typeof loadWorld>[0]);
    if (target.map.nodes[locationId]) return true;
    return target.submaps.some((submap) => submap.nodes.some((node) => node.id === locationId));
  } catch {
    return false;
  }
}

/** 确认导入：清除待决事件后读取进度；跨仙途写自动存档并带 ?path= 重载，手动槽位保持不变 */
function importLoadedState(loaded: GameState): void {
  const cleaned: GameState = { ...loaded, pendingEvent: null };
  if (cleaned.pathId !== world.pathId) {
    /** 跨仙途导入：先写临时槽并记下待读键，再重载到目标仙途；旧页的自动保存不会覆盖它 */
    store.setItem(IMPORT_SLOT_KEY, encodeSave(cleaned, Date.now()));
    store.setItem(PENDING_SLOT_KEY, IMPORT_SLOT_KEY);
    location.search = `?path=${encodeURIComponent(cleaned.pathId)}`;
    return;
  }
  const synced = syncQuestsNow(cleaned, { kind: 'none' });
  closeMenu();
  resetSession(synced.state);
  savedGame = readSave(store);
  transferNotice = null;
  importDraft = '';
  transferSource = 'current';
  pushBubble('已导入存档并读取进度', 'notice');
}

function openMenu(view: Exclude<MenuView, 'closed'>): void {
  if (view !== 'help') {
    if (view === 'title' || view === 'pause') menuReturn = view;
    menuView = view;
    menuNotice = null;
    closeConfirm();
    closePinnedStats();
    renderMenu();
    openFullPage(mainMenuEl);
    return;
  }
  openHelp(helpReturn);
}

function openHelp(from: MenuView = menuView): void {
  if (from === 'title' || from === 'pause' || from === 'settings') helpReturn = from;
  menuView = 'help';
  menuNotice = null;
  closeConfirm();
  helpUi = { tab: 'entries', category: 'all', query: '', entryId: null };
  closePinnedStats();
  renderMenu();
  openFullPage(mainMenuEl);
  renderTipBanner();
}

function closeMenu(): void {
  menuView = 'closed';
  closeConfirm();
  closeFullPage(mainMenuEl);
  lastTickAt = performance.now();
  renderTipBanner();
}

function menuButton(label: string, onClick: () => void, hint?: string): HTMLElement {
  const button = el('button', 'choice menu-button');
  button.type = 'button';
  button.append(el('span', 'choice-label', label));
  if (hint) button.append(el('small', 'choice-check', hint));
  button.addEventListener('click', onClick);
  return button;
}

function menuHeader(title: string, onBack?: () => void): HTMLElement {
  const head = el('div', 'menu-head');
  head.append(el('h2', 'menu-heading', title));
  if (onBack) {
    const back = el('button', 'mini menu-back', '返回');
    back.type = 'button';
    back.addEventListener('click', onBack);
    head.append(back);
  }
  return head;
}

function summaryLines(current: GameState): string[] {
  const path = PATHS.find((item) => item.id === current.pathId);
  const daotu = world.daotu.find((item) => item.id === current.daotuId);
  return [
    `${path?.name ?? current.pathId} · ${daotu?.name ?? current.daotuId}`,
    `${realmName(current.realm)} · 第 ${current.day} 日`,
  ];
}

function formatTime(ms: number): string {
  const date = new Date(ms);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function summaryBox(lines: readonly string[], meta: string): HTMLElement {
  const box = el('div', 'menu-summary');
  for (const line of lines) box.append(el('div', 'menu-summary-line', line));
  box.append(el('div', 'menu-summary-meta', meta));
  return box;
}

function renderMenu(): void {
  if (menuView === 'closed') return;
  if (menuView === 'title') renderTitleMenu();
  else if (menuView === 'pause') renderPauseMenu();
  else if (menuView === 'saves') renderSaveMenu();
  else if (menuView === 'settings') renderSettingsMenu();
  else renderHelpMenu();
}

function renderTitleMenu(): void {
  mainMenuContentEl.replaceChildren(
    el('h2', 'event-title menu-title-main', '三千长生'),
    el('p', 'menu-subtitle', '问道长生，一息一念'),
  );

  const actions = el('div', 'menu-actions');
  if (savedGame.ok) {
    mainMenuContentEl.append(
      summaryBox(summaryLines(state), `自动存档 · ${formatTime(state.savedAt)}`),
    );
    actions.append(menuButton('继续修行', () => closeMenu()));
    actions.append(
      menuButton(
        '新的修行',
        () => {
          closeMenu();
          openPathPicker('title');
        },
        '另择仙途与道途，会替换当前存档',
      ),
    );
  } else {
    actions.append(
      menuButton(
        '开始修行',
        () => {
          closeMenu();
          openPathPicker('title');
        },
        '先择仙途，再定道途',
      ),
    );
  }
  actions.append(menuButton('存档管理', () => openMenu('saves')));
  actions.append(menuButton('百科', () => openHelp('title')));
  actions.append(menuButton('设置', () => openMenu('settings')));
  mainMenuContentEl.append(actions);
}

function renderPauseMenu(): void {
  const actions = el('div', 'menu-actions');
  actions.append(menuButton('继续修行', () => closeMenu()));
  actions.append(menuButton('存档管理', () => openMenu('saves')));
  actions.append(menuButton('百科', () => openHelp('pause')));
  actions.append(menuButton('设置', () => openMenu('settings')));
  actions.append(
    menuButton(
      '另择仙途',
      () => {
        closeMenu();
        openPathPicker('pause');
      },
      '会重新开局',
    ),
  );
  actions.append(
    menuButton(
      '回到标题',
      () => {
        persist();
        openMenu('title');
      },
      '当前进度已自动保存',
    ),
  );

  mainMenuContentEl.replaceChildren(
    menuHeader('暂歇'),
    summaryBox(summaryLines(state), `当前进度 · 第 ${state.life} 世`),
    actions,
  );
}

function renderSaveMenu(): void {
  const canWrite = menuReturn === 'pause' || savedGame.ok;
  const body = el('div', 'menu-body');
  body.append(menuHeader('存档', () => openMenu(menuReturn)));
  if (menuNotice) body.append(el('div', 'menu-notice', menuNotice));

  const autoSave = readSave(store);
  const autoSlot = el('div', 'save-slot');
  autoSlot.append(el('div', 'save-title', '自动存档'));
  if (autoSave.ok) {
    for (const line of summaryLines(autoSave.state)) autoSlot.append(el('div', 'save-meta', line));
    autoSlot.append(el('div', 'save-meta', `保存于 ${formatTime(autoSave.state.savedAt)}`));
  } else {
    autoSlot.append(el('div', 'save-meta', '尚无自动存档'));
  }
  if (canWrite) {
    const row = el('div', 'save-actions');
    const saveNow = el('button', 'mini', '立即存档');
    saveNow.type = 'button';
    saveNow.addEventListener('click', () => {
      persist();
      menuNotice = '已保存当前进度';
      renderMenu();
    });
    row.append(saveNow);
    autoSlot.append(row);
  }
  body.append(autoSlot);

  const names = ['一', '二', '三'];
  SLOT_KEYS.forEach((key, index) => {
    const name = names[index] ?? String(index + 1);
    const raw = store.getItem(key);
    const decoded = raw ? decodeSave(raw) : null;
    const slot = el('div', 'save-slot');
    slot.append(el('div', 'save-title', `存档${name}`));

    if (!raw || !decoded) {
      slot.append(el('div', 'save-meta', '空'));
    } else if (decoded.ok) {
      for (const line of summaryLines(decoded.state)) slot.append(el('div', 'save-meta', line));
      slot.append(el('div', 'save-meta', `保存于 ${formatTime(decoded.state.savedAt)}`));
    } else {
      slot.append(el('div', 'save-meta', '存档损坏，无法读取'));
    }

    const row = el('div', 'save-actions');
    const writeNow = (): void => {
      store.setItem(key, encodeSave(state, Date.now()));
      menuNotice = `已存入存档${name}`;
      renderMenu();
    };
    const write = el('button', 'mini', raw ? '覆盖' : '存入');
    write.type = 'button';
    write.disabled = !canWrite;
    write.addEventListener('click', () => {
      if (raw) {
        openConfirm({ message: `覆盖「存档${name}」？`, confirmLabel: '确认覆盖', run: writeNow });
        return;
      }
      writeNow();
    });
    row.append(write);

    if (decoded?.ok) {
      const load = el('button', 'mini', '读取');
      load.type = 'button';
      load.addEventListener('click', () => {
        openConfirm({
          message: `读取「存档${name}」会覆盖当前进度，继续？`,
          confirmLabel: '确认读取',
          run: () => loadSlot(key, `存档${name}`),
        });
      });
      row.append(load);
    }

    if (raw) {
      const remove = el('button', 'mini', '删除');
      remove.type = 'button';
      remove.addEventListener('click', () => {
        openConfirm({
          message: `删除「存档${name}」？`,
          confirmLabel: '确认删除',
          run: () => {
            store.removeItem(key);
            menuNotice = `已删除存档${name}`;
            renderMenu();
          },
        });
      });
      row.append(remove);
    }

    slot.append(row);
    body.append(slot);
  });

  /** 导出与导入（Task 14）：导出当前进度或已有槽位；导入粘贴文本 / 文件并完整校验 */
  const transfer = el('div', 'save-slot save-transfer');
  transfer.append(el('div', 'save-title', '导出与导入'));
  if (transferNotice) {
    const cls =
      transferNotice.kind === 'error'
        ? 'save-transfer-error'
        : transferNotice.kind === 'ok'
          ? 'save-transfer-ok'
          : 'save-transfer-info';
    transfer.append(el('div', cls, transferNotice.text));
  }

  const sourceOptions: { value: string; label: string }[] = [{ value: 'current', label: '当前进度' }];
  const autoRaw = store.getItem(SAVE_KEY);
  if (autoRaw && decodeSave(autoRaw).ok) sourceOptions.push({ value: SAVE_KEY, label: '自动存档' });
  SLOT_KEYS.forEach((key, index) => {
    const raw = store.getItem(key);
    if (raw && decodeSave(raw).ok) {
      sourceOptions.push({ value: key, label: `存档${names[index] ?? String(index + 1)}` });
    }
  });
  if (!sourceOptions.some((option) => option.value === transferSource)) transferSource = 'current';

  let exportData: { text: string; fileName: string } | null = null;
  if (transferSource === 'current') {
    const exported = exportSave(state, Date.now());
    exportData = { text: exported.text, fileName: exported.fileName };
  } else {
    const raw = store.getItem(transferSource);
    const decoded = raw ? decodeSave(raw) : null;
    if (raw && decoded?.ok) {
      exportData = {
        text: raw,
        fileName: formatSaveFileName(decoded.state.pathId, decoded.state.savedAt),
      };
    }
  }

  const exportRow = el('div', 'save-transfer-row');
  exportRow.append(el('span', 'save-meta', '导出源'));
  const exportSelect = document.createElement('select');
  exportSelect.id = 'export-source';
  exportSelect.className = 'save-select';
  for (const option of sourceOptions) {
    const item = document.createElement('option');
    item.value = option.value;
    item.textContent = option.label;
    exportSelect.append(item);
  }
  exportSelect.value = transferSource;
  exportSelect.addEventListener('change', () => {
    transferSource = exportSelect.value;
    transferNotice = null;
    renderMenu();
  });
  exportRow.append(exportSelect);
  transfer.append(exportRow);

  const exportText = document.createElement('textarea');
  exportText.id = 'export-text';
  exportText.className = 'save-textarea';
  exportText.rows = 3;
  exportText.readOnly = true;
  exportText.value = exportData?.text ?? '';
  exportText.setAttribute('aria-label', '导出存档文本');
  transfer.append(exportText);

  const exportActions = el('div', 'save-actions');
  const copyBtn = el('button', 'mini', '复制文本');
  copyBtn.type = 'button';
  copyBtn.id = 'export-copy';
  copyBtn.disabled = !exportData;
  copyBtn.addEventListener('click', () => {
    if (!exportData) return;
    const data = exportData;
    const finish = (copied: boolean): void => {
      transferNotice = copied
        ? { kind: 'ok', text: '已复制导出文本' }
        : { kind: 'error', text: '复制失败，请手动全选文本复制' };
      renderMenu();
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(data.text)
        .then(() => finish(true))
        .catch(() => {
          let copied = false;
          try {
            exportText.focus();
            exportText.select();
            copied = document.execCommand('copy');
          } catch {
            copied = false;
          }
          finish(copied);
        });
      return;
    }
    let copied = false;
    try {
      exportText.focus();
      exportText.select();
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    finish(copied);
  });
  exportActions.append(copyBtn);

  const downloadBtn = el('button', 'mini', '下载文件');
  downloadBtn.type = 'button';
  downloadBtn.id = 'export-download';
  downloadBtn.disabled = !exportData;
  downloadBtn.addEventListener('click', () => {
    if (!exportData) return;
    const data = exportData;
    const blob = new Blob([data.text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = data.fileName;
    anchor.style.display = 'none';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    transferNotice = { kind: 'ok', text: `已导出 ${data.fileName}` };
    renderMenu();
  });
  exportActions.append(downloadBtn);
  transfer.append(exportActions);

  const importText = document.createElement('textarea');
  importText.id = 'import-text';
  importText.className = 'save-textarea';
  importText.rows = 3;
  importText.placeholder = '粘贴存档文本，或选择存档文件';
  importText.value = importDraft;
  importText.setAttribute('aria-label', '导入存档文本');
  importText.addEventListener('input', () => {
    importDraft = importText.value;
  });
  transfer.append(importText);

  const importActions = el('div', 'save-actions');
  const importBtn = el('button', 'mini', '校验并导入');
  importBtn.type = 'button';
  importBtn.id = 'import-confirm';
  importBtn.addEventListener('click', () => attemptImport(importText.value));
  importActions.append(importBtn);

  const fileLabel = el('label', 'mini save-file-label', '选择文件');
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.id = 'import-file';
  fileInput.className = 'save-file-input';
  fileInput.accept = '.json,.txt,application/json,text/plain';
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      transferNotice = { kind: 'error', text: '导入失败：文件超过 2MB' };
      renderMenu();
      return;
    }
    file
      .text()
      .then((text) => {
        importDraft = text;
        attemptImport(text);
      })
      .catch(() => {
        transferNotice = { kind: 'error', text: '导入失败：无法读取文件' };
        renderMenu();
      });
  });
  fileLabel.append(fileInput);
  importActions.append(fileLabel);
  transfer.append(importActions);
  body.append(transfer);

  mainMenuContentEl.replaceChildren(body);
}

function locationExists(locationId: string): boolean {
  if (world.map.nodes[locationId]) return true;
  return world.submaps.some((submap) => submap.nodes.some((node) => node.id === locationId));
}

function loadSlot(key: string, name: string): void {
  const raw = store.getItem(key);
  if (!raw) return;
  const result = decodeSave(raw);
  if (!result.ok) {
    menuNotice = '这个存档无法读取';
    renderMenu();
    return;
  }
  const loaded = result.state;

  if (loaded.pathId !== world.pathId) {
    store.setItem(PENDING_SLOT_KEY, key);
    location.search = `?path=${encodeURIComponent(loaded.pathId)}`;
    return;
  }
  if (!locationExists(loaded.location)) {
    menuNotice = '存档中的地点已不存在';
    renderMenu();
    return;
  }

  const synced = syncQuestsNow(loaded, { kind: 'none' });
  closeMenu();
  resetSession(synced.state);
  savedGame = readSave(store);
  pushBubble(`已读取${name}`, 'notice');
}

function toggleAnimations(): void {
  animator.setEnabled(!animator.isEnabled());
  document.documentElement.classList.toggle('fx-calm', !animator.effectiveEnabled());
  pushBubble(animator.isEnabled() ? '动效已开启' : '动效已关闭', 'notice');
  if (menuView === 'settings') renderMenu();
}

function toggleAnimIntensity(): void {
  const next = animator.getIntensity() === 'full' ? 'lite' : 'full';
  animator.setIntensity(next);
  pushBubble(next === 'lite' ? '动效强度：简约' : '动效强度：完整', 'notice');
  if (menuView === 'settings') renderMenu();
}

function renderSettingsMenu(): void {
  const body = el('div', 'menu-body');
  body.append(menuHeader('设置', () => openMenu(menuReturn)));

  const soundRow = el('div', 'setting-row');
  soundRow.append(el('span', 'setting-label', '音效'));
  const sound = el('button', 'mini', audio.isMuted() ? '已关闭 · 点击开启' : '已开启 · 点击关闭');
  sound.type = 'button';
  sound.addEventListener('click', toggleSound);
  soundRow.append(sound);
  body.append(soundRow);

  for (const group of AUDIO_GROUPS) {
    const volumeRow = el('div', 'setting-row');
    volumeRow.append(el('span', 'setting-label', `${AUDIO_GROUP_LABEL[group]}音量`));
    const controls = el('div', 'setting-volume');
    const range = document.createElement('input');
    range.type = 'range';
    range.className = 'volume-range';
    range.id = `volume-${group}`;
    range.min = '0';
    range.max = '100';
    range.step = '5';
    range.value = String(Math.round(audio.getVolume(group) * 100));
    range.setAttribute('aria-label', `${AUDIO_GROUP_LABEL[group]}音量`);
    const valueEl = el('span', 'volume-value', volumePercent(audio.getVolume(group)));
    range.addEventListener('input', () => {
      audio.unlock();
      audio.setVolume(group, Number(range.value) / 100);
      valueEl.textContent = volumePercent(Number(range.value) / 100);
    });
    range.addEventListener('change', () => {
      if (menuView === 'settings') renderMenu();
    });
    controls.append(range, valueEl);
    volumeRow.append(controls);
    body.append(volumeRow);
  }

  const animRow = el('div', 'setting-row');
  animRow.append(el('span', 'setting-label', '动效'));
  const animToggle = el('button', 'mini', animator.isEnabled() ? '已开启 · 点击关闭' : '已关闭 · 点击开启');
  animToggle.type = 'button';
  animToggle.id = 'anim-toggle';
  animToggle.addEventListener('click', toggleAnimations);
  animRow.append(animToggle);
  body.append(animRow);

  const intensityRow = el('div', 'setting-row');
  intensityRow.append(el('span', 'setting-label', '动效强度'));
  const intensityToggle = el(
    'button',
    'mini',
    animator.getIntensity() === 'full' ? '完整 · 点击切换简约' : '简约 · 点击切换完整',
  );
  intensityToggle.type = 'button';
  intensityToggle.id = 'anim-intensity-toggle';
  intensityToggle.addEventListener('click', toggleAnimIntensity);
  intensityRow.append(intensityToggle);
  body.append(intensityRow);

  const fontRow = el('div', 'setting-row');
  fontRow.append(el('span', 'setting-label', '字号 / 可读性'));
  const fontOptions = el('div', 'setting-volume font-options');
  for (const scale of FONT_SCALES) {
    const button = el('button', fontScale === scale ? 'mini active' : 'mini', FONT_SCALE_LABEL[scale]);
    button.type = 'button';
    button.id = `font-scale-${scale}`;
    button.dataset.fontScale = scale;
    button.addEventListener('click', () => setFontScale(scale));
    fontOptions.append(button);
  }
  fontRow.append(fontOptions);
  body.append(fontRow);
  body.append(
    el('p', 'menu-tip', '「简约」缩短动效时长并减少粒子，适合低性能设备；关闭上方「动效」则不播放任何动画。字号放大后界面文字整体变大，设置会自动记住。'),
  );
  if (animator.isReducedMotion()) {
    body.append(el('p', 'menu-tip', '系统已开启「减弱动态效果」，旅途与炼丹动画会自动跳过。'));
  }

  const helpRow = el('div', 'setting-row');
  helpRow.append(el('span', 'setting-label', '百科与提示'));
  const helpOpen = el('button', 'mini', '打开百科');
  helpOpen.type = 'button';
  helpOpen.id = 'help-open-btn';
  helpOpen.addEventListener('click', () => openHelp('settings'));
  helpRow.append(helpOpen);
  body.append(helpRow);

  body.append(
    el(
      'p',
      'menu-tip',
      '单指拖动平移地图，双指缩放，点选地点查看行动与详情。进度会自动保存；可在「存档管理」里另存三个手动槽位。',
    ),
  );
  mainMenuContentEl.replaceChildren(body);
}

function helpTabButton(tab: 'entries' | 'tips', label: string): HTMLElement {
  const button = el('button', helpUi.tab === tab ? 'mini active' : 'mini', label);
  button.type = 'button';
  button.dataset.helpTab = tab;
  button.addEventListener('click', () => {
    helpUi = { ...helpUi, tab };
    renderMenu();
  });
  return button;
}

function openHelpEntry(entryId: string): void {
  if (!helpEntryById(world.help, entryId)) return;
  helpUi = { tab: 'entries', category: 'all', query: '', entryId };
  renderMenu();
}

/** 百科面板（C-021）：分类 + 搜索 + 条目正文 / 关联跳转 + 提示页（已读状态与重置） */
function renderHelpMenu(): void {
  const body = el('div', 'menu-body help-body');
  body.append(menuHeader('百科', () => openMenu(helpReturn)));
  const tabs = el('div', 'help-tabs');
  tabs.append(helpTabButton('entries', '百科'), helpTabButton('tips', '提示'));
  body.append(tabs);

  const tips = world.help.tips;
  const entries = world.help.entries;

  if (helpUi.tab === 'tips') {
    const seen = new Set(state.tipsSeen);
    body.append(
      el('div', 'help-meta', `共 ${tips.length} 条提示，已读 ${tips.filter((tip) => seen.has(tip.id)).length} 条`),
    );
    const list = el('div', 'help-tip-list');
    if (tips.length === 0) list.append(el('div', 'help-empty', '暂无首次提示。'));
    for (const tip of tips) {
      const read = seen.has(tip.id);
      const item = el('div', read ? 'help-tip-row done' : 'help-tip-row');
      item.dataset.tipRow = tip.id;
      item.dataset.seen = read ? 'true' : 'false';
      item.append(el('div', 'help-tip-head', `${read ? '◆' : '◇'} ${tip.title}`));
      item.append(el('div', 'help-tip-text', tip.text));
      if (tip.cond) item.append(el('div', 'help-tip-cond', `触发条件：${tip.cond}`));
      if (tip.related && helpEntryById(world.help, tip.related)) {
        const open = el('button', 'mini', '查看百科');
        open.type = 'button';
        open.addEventListener('click', () => openHelpEntry(tip.related ?? ''));
        item.append(open);
      }
      list.append(item);
    }
    body.append(list);
    const reset = el('button', 'mini', '重置已读提示');
    reset.type = 'button';
    reset.id = 'help-reset-tips';
    reset.disabled = state.tipsSeen.length === 0;
    reset.addEventListener('click', () => {
      state = resetTipsSeen(state);
      persist();
      renderMenu();
    });
    body.append(reset);
    mainMenuContentEl.replaceChildren(body);
    return;
  }

  const entry = helpEntryById(world.help, helpUi.entryId);
  if (entry) {
    const detail = el('div', 'help-detail');
    detail.dataset.helpEntry = entry.id;
    const head = el('div', 'help-detail-head');
    head.append(el('h3', 'help-detail-title', entry.title));
    const back = el('button', 'mini', '返回列表');
    back.type = 'button';
    back.addEventListener('click', () => {
      helpUi = { ...helpUi, entryId: null };
      renderMenu();
    });
    head.append(back);
    detail.append(head);
    detail.append(el('div', 'help-detail-cat', helpCategoryName(world.help, entry.category)));
    detail.append(el('p', 'help-detail-summary', entry.summary));
    for (const paragraph of entry.body) detail.append(el('p', 'help-paragraph', paragraph));
    const relatedIds = (entry.related ?? []).filter((id) => helpEntryById(world.help, id));
    if (relatedIds.length > 0) {
      const related = el('div', 'help-related');
      related.append(el('span', 'help-related-label', '相关条目'));
      for (const id of relatedIds) {
        const target = helpEntryById(world.help, id);
        if (!target) continue;
        const button = el('button', 'mini', target.title);
        button.type = 'button';
        button.dataset.helpRelated = target.id;
        button.addEventListener('click', () => openHelpEntry(target.id));
        related.append(button);
      }
      detail.append(related);
    }
    body.append(detail);
    mainMenuContentEl.replaceChildren(body);
    return;
  }

  const search = document.createElement('input');
  search.type = 'search';
  search.className = 'help-search';
  search.id = 'help-search';
  search.placeholder = '搜索条目';
  search.value = helpUi.query;
  search.setAttribute('aria-label', '搜索百科条目');
  const resultsEl = el('div', 'help-results');
  resultsEl.id = 'help-results';
  const renderResults = (): void => {
    resultsEl.replaceChildren();
    const results = searchHelpEntries(world.help, helpUi.query, helpUi.category);
    if (results.length === 0) {
      resultsEl.append(el('div', 'help-empty', '没有找到相关条目。'));
      return;
    }
    for (const item of results) {
      const button = el('button', 'help-item');
      button.type = 'button';
      button.dataset.helpEntry = item.id;
      button.append(el('span', 'help-item-title', item.title), el('small', 'help-item-summary', item.summary));
      button.addEventListener('click', () => openHelpEntry(item.id));
      resultsEl.append(button);
    }
  };
  search.addEventListener('input', () => {
    helpUi = { ...helpUi, query: search.value };
    renderResults();
  });
  body.append(search);

  const categories = el('div', 'help-categories');
  const allButton = el('button', helpUi.category === 'all' ? 'mini active' : 'mini', '全部');
  allButton.type = 'button';
  allButton.dataset.helpCategory = 'all';
  allButton.addEventListener('click', () => {
    helpUi = { ...helpUi, category: 'all' };
    renderMenu();
  });
  categories.append(allButton);
  const sorted = sortedHelpCategories(world.help);
  const categoryList = sorted.length > 0
    ? sorted.map((category) => ({ id: category.id, name: category.name }))
    : HELP_CATEGORY_IDS.map((id) => ({ id, name: helpCategoryName(world.help, id) }));
  for (const category of categoryList) {
    const button = el('button', helpUi.category === category.id ? 'mini active' : 'mini', category.name);
    button.type = 'button';
    button.dataset.helpCategory = category.id;
    button.addEventListener('click', () => {
      helpUi = { ...helpUi, category: category.id };
      renderMenu();
    });
    categories.append(button);
  }
  body.append(categories);
  renderResults();
  body.append(resultsEl);
  if (entries.length === 0) body.append(el('div', 'help-empty', '暂无百科条目。'));
  mainMenuContentEl.replaceChildren(body);
}

/** 首次提示浮条（C-021）：满足条件且未读的首条提示，非模态、可关闭、不阻塞操作 */
function renderTipBanner(): void {
  if (
    menuView !== 'closed' ||
    pending ||
    resultView ||
    breakthroughDialog ||
    pathPickerOpen ||
    isDead(state)
  ) {
    tipBannerEl.hidden = true;
    tipBannerEl.replaceChildren();
    delete tipBannerEl.dataset.tipId;
    return;
  }
  const tip = activeTip(state, world);
  if (!tip) {
    tipBannerEl.hidden = true;
    tipBannerEl.replaceChildren();
    delete tipBannerEl.dataset.tipId;
    return;
  }
  tipBannerEl.hidden = false;
  tipBannerEl.dataset.tipId = tip.id;
  tipBannerEl.replaceChildren();
  const content = el('div', 'tip-banner-body');
  content.append(el('div', 'tip-banner-title', tip.title), el('div', 'tip-banner-text', tip.text));
  const actions = el('div', 'tip-banner-actions');
  const known = el('button', 'mini', '知道了');
  known.type = 'button';
  known.dataset.tipDismiss = tip.id;
  known.addEventListener('click', () => dismissTip(tip.id, false));
  actions.append(known);
  if (tip.related && helpEntryById(world.help, tip.related)) {
    const open = el('button', 'mini', '查看百科');
    open.type = 'button';
    open.dataset.tipHelp = tip.related;
    open.addEventListener('click', () => dismissTip(tip.id, true));
    actions.append(open);
  }
  tipBannerEl.append(content, actions);
}

/** 关闭提示并记为已读；「查看百科」会顺带打开对应条目 */
function dismissTip(tipId: string, openHelpAfter: boolean): void {
  state = markTipSeen(state, tipId);
  persist();
  tipBannerEl.hidden = true;
  tipBannerEl.replaceChildren();
  delete tipBannerEl.dataset.tipId;
  if (openHelpAfter) {
    const tip = world.help.tips.find((candidate) => candidate.id === tipId);
    const related = tip?.related && helpEntryById(world.help, tip.related) ? tip.related : null;
    if (menuView === 'closed') openHelp('pause');
    if (related) openHelpEntry(related);
  }
}

function renderNodeMenu(): void {
  const node = selected ? activeMap(world, state).graph.nodes[selected] : undefined;
  if (!node) {
    menuEl.hidden = true;
    delete menuEl.dataset.nodeId;
    return;
  }

  /** 同一地点刷新时保留滚动位置，避免每次行动或时间推进都把面板弹回顶部 */
  const prevNode = menuEl.dataset.nodeId ?? null;
  const prevScroll = menuEl.scrollTop;
  menuEl.hidden = false;
  menuEl.replaceChildren();
  menuEl.dataset.nodeId = node.id;

  const art = document.createElement('img');
  art.className = 'node-art';
  art.src = `./art/nodes/${node.id}.webp`;
  art.alt = '';
  art.addEventListener('error', () => art.remove());
  menuEl.append(art);

  const header = el('div', 'menu-head');
  header.append(el('h2', 'menu-title', node.name));
  const close = el('button', 'mini menu-close', '收起');
  close.type = 'button';
  close.addEventListener('click', () => {
    selected = null;
    view.setScene(scene());
    renderNodeMenu();
  });
  header.append(close);
  menuEl.append(header);

  /** 第二阶段 C-022 节点入口：潮位提示、传闻堪舆与远航秘境（仅主图，不占卷宗五主页签） */
  if (!state.submapId) {
    const nodeTide = tideInfo(state, world);
    if (nodeTide) {
      menuEl.append(el('div', 'quest-task node-tide-hint', `潮位 ${nodeTide.label} · 第${tideDayNumber(state)}日（${nodeTide.daysToSwitch}日后转潮）`));
    }
    const clueCount = availableClues(state, world).filter((item) => item.canSurvey).length;
    if ((world.clues?.length ?? 0) > 0) {
      const clueBtn = el('button', 'go clue-open-btn', `传闻与堪舆${clueCount > 0 ? `（${clueCount}）` : ''}`);
      clueBtn.type = 'button';
      clueBtn.addEventListener('click', openClueOverlay);
      menuEl.append(clueBtn);
    }
    if (state.expedition) {
      const backBtn = el('button', 'go expedition-open-btn', '查看当前远航秘境');
      backBtn.type = 'button';
      backBtn.addEventListener('click', () => openExpeditionOverlay());
      menuEl.append(backBtn);
    } else {
      for (const exp of world.expeditions ?? []) {
        if (exp.entryNode !== state.location) continue;
        const openBtn = el('button', 'go expedition-open-btn', `远航秘境：${exp.name}`);
        openBtn.type = 'button';
        openBtn.addEventListener('click', () => openExpeditionOverlay(exp.id));
        menuEl.append(openBtn);
      }
    }
  }

  /** 秘境：进入 / 离开。离开回到进入前的地点 */
  if (state.submapId) {
    const exit = el('button', 'go', '离开秘境');
    exit.addEventListener('click', leaveSubmap);
    menuEl.append(exit);
  } else if (node.submap) {
    const submapId = node.submap;
    const here = node.id === state.location;
    const unlocked = here && canEnterSubmap(world, state, node.id);
    const enter = el('button', 'go', '进入秘境');
    enter.disabled = !unlocked;
    if (!unlocked) enter.title = here ? '禁制未解，需先了结前事' : '需先抵达此处';
    enter.addEventListener('click', () => enterSubmapNow(submapId));
    menuEl.append(enter);
    if (!unlocked) {
      menuEl.append(el('small', 'action-meta', here ? '禁制未解，需先了结前事' : '需先抵达此处'));
    }
  }

  /** 人物：当前所在地点直接列出常驻人物并可当面交谈；其他地点只提示已结识的故人 */
  const npcsHere = world.npcs.filter(
    (def) => def.node === node.id && (node.id === state.location || state.npcs[def.id]),
  );
  if (npcsHere.length > 0) {
    menuEl.append(sectionTitle('人物'));
    for (const def of npcsHere) {
      const record = state.npcs[def.id];
      const alive = record?.alive !== false;
      const line = el('div', 'item');
      const avatar = decorativeImage(portraitSrcForNpc(def.id), 'npc-avatar');
      if (avatar) line.append(avatar);
      line.append(
        el('span', 'item-name', `${def.name} · ${def.role}`),
        el('small', 'item-affix', alive ? def.note : '已坐化'),
      );
      if (node.id === state.location && alive) {
        const talk = el('button', 'mini', '交谈');
        talk.dataset.talkNpc = def.id;
        talk.addEventListener('click', () => openDialogue(def.id));
        line.append(talk);
      }
      menuEl.append(line);
    }
  }

  if (node.id === state.location) {
    const actions = el('div', 'actions');
    for (const actionId of node.actions) {
      const action = world.actions[actionId];
      if (!action) continue;

      const button = el('button', 'action');
      button.dataset.actionId = actionId;
      button.disabled = state.attrs.qili < action.qili;
      button.append(
        el('span', 'action-name', action.name),
        el('small', 'action-meta', `${action.days} 日 · 气力 ${action.qili}`),
      );
      button.addEventListener('click', () => runAction(actionId));
      actions.append(button);
    }
    menuEl.append(actions);

    menuEl.append(sectionTitle('常驻行动'));
    const persistentRow = el('div', 'actions persistent');
    const none = el('button', state.persistentAction === null ? 'mini active' : 'mini', '无');
    none.addEventListener('click', () => setPersistent(null));
    persistentRow.append(none);

    for (const actionId of node.actions) {
      const action = world.actions[actionId];
      if (!action) continue;
      const button = el(
        'button',
        state.persistentAction === actionId ? 'mini active' : 'mini',
        action.name,
      );
      button.addEventListener('click', () => setPersistent(actionId));
      persistentRow.append(button);
    }
    menuEl.append(persistentRow);

    /** 百艺门槛是"有没有工具"，不是"是什么身份"：自带丹炉可在任意地点开炉 */
    const facilities = new Set<string>([...node.facilities, ...ownedFacilities(state, world)]);

    /** 按百艺分组渲染可用工艺（炼丹、炼器……），每个百艺独立记火候 */
    for (const art of world.arts) {
      if (!facilities.has(art.id)) continue;
      const recipes = world.recipes.filter((recipe) => recipe.artId === art.id);
      if (recipes.length === 0) continue;
      const activeHeat = heatFor(art.id);

      menuEl.append(sectionTitle(art.name));

      const heatRow = el('div', 'actions persistent');
      for (const option of Object.keys(HEAT_EFFECT) as Heat[]) {
        const effect = HEAT_EFFECT[option];
        const button = el('button', activeHeat === option ? 'mini active' : 'mini', effect.label);
        button.title = `成功率 ${effect.success >= 0 ? '+' : ''}${Math.round(effect.success * 100)}% · 品质 ${
          effect.quality >= 0 ? '+' : ''
        }${Math.round(effect.quality * 100)}%${
          art.id === 'alchemy' && effect.dandu > 0 ? ` · 丹毒 +${effect.dandu}` : ''
        }`;
        button.addEventListener('click', () => {
          heats[art.id] = option;
          renderNodeMenu();
        });
        heatRow.append(button);
      }
      menuEl.append(heatRow);

      const list = el('div', 'actions');
      for (const recipe of recipes) {
        const button = el('button', 'action');
        button.dataset.recipeId = recipe.id;
        button.disabled = !canCraft(recipe);

        const inputs = recipe.inputs
          .map((input) => `${world.items[input.itemId]?.name ?? input.itemId}×${input.count}`)
          .join(' ');
        button.append(
          actionName(recipe.name, recipe.output),
          el(
            'small',
            'action-meta',
            `${inputs} · ${recipe.days} 日 · 气力 ${recipe.qili} · ${HEAT_EFFECT[activeHeat].label} ${Math.round(
              craftChance(state, world, recipe, activeHeat) * 100,
            )}%`,
          ),
        );
        button.addEventListener('click', () => runCraft(recipe.id));
        list.append(button);
      }
      menuEl.append(list);

      /** 炼器区块附「重铸」：封印一条词条、重铸其余（规划 §4.6） */
      if (art.id === 'forging') {
        const candidates = state.inventory.filter((item) => {
          const def = world.items[item.defId];
          const slots = AFFIX_SLOTS[item.quality];
          return def?.kind === 'weapon' && slots.prefix + slots.suffix > 0;
        });
        if (candidates.length > 0) {
          menuEl.append(sectionTitle('重铸'));
          for (const item of candidates) {
            const def = world.items[item.defId];
            if (!def) continue;
            const capacity = AFFIX_SLOTS[item.quality];
            const totalSlots = capacity.prefix + capacity.suffix;
            const current = item.affixes.length > 0
              ? item.affixes.map((picked) => affixText(picked)).join('；')
              : '暂无词条';
            menuEl.append(
              el('div', 'quest-task', `${QUALITY_LABEL[item.quality]}·${def.name}：${current}`),
            );

            const actions = el('div', 'actions');
            const reforgeDiscount = daotuTraits(state, world).reforgeDiscount ?? 0;
            const addReforge = (sealIndex: number | null, label: string): void => {
              const cost = reforgeCost(item.quality, sealIndex !== null, reforgeDiscount);
              if (!cost) return;
              const button = el('button', 'action');
              button.append(
                el('span', 'action-name', label),
                el(
                  'small',
                  'action-meta',
                  `${cost.lingshi} 灵石 · 气力 ${cost.qili} · ${cost.days} 日`,
                ),
              );
              button.disabled = state.attrs.lingshi < cost.lingshi || state.attrs.qili < cost.qili;
              button.addEventListener('click', () => runReforge(item.uid, sealIndex));
              actions.append(button);
            };
            addReforge(null, `重铸 ${QUALITY_LABEL[item.quality]}·${def.name}（全部词条）`);
            if (item.affixes.length > 0 && totalSlots >= 2) {
              item.affixes.forEach((picked, index) => {
                addReforge(index, `封印「${affixText(picked)}」重铸其余`);
              });
            }
            menuEl.append(actions);
          }
        }
      }
    }

    /** 阵法：显示当前地点生效中的阵法，并允许把行囊里的阵盘布置在此处 */
    const formationItems = state.inventory.filter((item) => {
      const def = world.items[item.defId];
      return def?.kind === 'formation' && Boolean(def.formation);
    });
    const currentFormation = activeFormation(state, world);
    if (currentFormation || formationItems.length > 0) {
      /** 与上方「阵法」配方区块区分：这里是布置 / 查看已布阵法 */
      menuEl.append(sectionTitle('布阵'));
      if (currentFormation?.def.formation) {
        const bonusText = currentFormation.def.formation.modifiers
          .map((modifier) => `${MODIFIER_LABEL[modifier.target] ?? modifier.target}${percent(modifier.value)}`)
          .join(' ');
        menuEl.append(
          el(
            'div',
            'quest-task done',
            `生效中：${currentFormation.def.name}（余 ${currentFormation.remainingDays} 日）· ${bonusText}`,
          ),
        );
      }
      if (formationItems.length > 0) {
        const list = el('div', 'actions');
        for (const item of formationItems) {
          const def = world.items[item.defId];
          if (!def?.formation) continue;
          const bonusText = def.formation.modifiers
            .map((modifier) => `${MODIFIER_LABEL[modifier.target] ?? modifier.target}${percent(modifier.value)}`)
            .join(' ');
          const button = el('button', 'action');
          button.dataset.deployUid = item.uid;
          button.append(
            el(
              'span',
              'action-name',
              `${currentFormation ? '替换为' : '布置'} ${QUALITY_LABEL[item.quality]}·${def.name}`,
            ),
            el(
              'small',
              'action-meta',
              `持续 ${def.formation.days} 日 · 所在地点生效 · ${bonusText} · 消耗阵盘`,
            ),
          );
          button.addEventListener('click', () => runDeployFormation(item.uid));
          list.append(button);
        }
        menuEl.append(list);
      }
    }

    /** 傀儡：当前节点可派驻 / 已有派驻时显示 */
    const stationed = state.puppets[state.location];
    const deployablePuppets = state.inventory.filter((item) => {
      const def = world.items[item.defId];
      return (
        def?.kind === 'puppet' &&
        Boolean(def.puppet?.allowedNodes.includes(state.location))
      );
    });
    if (stationed || deployablePuppets.length > 0) {
      menuEl.append(sectionTitle('傀儡'));
      if (stationed) {
        const def = world.items[stationed.item.defId];
        if (def?.puppet) {
          const status = puppetStatus(state, world, state.location) ?? 'working';
          const bufferText = Object.entries(stationed.buffer)
            .filter(([, count]) => count > 0)
            .map(([itemId, count]) => `${world.items[itemId]?.name ?? itemId}×${count}`)
            .join(' ');
          menuEl.append(
            el(
              'div',
              'quest-task done',
              `值守中：${def.name} · ${PUPPET_STATUS_LABEL[status]} · 已工作 ${stationed.workedDays}/${def.puppet.maxDays} 日 · 本轮 ${stationed.cycleProgress}/${def.puppet.cycleDays} 日${bufferText ? ` · 待取 ${bufferText}` : ''}`,
            ),
          );
        }
      }
      if (deployablePuppets.length > 0) {
        const list = el('div', 'actions');
        for (const item of deployablePuppets) {
          const def = world.items[item.defId];
          if (!def?.puppet) continue;
          const blocked =
            Boolean(stationed) || Object.keys(state.puppets).length >= MAX_PUPPETS;
          const formationWarning =
            def.puppet.requiresFormation && !activeFormation(state, world)
              ? ' · 此地无生效阵法，派驻后会停工'
              : '';
          const button = el('button', 'action');
          button.dataset.dispatchUid = item.uid;
          button.disabled = blocked;
          button.append(
            el('span', 'action-name', `派驻 ${QUALITY_LABEL[item.quality]}·${def.name}`),
            el(
              'small',
              'action-meta',
              `${puppetConfigText(def)}${formationWarning}`,
            ),
          );
          button.addEventListener('click', () => runDispatchPuppet(item.uid));
          list.append(button);
        }
        menuEl.append(list);
      }
    }

    if (facilities.has('farming')) {
      menuEl.append(sectionTitle('灵田'));
      const list = el('div', 'actions');

      state.plots.forEach((plot, index) => {
        if (plot.cropId === null) {
          for (const crop of world.crops) {
            const button = el('button', 'action');
            button.dataset.plotIndex = String(index);
            button.append(
              el('span', 'action-name', `播种 ${crop.name}`),
              el('small', 'action-meta', `${crop.growDays} 日成熟 · 气力 2`),
            );
            button.addEventListener('click', () => runPlant(crop.id));
            list.append(button);
          }
          return;
        }

        const crop = world.crops.find((candidate) => candidate.id === plot.cropId);
        const mature = state.day >= plot.readyDay;
        const button = el('button', 'action');
        button.dataset.plotIndex = String(index);
        button.disabled = !mature;
        button.append(
          el('span', 'action-name', `收获 ${crop?.name ?? ''}`),
          el('small', 'action-meta', mature ? '已成熟' : `还需 ${plot.readyDay - state.day} 日`),
        );
        button.addEventListener('click', () => runHarvest(index));
        list.append(button);
      });

      menuEl.append(list);
    }

    const stock = node.shop ?? [];
    if (stock.length > 0) {
      menuEl.append(sectionTitle('坊市'));

      const buyList = el('div', 'actions');
      for (const entry of shopRows(state, world, node.id)) {
        const button = el('button', 'action');
        button.dataset.buyIndex = String(entry.index);
        button.disabled = !entry.affordable;
        button.append(
          actionName(`买入 ${entry.name}`, entry.itemId),
          el('small', 'action-meta', `${entry.price} 灵石`),
        );
        button.addEventListener('click', () => runBuy(node.id, entry.index));
        buyList.append(button);
      }
      menuEl.append(buyList);

      const sellList = el('div', 'actions');
      for (const item of state.inventory) {
        const def = world.items[item.defId];
        if (!def) continue;

        const listed = stock.find((entry) => entry.itemId === item.defId);
        const price = sellPrice(listed?.price, def, item.quality);
        const button = el('button', 'action');
        button.dataset.sellUid = item.uid;
        button.append(
          actionName(`卖出 ${QUALITY_LABEL[item.quality]}·${def.name}`, def.id),
          el('small', 'action-meta', `${price} 灵石`),
        );
        button.addEventListener('click', () => runSell(node.id, item.uid));
        sellList.append(button);
      }

      if (sellList.childElementCount > 0) {
        menuEl.append(sectionTitle('出货'));
        menuEl.append(sellList);
      }
    }
  } else {
    const progress = state.nodes[node.id];
    menuEl.append(
      row('状态', EXPLORE_LABEL[progress?.explore ?? 'unknown']),
      row('危险', node.danger > 0 ? '★'.repeat(node.danger) : '无'),
      row('标签', node.tags.length > 0 ? node.tags.join(' · ') : '—'),
    );

    const go = el('button', 'go', '前往');
    go.disabled = !isRevealed(progress);
    go.addEventListener('click', goToSelected);
    menuEl.append(go);
  }

  menuEl.scrollTop = prevNode === node.id ? prevScroll : 0;
  positionMenu();
}

/** 背景推进后只更新行动按钮的可用状态，不重建菜单，避免打断正在进行的点击 */
function refreshActionButtons(): void {
  for (const button of menuEl.querySelectorAll<HTMLButtonElement>('.action[data-action-id]')) {
    const actionId = button.dataset.actionId;
    const action = actionId ? world.actions[actionId] : undefined;
    if (action) button.disabled = state.attrs.qili < action.qili;
  }

  for (const button of menuEl.querySelectorAll<HTMLButtonElement>('.action[data-recipe-id]')) {
    const recipe = world.recipes.find((candidate) => candidate.id === button.dataset.recipeId);
    if (recipe) button.disabled = !canCraft(recipe);
  }

  const rows = shopRows(state, world, state.location);
  for (const button of menuEl.querySelectorAll<HTMLButtonElement>('.action[data-buy-index]')) {
    const entry = rows[Number(button.dataset.buyIndex)];
    if (entry) button.disabled = !entry.affordable;
  }

  for (const button of menuEl.querySelectorAll<HTMLButtonElement>('.action[data-plot-index]')) {
    const plot = state.plots[Number(button.dataset.plotIndex)];
    if (plot && plot.cropId !== null) button.disabled = state.day < plot.readyDay;
  }
}

function canCraft(recipe: RecipeDef): boolean {
  const counts = new Map<string, number>();
  for (const item of state.inventory) counts.set(item.defId, (counts.get(item.defId) ?? 0) + 1);

  const hasMaterials = recipe.inputs.every((input) => (counts.get(input.itemId) ?? 0) >= input.count);
  return hasMaterials && state.attrs.qili >= recipe.qili;
}

function positionMenu(): void {
  if (menuEl.hidden || !selected) return;

  /** 窄屏 / 竖屏下节点面板贴底显示，由样式表固定，不再跟随节点浮动 */
  if (mobileLayout.matches) {
    menuEl.style.left = '';
    menuEl.style.top = '';
    return;
  }

  const point = view.screenPosition(selected);
  if (!point) return;

  const rect = canvas.getBoundingClientRect();
  const width = menuEl.offsetWidth;
  const height = menuEl.offsetHeight;

  let left = rect.left + point.x + 26;
  if (left + width > window.innerWidth - 8) left = rect.left + point.x - width - 26;
  left = Math.max(8, Math.min(window.innerWidth - width - 8, left));

  /** 面板顶端避让顶栏，否则节点靠上时会盖住气力、灵石与岁月 */
  const topLimit = topBarEl.getBoundingClientRect().bottom + 8;
  const maxTop = Math.max(topLimit, window.innerHeight - height - 8);
  const top = Math.min(maxTop, Math.max(topLimit, rect.top + point.y - height / 2));

  menuEl.style.left = `${left}px`;
  menuEl.style.top = `${top}px`;
}

function percent(value: number): string {
  return `${value >= 0 ? '+' : ''}${(value * 100).toFixed(0)}%`;
}

function renderConflictPanel(): void {
  const conflict = pending?.view.conflict;
  if (!conflict) {
    conflictPanelEl.hidden = true;
    conflictPanelEl.replaceChildren();
    return;
  }

  conflictPanelEl.hidden = false;
  const head = el('div', 'conflict-head');
  head.append(
    el('span', 'conflict-enemy', conflict.enemyName),
    el('span', 'conflict-round', `第 ${conflict.round} / ${conflict.rounds} 回合`),
  );

  const barWrap = el('div', 'conflict-hp');
  const bar = el('span', 'conflict-hp-bar');
  const fill = el('span', 'conflict-hp-fill');
  fill.style.width = `${Math.min(100, (conflict.hp / Math.max(1, conflict.maxHp)) * 100).toFixed(1)}%`;
  bar.append(fill);
  barWrap.append(bar, el('span', 'conflict-hp-text', `${conflict.hp} / ${conflict.maxHp}`));
  head.append(barWrap);

  const intent = el('div', `conflict-intent threat-${conflict.intent.threat}`);
  const intentHead = el('div', 'conflict-intent-head');
  intentHead.append(
    el('span', 'conflict-intent-label', `敌方意图：${conflict.intent.label}`),
    el('span', `threat-badge threat-${conflict.intent.threat}`, THREAT_LABEL[conflict.intent.threat]),
  );
  if (conflict.intent.lethal !== 'none') {
    intentHead.append(
      el('span', `threat-badge lethal-${conflict.intent.lethal}`, LETHAL_LABEL[conflict.intent.lethal]),
    );
  }
  intent.append(intentHead, el('div', 'conflict-intent-text', conflict.intent.text));
  if (conflict.nextIntent) {
    intent.append(
      el(
        'div',
        'conflict-next',
        `下一回合：${conflict.nextIntent.label}（${THREAT_LABEL[conflict.nextIntent.threat]}）`,
      ),
    );
  }

  conflictPanelEl.replaceChildren(head, intent);
}

/** 音频随场景与氛围切换：所在秘境/地图决定 BGM 与环境音，冲突时切紧张音型 */
function syncAudioScene(): void {
  audio.setScene(sceneIdFor(world.realmId, Boolean(state.submapId)));
  audio.setMood(pending?.view.kind === 'conflict' ? 'conflict' : 'calm');
}

/**
 * 事件卡顶部插画/立绘：多回合冲突用妖兽拦路、指定灵山事件用山门晨雾、对话卡用 NPC 立绘；
 * 无图、坏图或结算态隐藏容器，回到纯文字卡。
 */
/* ===== 第二阶段 C-022 接线区：线索堪舆 / 远航秘境 / 自律策略（WorkBuddy 独占 main.ts） ===== */

const cluePanel = createCluePanel();
const expeditionPanel = createExpeditionPanel();
const strategyPanel = createStrategyPanel();
let strategySectionOpen = false;
let clueOverlayOpen = false;
let expeditionOverlayOpen = false;
let expeditionOverlayTargetId: string | null = null;
let reopenExpeditionAfterEvent = false;

function createAuxOverlay(
  id: string,
  headingText: string,
  onClose: () => void,
): { root: HTMLElement; body: HTMLElement } {
  const root = el('div', 'event aux-overlay');
  root.id = id;
  root.style.zIndex = '12';
  root.hidden = true;
  const card = el('div', 'event-card drawer-card aux-card');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  const head = el('div', 'menu-head');
  const heading = el('h2', 'menu-heading', headingText);
  const closeBtn = el('button', 'mini menu-close aux-close-btn', '关闭');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', onClose);
  head.append(heading, closeBtn);
  const body = el('div', 'aux-overlay-body');
  card.append(head, body);
  root.append(card);
  root.addEventListener('click', (event) => {
    if (event.target === root) onClose();
  });
  document.body.append(root);
  return { root, body };
}

const clueOverlay = createAuxOverlay('clue-overlay', '传闻与堪舆', closeClueOverlay);
clueOverlay.body.append(cluePanel.element);
const expeditionOverlay = createAuxOverlay('expedition-overlay', '远航秘境', closeExpeditionOverlay);
expeditionOverlay.body.append(expeditionPanel.element);

function closeClueOverlay(): void {
  clueOverlayOpen = false;
  clueOverlay.root.hidden = true;
}

function closeExpeditionOverlay(): void {
  expeditionOverlayOpen = false;
  expeditionOverlay.root.hidden = true;
}

function closeAuxOverlays(): void {
  closeClueOverlay();
  closeExpeditionOverlay();
}

function refreshCluePanel(): void {
  const items = availableClues(state, world).map((item) => ({
    id: item.clue.id,
    title: item.clue.title,
    text: item.clue.text,
    targetLabel: world.map.nodes[item.clue.targetNode]?.name ?? item.clue.targetNode,
    costDays: item.clue.costDays,
    costQili: item.clue.costQili,
    grantLabel: item.clue.grantExplore === 'deep' ? '深度探查' : '揭开迷雾',
    canSurvey: item.canSurvey,
    ...(item.reason !== undefined ? { reason: item.reason } : {}),
  }));
  cluePanel.update({
    items,
    onSurvey: (clueId) => {
      const res = surveyClue(state, world, clueId);
      if (!res.ok) {
        pushBubble(res.reason ?? '当前还不宜循线外出', 'notice');
        refreshCluePanel();
        return;
      }
      const synced = syncQuestsNow(res.state, { kind: 'none' });
      resultView = null;
      commit(synced.state, null, { chapter: false });
      pushBubble(`循线归来，历时 ${res.daysSpent ?? 0} 日`, 'notice');
      refreshCluePanel();
    },
  });
}

function openClueOverlay(): void {
  if (pending || resultView) return;
  closeExpeditionOverlay();
  clueOverlayOpen = true;
  clueOverlay.root.hidden = false;
  refreshCluePanel();
}

function applyExpeditionAction(res: ExpeditionActionResult, opensEvent: boolean): void {
  if (!res.ok) {
    pushBubble('当前还无法满足启程或深入的条件', 'notice');
    refreshExpeditionPanel();
    return;
  }
  if (res.notices && res.notices.length > 0) pushNotices(res.notices);

  if (opensEvent && res.pending) {
    if (res.state.expedition) reopenExpeditionAfterEvent = true;
    const synced = syncQuestsNow(res.state, { kind: 'none' });
    resultView = null;
    closeExpeditionOverlay();
    commit(synced.state, res.pending, { chapter: false });
    return;
  }

  const synced = syncQuestsNow(res.state, { kind: 'none' });
  resultView = null;
  commit(synced.state, null, { chapter: false });
  if (!state.expedition) {
    closeExpeditionOverlay();
  } else if (expeditionOverlayOpen) {
    refreshExpeditionPanel();
  }
}

function refreshExpeditionPanel(): void {
  const activeId = state.expedition?.id ?? expeditionOverlayTargetId;
  const viewModel = expeditionView(state, world, state.expedition ? undefined : (activeId ?? undefined));
  if (!viewModel) {
    closeExpeditionOverlay();
    return;
  }
  const def = (world.expeditions ?? []).find((candidate) => candidate.id === (state.expedition?.id ?? activeId));
  const entryCostText = def
    ? `启程代价：耗时 ${def.entryCost.days} 日 · 耗气力 ${def.entryCost.qili}。每层结束可选收帆撤离或深入下一层，未落袋收获在遇险时会部分损失。`
    : undefined;
  expeditionPanel.update({
    name: viewModel.name,
    desc: viewModel.desc,
    active: viewModel.active,
    layer: viewModel.layer,
    maxLayers: viewModel.maxLayers,
    affixName: viewModel.affixName ?? undefined,
    affixText: viewModel.affixText ?? undefined,
    nodes: viewModel.nodes.map((node) => ({
      index: node.index,
      label: `第 ${node.index + 1} 处岔路`,
      hint: '探查本层水势，战利品先存收获袋',
      done: node.done,
      enabled: node.enabled,
      ...(node.reason !== undefined ? { reason: node.reason } : {}),
    })),
    stash: viewModel.stash.map((item) => ({ label: item.name, count: item.count })),
    canEnter: viewModel.canEnter,
    entryCostText,
    enterReason: viewModel.enterReason,
    canExtract: viewModel.canExtract,
    canDescend: viewModel.canDescend,
    bossAvailable: viewModel.bossAvailable,
    onEnter: () => {
      const id = expeditionOverlayTargetId;
      if (!id) return;
      openConfirm({
        message: `确定启程前往「${viewModel.name}」吗？秘境中未落袋的收获在遇险时会部分损失，可随时选择收帆撤离。`,
        confirmLabel: '启程',
        run: () => applyExpeditionAction(enterExpedition(state, world, id), false),
      });
    },
    onExploreNode: (index) => {
      applyExpeditionAction(exploreExpeditionNode(state, world, index), true);
    },
    onExtract: () => {
      openConfirm({
        message: '确定收帆撤离吗？收获袋中的物品将收入行囊，并安全返回入口地点。',
        confirmLabel: '收帆撤离',
        run: () => applyExpeditionAction(extractExpedition(state, world), false),
      });
    },
    onDescend: () => {
      openConfirm({
        message: '确定深入下一层吗？下一层会重抽环境词缀，掉落更好但风险更高。',
        confirmLabel: '深入下一层',
        run: () => applyExpeditionAction(descendExpedition(state, world), false),
      });
    },
    onChallengeBoss: () => {
      openConfirm({
        message: '守关妖兽挡在前方。挑战失利将护命撤回入口并损失半数未落袋收获，要现在挑战吗？',
        confirmLabel: '挑战守关',
        run: () => applyExpeditionAction(challengeExpeditionBoss(state, world), true),
      });
    },
  });
}

function openExpeditionOverlay(expeditionId?: string): void {
  if (pending || resultView) return;
  closeClueOverlay();
  if (!state.expedition && expeditionId) expeditionOverlayTargetId = expeditionId;
  expeditionOverlayOpen = true;
  expeditionOverlay.root.hidden = false;
  refreshExpeditionPanel();
}

function strategyRuleViews(): {
  views: StrategyRuleView[];
  labelOf: (ruleId: string) => string;
} {
  const actionOptions = strategyActionOptions(state, world);
  const views: StrategyRuleView[] = state.strategy.rules.map((rule) => {
    const metricLabel =
      STRATEGY_METRIC_OPTIONS.find((opt) => opt.value === rule.when.metric)?.label ?? rule.when.metric;
    const opLabel =
      STRATEGY_OP_OPTIONS.find((opt) => opt.value === rule.when.op)?.label ?? rule.when.op;
    const actionValue =
      rule.action.type === 'useItem' ? rule.action.defId : rule.action.actionId;
    const option = actionOptions.find(
      (opt) => opt.type === rule.action.type && opt.value === actionValue,
    );
    const fallbackLabel =
      rule.action.type === 'useItem'
        ? (world.items[rule.action.defId]?.name ?? rule.action.defId)
        : (world.actions[rule.action.actionId]?.name ?? rule.action.actionId);
    return {
      id: rule.id,
      enabled: rule.enabled,
      metric: rule.when.metric,
      metricLabel,
      op: rule.when.op,
      opLabel,
      value: rule.when.value,
      actionType: rule.action.type,
      actionValue,
      actionLabel: option?.label ?? fallbackLabel,
    };
  });
  return {
    views,
    labelOf: (ruleId) => views.find((view) => view.id === ruleId)?.actionLabel ?? ruleId,
  };
}

function viewRuleToCore(rule: StrategyRuleView): Record<string, unknown> {
  return {
    id: rule.id,
    enabled: rule.enabled,
    when: { metric: rule.metric, op: rule.op, value: rule.value },
    action:
      rule.actionType === 'useItem'
        ? { type: 'useItem', defId: rule.actionValue }
        : { type: 'setPersistent', actionId: rule.actionValue },
  };
}

function applyStrategyDraft(views: readonly StrategyRuleView[], enabled: boolean): void {
  const next = setStrategyConfig(state, { enabled, rules: views.map(viewRuleToCore) });
  state = next;
  persist();
  renderTopBar();
  refreshStrategyPanel();
}

function refreshStrategyPanel(): void {
  const { views, labelOf } = strategyRuleViews();
  const reportCache = readCachedStrategyReport();
  const actionOptions = strategyActionOptions(state, world);
  strategyPanel.update({
    enabled: state.strategy.enabled,
    maxRules: MAX_STRATEGY_RULES,
    hideHeaderTitle: true,
    rules: views,
    metricOptions: STRATEGY_METRIC_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label })),
    opOptions: STRATEGY_OP_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label })),
    actionOptions,
    ...(reportCache ? { report: reportCache } : {}),
    onToggleAll: (enabled) => {
      state = setStrategyConfig(state, { enabled, rules: state.strategy.rules });
      persist();
      renderTopBar();
      refreshStrategyPanel();
    },
    onToggleRule: (ruleId, enabled) =>
      applyStrategyDraft(
        views.map((rule) => (rule.id === ruleId ? { ...rule, enabled } : rule)),
        state.strategy.enabled,
      ),
    onMoveRule: (ruleId, direction) => {
      const index = views.findIndex((rule) => rule.id === ruleId);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= views.length) return;
      const next = [...views];
      const [moved] = next.splice(index, 1);
      if (!moved) return;
      next.splice(target, 0, moved);
      applyStrategyDraft(next, state.strategy.enabled);
    },
    onRemoveRule: (ruleId) =>
      applyStrategyDraft(
        views.filter((rule) => rule.id !== ruleId),
        state.strategy.enabled,
      ),
    onEditRule: (ruleId: string, patch: StrategyRulePatch) => {
      applyStrategyDraft(
        views.map((rule) => {
          if (rule.id !== ruleId) return rule;
          const next: StrategyRuleView = {
            id: rule.id,
            enabled: patch.enabled ?? rule.enabled,
            metric: patch.metric ?? rule.metric,
            metricLabel: rule.metricLabel,
            op: patch.op ?? rule.op,
            opLabel: rule.opLabel,
            value: patch.value ?? rule.value,
            actionType: patch.actionType ?? rule.actionType,
            actionValue: patch.actionValue ?? rule.actionValue,
            actionLabel: rule.actionLabel,
          };
          return next;
        }),
        state.strategy.enabled,
      );
    },
    onAddRule: () => {
      if (state.strategy.rules.length >= MAX_STRATEGY_RULES) return;
      let seq = state.strategy.rules.length + 1;
      while (state.strategy.rules.some((rule) => rule.id === `sr_${seq}`)) seq += 1;
      const firstOption = actionOptions[0];
      const defaultType: string = firstOption ? firstOption.type : 'useItem';
      const defaultValue: string = firstOption ? firstOption.value : 'item_calm_pill';
      const defaultLabel: string = firstOption ? firstOption.label : '静心丹';
      applyStrategyDraft(
        [...views, {
          id: `sr_${seq}`,
          enabled: true,
          metric: 'dandu',
          metricLabel: '丹毒',
          op: 'gte',
          opLabel: '≥',
          value: 50,
          actionType: defaultType,
          actionValue: defaultValue,
          actionLabel: defaultLabel,
        }],
        state.strategy.enabled,
      );
    },
  });
}

function cacheStrategyReport(report: StrategyReport): void {
  const { labelOf } = strategyRuleViews();
  writeCachedStrategyReport(toStrategyReportData(report, (ruleId) => {
    const found = state.strategy.rules.find((rule) => rule.id === ruleId);
    if (!found) return ruleId;
    return strategyLabelFor(found.id, labelOf) ?? ruleId;
  }));
}

function strategyLabelFor(ruleId: string, fallbackOf: (id: string) => string): string {
  const { views } = strategyRuleViews();
  const view = views.find((item) => item.id === ruleId);
  if (view) {
    const action = view.actionType === 'useItem' ? `服${view.actionLabel}` : `切${view.actionLabel}`;
    return `${view.metricLabel}${view.opLabel}${view.value}→${action}`;
  }
  return fallbackOf(ruleId);
}

function renderEventArt(): void {
  eventArtEl.replaceChildren();
  if (!pending || resultView || breakthroughDialog) {
    eventArtEl.hidden = true;
    eventArtEl.className = 'event-art';
    return;
  }
  const npcPortrait = pending.dialogue ? portraitSrcForNpc(pending.npcId) : null;
  const illustration = pending.dialogue
    ? null
    : eventArtFor({
        kind: pending.view.kind,
        id: pending.view.id,
        hasEnemy: Boolean(pending.def.enemy),
      });
  const src = npcPortrait ?? illustration;
  if (!src) {
    eventArtEl.hidden = true;
    eventArtEl.className = 'event-art';
    return;
  }
  const portrait = Boolean(npcPortrait);
  eventArtEl.className = portrait ? 'event-art event-art-portrait' : 'event-art event-art-illustration';
  const img = decorativeImage(src, portrait ? 'event-art-portrait-img' : 'event-art-img', { lazy: false });
  if (!img) {
    eventArtEl.hidden = true;
    return;
  }
  img.addEventListener('error', () => {
    eventArtEl.hidden = true;
  });
  eventArtEl.append(img);
  eventArtEl.hidden = false;
}

function renderEvent(): void {
  syncAudioScene();
  renderEventArt();
  if (resultView) {
    eventEl.hidden = false;
    conflictPanelEl.hidden = true;
    eventTitleEl.textContent = resultView.title;
    eventTextEl.textContent = resultView.notices.join('　');
    eventChoicesEl.hidden = true;
    eventResultEl.hidden = false;

    deltaListEl.replaceChildren();

    const check = resultView.check;
    if (check) {
      deltaListEl.append(
        el(
          'li',
          check.success ? 'delta gain' : 'delta loss',
          `检定：掷骰 ${check.roll} + ${CHECK_ATTR_LABEL[check.attr] ?? ''}修正 ${check.modifier} = ${check.roll + check.modifier}，难度 ${check.dc} → ${check.success ? '成功' : '失败'}`,
        ),
      );
    }

    for (const delta of resultView.deltas) {
      const text = describeDelta(delta);
      if (!text) continue;
      deltaListEl.append(el('li', delta.after >= delta.before ? 'delta gain' : 'delta loss', text));
    }
    if (deltaListEl.childElementCount === 0 && resultView.notices.length === 0) {
      deltaListEl.append(el('li', 'delta', '无事发生'));
    }
    return;
  }

  if (pending) {
    eventEl.hidden = false;
    eventChoicesEl.hidden = false;
    eventResultEl.hidden = true;
    eventTitleEl.textContent =
      pending.view.kind === 'conflict' ? `冲突 · ${pending.view.title}` : pending.view.title;
    renderConflictPanel();
    eventTextEl.textContent = pending.view.text;
    eventChoicesEl.replaceChildren();

    /** 对话窗口 2.0 统一走 dialogue-panel 渲染（带 tone 标签，无 tone 时样式与旧卡一致） */
    renderDialogueChoices(
      eventChoicesEl,
      pending.view.choices.map((choice) => {
        const dangerous = choice.risk === 'high' || choice.lethal !== 'none';
        const details: string[] = [];
        if (choice.check) {
          details.push(
            `${CHECK_ATTR_LABEL[choice.check.attr] ?? ''}检定 · 难度 ${choice.check.dc} · 成功率 ${(choice.check.chance * 100).toFixed(0)}%`,
          );
        }
        if (choice.risk) details.push(`风险：${THREAT_LABEL[choice.risk]}`);
        if (choice.enemyDamage && (choice.enemyDamage.success > 0 || choice.enemyDamage.failure > 0)) {
          details.push(
            choice.enemyDamage.failure > 0
              ? `伤敌 ${choice.enemyDamage.success}/${choice.enemyDamage.failure}`
              : `伤敌 ${choice.enemyDamage.success}`,
          );
        }
        if (choice.retreat) details.push('撤退 · 结束冲突');
        if (choice.lethal !== 'none') details.push(LETHAL_LABEL[choice.lethal]);
        if (choice.hint) details.push(choice.hint);
        return {
          index: choice.index,
          label: choice.label,
          ...(choice.tone !== undefined ? { tone: choice.tone } : {}),
          ...(choice.source !== undefined ? { source: choice.source } : {}),
          details,
          variantClass: choice.source
            ? `choice choice-kit${dangerous ? ' choice-danger' : ''}`
            : dangerous
              ? 'choice choice-danger'
              : 'choice',
        };
      }),
      (index) => choose(index),
    );

    /** 章末钩子这类无选项卡片：只给一个「继续」关掉 */
    if (pending.view.choices.length === 0) {
      const button = el('button', 'choice', '继续');
      button.addEventListener('click', dismissPending);
      eventChoicesEl.append(button);
    }
    return;
  }

  if (breakthroughDialog) {
    const odds = breakthroughOdds(state, world);
    eventEl.hidden = false;
    conflictPanelEl.hidden = true;
    eventChoicesEl.hidden = false;
    eventResultEl.hidden = true;
    eventTitleEl.textContent = `冲击${realmName(state.realm + 1)}`;
    eventTextEl.textContent = `成功率 ${(odds.chance * 100).toFixed(0)}%（${odds.modifiers
      .map((modifier) => `${modifier.label} ${percent(modifier.value)}`)
      .join('，')}）。失败将损失三成修为与仙力，并滋生心魔。`;
    eventChoicesEl.replaceChildren();

    const confirm = el('button', 'choice', '引动天劫');
    confirm.addEventListener('click', attemptNow);
    const cancel = el('button', 'choice', '再等等');
    cancel.addEventListener('click', () => {
      breakthroughDialog = false;
      renderEvent();
    });
    eventChoicesEl.append(confirm, cancel);
    return;
  }

  eventEl.hidden = true;
  conflictPanelEl.hidden = true;
}

function attemptNow(): void {
  const before = state;
  const result = attemptBreakthrough(state, world);
  const synced = syncQuestsNow(result.state, { kind: 'none' });

  breakthroughDialog = false;
  resultView = {
    title: result.success ? `突破成功 · ${realmName(synced.state.realm)}` : '突破失败',
    deltas: [...result.deltas, ...synced.rewards],
    notices: [
      ...synced.completed.map((def) => `任务完成：${def.title}`),
      ...deathNotices(before, synced.state),
    ],
    check: null,
  };

  pushBubbles(resultView.deltas);
  pushNotices(resultView.notices);
  audio.play(result.success ? 'breakthrough' : 'breakthrough-fail');
  commit(synced.state, null, { chapter: false });
  void animator.playBreakthrough({
    success: result.success,
    title: result.success ? `突破成功 · ${realmName(synced.state.realm)}` : '突破失败',
  });
}

function renderHud(): void {
  renderTopBar();
  renderQuests();
  renderPeople();
  renderLocal();
  renderGoals();
  renderCodex();
  renderStats();
  renderNodeMenu();
  /** 章末钩子：等其他弹窗都关掉再补上 */
  flushHooks();
  renderEvent();
  renderEnding();
  renderTipBanner();
}

function deathNotices(before: GameState, after: GameState): string[] {
  const notices: string[] = [];
  for (const def of world.npcs) {
    if (before.npcs[def.id]?.alive === true && after.npcs[def.id]?.alive === false) {
      notices.push(`故人凋零：${def.name}`);
    }
  }
  return notices;
}

/** 记录本批刚完成、且挂了章末钩子的任务；失败/重入都不会重复入队 */
function queueHooks(before: GameState, after: GameState): void {
  for (const def of world.quests) {
    if (!def.hook) continue;
    if (before.quests[def.id]?.status === 'done') continue;
    if (after.quests[def.id]?.status !== 'done') continue;
    if (!world.hooks.some((hook) => hook.id === def.hook)) continue;
    hookQueue.push(def.hook);
  }
}

/** 没有其他弹窗时，把队列里的钩子逐条弹出来 */
function flushHooks(): void {
  while (hookQueue.length > 0) {
    if (menuView !== 'closed' || pending || resultView || breakthroughDialog || pathPickerOpen || isDead(state)) return;

    const hookId = hookQueue.shift();
    const hook = world.hooks.find((candidate) => candidate.id === hookId);
    if (!hook) continue;

    const { def, view } = presentHook(hook);
    pending = {
      def,
      view,
      remainingDays: 0,
      pools: [],
      cultivation: 0,
      eventChance: 0,
      minGap: 0,
      npcName: null,
      hook: true,
    };
    audio.play('chapter');
    void animator.playChapter({ title: def.title, subtitle: '章末钩子' });
    return;
  }
}

/** 钩子卡没有选项，点「继续」直接关掉 */
function dismissPending(): void {
  if (!pending) return;
  pending = null;
  renderHud();
}

/** 本批刚完成的任务（状态由非 done 变为 done） */
function newlyCompletedQuests(before: GameState, after: GameState) {
  return world.quests.filter(
    (def) => before.quests[def.id]?.status !== 'done' && after.quests[def.id]?.status === 'done',
  );
}

function commit(
  next: GameState,
  nextPending: PendingEvent | null,
  options: { chapter?: boolean } = {},
): void {
  const before = state;
  const settled = settleAchievements(next);
  const completed = newlyCompletedQuests(before, settled);
  queueHooks(before, settled);
  state = withPending(settled, nextPending);
  pending = nextPending;
  if (nextPending) closeAuxOverlays();
  if (nextPending) audio.play('event');
  persist();
  view.setScene(scene());
  renderHud();
  notifyLocalChanges(before, state);

  /** 章节完成过场：挂了章末钩子的任务由钩子弹出时统一播放，避免与钩子弹窗错位 */
  const chapter = completed.find((def) => !def.hook);
  if (options.chapter !== false && chapter && !nextPending) {
    audio.play('chapter');
    void animator.playChapter({
      title: `章节完成 · ${chapter.title}`,
      subtitle: chapter.chapter ? `第 ${chapter.chapter} 章` : '主线推进',
    });
  }
}

function enterSubmapNow(submapId: string): void {
  const next = enterSubmap(state, world, submapId);
  if (!next) {
    pushBubble('禁制未解，此地暂时进不去', 'notice');
    return;
  }
  const destination = activeMap(world, next).graph.nodes[next.location]?.name ?? '秘境';
  resetSession(next, { kind: 'travel', node: next.location });
  audio.play('travel');
  void animator.playTravel({ from: null, to: null, destination });
}

function leaveSubmap(): void {
  const next = exitSubmap(state, world);
  if (!next) return;
  const destination = activeMap(world, next).graph.nodes[next.location]?.name ?? '';
  resetSession(next, { kind: 'travel', node: next.location });
  audio.play('travel');
  void animator.playTravel({ from: null, to: null, destination });
}

function runAction(actionId: string): void {  const before = state;
  const result = performAction(state, activeWorld(world, state), actionId);
  if (!result.ok) {
    pushBubble(ACTION_REASON[result.reason], 'notice');
    return;
  }

  const synced = syncQuestsNow(result.state, { kind: 'none' });
  pushBubbles([...diffState(before, synced.state), ...synced.rewards]);
  pushNotices([
    ...synced.completed.map((def) => `任务完成：${def.title}`),
    ...deathNotices(before, synced.state),
  ]);
  if (!result.pending) audio.play('action');
  commit(synced.state, result.pending);
}

function choose(choiceIndex: number): void {
  if (!pending) return;

  const before = state;
  const label = pending.view.choices.find((choice) => choice.index === choiceIndex)?.label ?? '';
  const result = resolvePending(state, activeWorld(world, state), pending, choiceIndex);
  const conflict = result.conflict;
  /**
   * 对话卡推 talk 类任务；普通事件与已结束的冲突推 event 类任务；
   * 多回合冲突的中间回合不推任务，避免主线在胜负未分时提前完成。
   */
  const signal =
    pending.dialogue && pending.npcId
      ? ({ kind: 'talk', npc: pending.npcId } as const)
      : conflict && conflict.outcome === 'continue'
        ? ({ kind: 'none' } as const)
        : ({ kind: 'event', eventId: pending.def.id } as const);
  const synced = syncQuestsNow(result.state, signal);

  /** C-022 多幕链：有接续幕时直接展示下一幕，不停中间 resultView，只以轻提示展示本幕变化 */
  if (result.chainedNext) {
    resultView = null;
    pushBubbles(result.deltas);
    pushNotices([
      ...(result.notices ?? []),
      ...synced.completed.map((def) => `任务完成：${def.title}`),
      ...deathNotices(before, synced.state),
    ]);
    commit(synced.state, result.chainedNext, { chapter: false });
    return;
  }

  const conflictNotices: string[] = [];
  if (conflict) {
    if (conflict.damage > 0) conflictNotices.push(`伤敌 ${conflict.damage}`);
    conflictNotices.push(`${conflict.enemyName} 气血 ${conflict.enemyHp}/${conflict.enemyMaxHp}`);
    if (conflict.intentLabel) conflictNotices.push(`${conflict.enemyName}：${conflict.intentLabel}`);
    if (conflict.outcome === 'win') conflictNotices.push('胜负已分');
    else if (conflict.outcome === 'retreat') conflictNotices.push('脱离冲突');
    else if (conflict.outcome === 'timeout') conflictNotices.push('回合已尽');
    else if (conflict.outcome === 'down') conflictNotices.push('仙力耗尽');
  }

  resultView = {
    title: conflict
      ? `${pending.view.title} · ${label}（第 ${conflict.round}/${conflict.rounds} 回合）`
      : `${pending.view.title} · ${label}`,
    deltas: [...result.deltas, ...synced.rewards],
    notices: [
      ...conflictNotices,
      ...synced.completed.map((def) => `任务完成：${def.title}`),
      ...deathNotices(before, synced.state),
      ...(result.notices ?? []),
    ],
    check: result.check,
  };

  pushBubbles(resultView.deltas);
  pushNotices(resultView.notices);
  if (conflict) {
    audio.play(
      conflict.outcome === 'win'
        ? 'victory'
        : conflict.outcome === 'retreat'
          ? 'retreat'
          : conflict.damage > 0
            ? 'strike'
            : result.check
              ? result.check.success
                ? 'success'
                : 'failure'
              : 'tap',
    );
  } else {
    audio.play(result.check ? (result.check.success ? 'success' : 'failure') : 'tap');
  }
  commit(synced.state, result.pending);
  if (conflict) {
    void animator.playConflict({
      outcome: conflict.outcome,
      label,
      damage: conflict.damage,
      enemyName: conflict.enemyName,
      enemyActed: conflict.intentLabel !== null,
      intentLabel: conflict.intentLabel,
    });
  }
}

function continueEvent(): void {
  resultView = null;
  flushHooks();
  if (reopenExpeditionAfterEvent) {
    const shouldReopen = Boolean(state.expedition) && !pending && !resultView;
    reopenExpeditionAfterEvent = false;
    if (shouldReopen) openExpeditionOverlay();
  }
  renderEvent();
}

function setPersistent(actionId: string | null): void {
  state = { ...state, persistentAction: actionId };
  persist();
  renderNodeMenu();
}

function runCraft(recipeId: string): void {
  const before = state;
  const recipe = world.recipes.find((candidate) => candidate.id === recipeId);
  const activeHeat = recipe ? heatFor(recipe.artId) : 'zhong';
  const result = craft(state, world, recipeId, activeHeat);
  if (!result.ok) {
    pushBubble(craftFailureText(result.reason, recipe), 'notice');
    return;
  }

  /** 只有出成器才推进 craft 类任务；炼废 / 锻废不计 */
  const signal = result.success && result.item
    ? ({ kind: 'craft', item: result.item.defId } as const)
    : ({ kind: 'none' } as const);
  const synced = syncQuestsNow(result.state, signal);

  const artId = recipe?.artId ?? '';
  const verb = artId === 'forging' ? '锻成' : '炼成';
  const itemName = result.item ? (world.items[result.item.defId]?.name ?? '') : '';
  const success = Boolean(result.success && result.item);
  const resultText = result.item
    ? `${verb} ${QUALITY_LABEL[result.item.quality]}·${itemName}`
    : artId === 'forging'
      ? '锻造失败'
      : artId === 'alchemy'
        ? '炸炉了'
        : '此次未成';

  /** 状态先行提交，气泡与任务提示等动画（或被跳过/禁用）结束后再结算 */
  const settle = (): void => {
    pushBubbles(diffState(before, synced.state));
    if (success) {
      pushBubble(resultText, 'gain');
    } else {
      pushBubble(artId === 'forging' ? '锻造失败' : '炼丹失败', 'loss');
    }
    pushNotices([
      ...synced.completed.map((def) => `任务完成：${def.title}`),
      ...deathNotices(before, synced.state),
    ]);
  };

  commit(synced.state, null, { chapter: false });

  if (artId === 'alchemy' && recipe) {
    audio.play(success ? 'alchemy' : 'failure');
    void animator
      .playAlchemy({ success, heat: activeHeat, recipeName: recipe.name, resultText })
      .then(settle);
    return;
  }
  if (artId === 'forging') {
    audio.play(success ? 'forge' : 'failure');
    void animator.playForge({ success }).then(settle);
    return;
  }
  audio.play(success ? 'success' : 'failure');
  void animator.playGeneric({ success }).then(settle);
}

function runReforge(uid: string, sealIndex: number | null): void {
  const before = state;
  const result = reforge(state, world, uid, sealIndex);
  if (!result.ok) {
    pushBubble(REFORGE_REASON[result.reason], 'notice');
    return;
  }
  pushBubbles(diffState(before, result.state));
  const name = world.items[result.item.defId]?.name ?? '';
  pushBubble(`重铸完成：${QUALITY_LABEL[result.item.quality]}·${name}`, 'gain');
  if (result.sealed) pushBubble(`保留「${affixText(result.sealed)}」`, 'notice');
  audio.play('reforge');
  commit(result.state, null);
  void animator.playAcquire({
    mode: 'reforge',
    label: '重铸完成',
    sublabel: `${QUALITY_LABEL[result.item.quality]}·${name}`,
    success: true,
  });
}

function runDeployFormation(uid: string): void {
  const result = deployFormation(state, world, uid);
  if (!result.ok) {
    pushBubble(FORMATION_REASON[result.reason], 'notice');
    return;
  }
  pushBubble(`布置阵法：${result.def.name}（${result.def.formation?.days ?? 0} 日）`, 'gain');
  if (result.replaced) {
    const old = world.items[result.replaced.defId]?.name ?? '旧阵';
    pushBubble(`旧阵「${old}」已被替换`, 'notice');
  }
  audio.play('success');
  commit(result.state, null);
}

function runDispatchPuppet(uid: string): void {
  const result = dispatchPuppet(state, world, uid);
  if (!result.ok) {
    pushBubble(PUPPET_DISPATCH_REASON[result.reason], 'notice');
    return;
  }
  const def = world.items[result.record.item.defId];
  pushBubble(`派驻傀儡：${def?.name ?? ''}`, 'gain');
  if (def?.puppet?.requiresFormation && !activeFormation(result.state, world)) {
    pushBubble('此地尚无生效阵法，傀儡暂不能开工', 'notice');
  }
  audio.play('success');
  commit(result.state, null);
}

function runRecallPuppet(nodeId: string): void {
  const result = recallPuppet(state, world, nodeId);
  if (!result.ok) {
    pushBubble('此地没有派驻的傀儡', 'notice');
    return;
  }
  const name = world.items[result.item.defId]?.name ?? '';
  pushBubble(`召回傀儡：${name}`, 'gain');
  if (result.outputs.length > 0) {
    const text = result.outputs
      .map((output) => `${world.items[output.itemId]?.name ?? output.itemId}×${output.count}`)
      .join(' ');
    pushBubble(`取回产出：${text}`, 'gain');
  }
  audio.play('tap');
  commit(result.state, null);
}

function runBuy(nodeId: string, index: number): void {
  const before = state;
  const result = buyItem(state, world, nodeId, index);
  if (!result.ok) {
    pushBubble(SHOP_REASON[result.reason], 'notice');
    return;
  }

  const synced = syncQuestsNow(result.state, { kind: 'none' });
  pushBubbles(diffState(before, synced.state));
  pushBubble(`买入 ${result.itemName}`, 'gain');
  audio.play('tap');
  commit(synced.state, null);
}

function runSell(nodeId: string, uid: string): void {
  const before = state;
  const result = sellItem(state, world, nodeId, uid);
  if (!result.ok) {
    pushBubble(SHOP_REASON[result.reason], 'notice');
    return;
  }

  const synced = syncQuestsNow(result.state, { kind: 'none' });
  pushBubbles(diffState(before, synced.state));
  pushBubble(`卖出 ${result.itemName}`, 'gain');
  audio.play('tap');
  commit(synced.state, null);
}

function switchDaotu(id: string): void {
  const before = state;
  const result = switchDaotuCore(state, world, id);
  if (!result.ok) {
    pushBubble(DAOTU_REASON[result.reason], 'notice');
    return;
  }

  const target = world.daotu.find((candidate) => candidate.id === id);
  pushBubble(`改修${target?.name ?? id}：修为清零，仙力与心境受损`, 'notice');
  pushBubbles(diffState(before, result.state));
  audio.play('notice');
  state = settleAchievements(result.state);
  persist();
  renderHud();
}

function runLearn(uid: string): void {  const before = state;
  const result = learnTechnique(state, world, uid);
  if (!result.ok) {
    if (result.reason === 'no-slot') {
      const cap = techniqueSlotCap(state, world);
      pushBubble(Number.isFinite(cap) ? `已学满 ${cap} 门功法` : LEARN_REASON['no-slot'], 'notice');
      return;
    }
    pushBubble(LEARN_REASON[result.reason], 'notice');
    return;
  }

  const synced = syncQuestsNow(result.state, { kind: 'none' });
  pushBubbles(diffState(before, synced.state));
  pushBubble(`参悟 ${result.technique.name}`, 'gain');
  audio.play('success');
  commit(synced.state, null);
}

function runPlant(cropId: string): void {  const result = plant(state, world, cropId);
  if (!result.ok) {
    pushBubble(FARM_REASON[result.reason], 'notice');
    return;
  }
  audio.play('tap');
  commit(result.state, null);
}

function runHarvest(index: number): void {
  const result = harvest(state, world, index);
  if (!result.ok) {
    pushBubble(FARM_REASON[result.reason], 'notice');
    return;
  }

  const synced = syncQuestsNow(result.state, { kind: 'none' });
  audio.play('harvest');
  pushBubble(`收获 ${result.items.length} 株`, 'gain');
  commit(synced.state, null);
  const names = result.items
    .map((item) => world.items[item.defId]?.name ?? item.defId)
    .slice(0, 3)
    .join('、');
  void animator.playAcquire({
    mode: 'gain',
    label: '收获',
    sublabel: result.items.length > 3 ? `${names} 等 ${result.items.length} 株` : names || `${result.items.length} 株`,
    success: true,
  });
}

function runUseItem(uid: string): void {
  const rng = new Rng(state.rng);
  const result = useItem(state, world, uid, rng);
  if (!result.ok) {
    pushBubble(ITEM_REASON[result.reason], 'notice');
    return;
  }

  pushBubbles(result.deltas);
  audio.play('harvest');
  commit({ ...result.state, rng: rng.snapshot() }, null);
}

/* 批量使用数量选择弹窗（合并道具后由用户选择本次服用/使用数量） */
interface QuantityRequest {
  group: InventoryGroup;
  def: ItemDef;
  verb: string;
  count: number;
}

let quantityRequest: QuantityRequest | null = null;

function renderQuantityDialog(): void {
  const req = quantityRequest;
  if (!req) return;
  const max = req.group.count;
  req.count = Math.max(1, Math.min(max, Math.floor(req.count) || 1));
  qtyTitleEl.textContent = `${QUALITY_LABEL[req.group.quality]}·${req.def.name}（持有 ${max}）`;
  qtyDescEl.textContent = `选择本次${req.verb}数量。批量使用将逐份结算药效、丹毒与药性递减。`;
  qtyInputEl.max = String(max);
  if (document.activeElement !== qtyInputEl) qtyInputEl.value = String(req.count);
  qtyMinusButton.disabled = req.count <= 1;
  qtyPlusButton.disabled = req.count >= max;
  qtyMaxButton.disabled = req.count >= max;
  qtyYesButton.textContent = `${req.verb} ×${req.count}`;
}

function openQuantityDialog(group: InventoryGroup, def: ItemDef, verb: string): void {
  quantityRequest = { group, def, verb, count: 1 };
  closeConfirm();
  qtyOverlayEl.hidden = false;
  renderQuantityDialog();
}

function closeQuantityDialog(): void {
  quantityRequest = null;
  qtyOverlayEl.hidden = true;
}

qtyMinusButton.addEventListener('click', () => {
  if (!quantityRequest) return;
  quantityRequest.count -= 1;
  renderQuantityDialog();
});
qtyPlusButton.addEventListener('click', () => {
  if (!quantityRequest) return;
  quantityRequest.count += 1;
  renderQuantityDialog();
});
qtyMaxButton.addEventListener('click', () => {
  if (!quantityRequest) return;
  quantityRequest.count = quantityRequest.group.count;
  renderQuantityDialog();
});
qtyInputEl.addEventListener('input', () => {
  if (!quantityRequest) return;
  const parsed = Number(qtyInputEl.value);
  if (Number.isFinite(parsed)) {
    quantityRequest.count = parsed;
    renderQuantityDialog();
  }
});
qtyInputEl.addEventListener('blur', () => renderQuantityDialog());
qtyYesButton.addEventListener('click', () => {
  const req = quantityRequest;
  closeQuantityDialog();
  if (!req) return;
  const uids = req.group.items.slice(0, req.count).map((item) => item.uid);
  const rng = new Rng(state.rng);
  const result = useItemsBatch(state, world, uids, rng);
  if (result.usedCount === 0) {
    pushBubble(ITEM_REASON['not-usable'], 'notice');
    return;
  }
  audio.play('harvest');
  const label = `${QUALITY_LABEL[req.group.quality]}·${req.def.name}`;
  pushBubble(`${req.verb} ${label} ×${result.usedCount}`, 'gain');
  commit({ ...result.state, rng: rng.snapshot() }, null);
});
qtyNoButton.addEventListener('click', () => closeQuantityDialog());
qtyOverlayEl.addEventListener('click', (event) => {
  if (event.target === qtyOverlayEl) closeQuantityDialog();
});

function runEquip(uid: string): void {
  const result = equipItem(state, world.items, uid);
  if (!result.ok) {
    pushBubble(ITEM_REASON[result.reason], 'notice');
    return;
  }
  audio.play('tap');
  commit(result.state, null);
}

function runAcceptCommission(id: string): void {
  const result = acceptCommission(state, world, id);
  if (!result.ok) {
    pushBubble(COMMISSION_FAILURE_TEXT[result.reason], 'notice');
    return;
  }
  const def = world.loops.commissions.find((candidate) => candidate.id === id);
  pushBubble(`接下委托：${def?.title ?? id}`, 'gain');
  audio.play('success');
  /** 接取后立刻同步一次：已在目标地点 / 已持有物品等前置可能当场满足 */
  const synced = syncQuestsNow(result.state, { kind: 'none' });
  pushBubbles(synced.rewards);
  /** commit 的旧状态里还没有 active 记录，当场完成的提示在这里补一条 */
  if (synced.state.commissions[id]?.status !== 'active') {
    pushBubble(`委托完成：${def?.title ?? id}`, 'gain');
  }
  commit(synced.state, null);
}

function runBuyLegacy(id: string): void {
  const result = buyLegacyRank(state, world, id);
  if (!result.ok) {
    pushBubble(LEGACY_REASON[result.reason], 'notice');
    return;
  }
  const def = world.legacyUpgrades.find((upgrade) => upgrade.id === id);
  pushBubble(`传承提升：${def?.name ?? id}（${result.rank}/${def?.maxRank ?? result.rank} 阶）`, 'gain');
  audio.play('success');
  commit(result.state, null);
}

function runBind(uid: string): void {
  const before = state;
  const result = bindArtifact(state, world, uid);
  if (!result.ok) {
    pushBubble(BOND_REASON[result.reason], 'notice');
    return;
  }

  const item = state.inventory.find((candidate) => candidate.uid === uid);
  const def = item ? world.items[item.defId] : undefined;
  pushBubbles(diffState(before, result.state));
  pushBubble(
    result.transferred
      ? `改绑本命 ${def?.name ?? ''}：蕴养减半，灵石与气力有损`
      : `祭炼本命法器 ${def?.name ?? ''}`,
    result.transferred ? 'notice' : 'gain',
  );
  audio.play(result.transferred ? 'notice' : 'success');
  const synced = syncQuestsNow(result.state, { kind: 'none' });
  commit(synced.state, null);
}

function goToSelected(): void {
  if (!selected) return;

  const before = state;
  const origin = state.location;
  const destination = selected;
  const result = travelTo(state, activeWorld(world, state), destination);
  if (!result.ok) {
    pushBubble(TRAVEL_REASON[result.reason], 'notice');
    return;
  }

  /** 动画坐标按提交前的镜头取，状态与镜头均不受动画影响 */
  const fromPos = view.screenPosition(origin);
  const toPos = view.screenPosition(destination);
  const destinationName = activeMap(world, result.state).graph.nodes[destination]?.name ?? destination;

  const synced = syncQuestsNow(result.state, { kind: 'travel', node: selected });
  pushBubbles([...diffState(before, synced.state), ...synced.rewards]);
  pushNotices([
    ...synced.completed.map((def) => `任务完成：${def.title}`),
    ...deathNotices(before, synced.state),
  ]);

  /** 窄屏抵达新地点后收起面板，回到地图；桌面端仍自动选中新地点 */
  selected = mobileLayout.matches ? null : synced.state.location;
  if (!result.pending) audio.play('action');
  commit(synced.state, result.pending);
  /** 抵达新地点不再强制重置相机：保留玩家当前的缩放与视角 */
  if (synced.state.location !== origin) {
    audio.play('travel');
    void animator.playTravel({ from: fromPos, to: toPos, destination: destinationName });
  }
}

function persist(): void {
  const now = Date.now();
  writeSave(store, state, now);
  savedGame = { ok: true, state: { ...state, savedAt: now } };
}

function updateHeroTooltip(): void {
  const attrs = state.attrs;
  const tideStatus = tideInfo(state, world);
  heroTooltipView.update({
    realm: realmName(state.realm),
    xiuwei: `${fmt(state.xiuwei)} / ${fmt(xiuweiNeed(state.realm))}`,
    qili: `${fmt(attrs.qili)} / ${fmt(attrs.qiliMax)}`,
    fali: `${fmt(attrs.fali)} / ${fmt(attrs.faliMax)}`,
    lingshi: fmt(attrs.lingshi),
    tide: tideStatus ? `${tideStatus.label}（${tideStatus.daysToSwitch}日后转潮）` : "无潮汐",
  });
}

function showHeroTooltip(): void {
  window.clearTimeout(heroTooltipHideTimer);
  window.clearTimeout(heroTooltipRemoveTimer);
  if (statsPinned || statsEl.classList.contains("is-open")) return;
  updateHeroTooltip();
  heroTooltipEl.hidden = false;
  void heroTooltipEl.offsetWidth;
  heroTooltipEl.classList.add("is-visible");
  heroTooltipVisible = true;
}

function hideHeroTooltip(delayMs = 100): void {
  window.clearTimeout(heroTooltipHideTimer);
  heroTooltipHideTimer = window.setTimeout(() => {
    heroTooltipVisible = false;
    heroTooltipEl.classList.remove("is-visible");
    window.clearTimeout(heroTooltipRemoveTimer);
    heroTooltipRemoveTimer = window.setTimeout(() => {
      if (!heroTooltipVisible) heroTooltipEl.hidden = true;
    }, 200);
  }, delayMs);
}

function openFullPage(target: HTMLElement): void {
  const prevTimer = pageTransitionTimers.get(target);
  if (prevTimer !== undefined) window.clearTimeout(prevTimer);
  target.hidden = false;
  target.setAttribute("aria-hidden", "false");
  void target.offsetWidth;
  target.classList.add("is-open");
  syncViewportPageMode();
}

function closeFullPage(target: HTMLElement): void {
  if (target.hidden && !target.classList.contains("is-open")) return;
  target.classList.remove("is-open");
  target.setAttribute("aria-hidden", "true");
  syncViewportPageMode();
  const prevTimer = pageTransitionTimers.get(target);
  if (prevTimer !== undefined) window.clearTimeout(prevTimer);
  const timer = window.setTimeout(() => {
    if (!target.classList.contains("is-open")) {
      target.hidden = true;
      syncViewportPageMode();
    }
  }, 300);
  pageTransitionTimers.set(target, timer);
}

function syncViewportPageMode(): void {
  const active =
    (!sideDrawerEl.hidden || sideDrawerEl.classList.contains("is-open")) ||
    (!mainMenuEl.hidden || mainMenuEl.classList.contains("is-open")) ||
    (!statsEl.hidden || statsEl.classList.contains("is-open"));
  document.documentElement.classList.toggle("viewport-page-open", active);
}

function setStatsVisible(visible: boolean): void {
  if (visible) {
    if (drawerOpen) closeDrawer();
    if (menuView !== "closed" && menuView !== "title") closeMenu();
    openFullPage(statsEl);
    // 面板从隐藏转为可见后立刻重算一次，保证滚动指示条尺寸首帧即为有效值
    renderStats();
  } else {
    closeFullPage(statsEl);
  }
  figureButton.setAttribute("aria-expanded", String(visible));
  figureButton.classList.toggle("is-active", visible);
}

function closePinnedStats(): void {
  if (!statsPinned) return;
  statsPinned = false;
  setStatsVisible(false);
}

figureButton.addEventListener("click", () => {
  statsPinned = !statsPinned;
  if (statsPinned) {
    window.clearTimeout(heroTooltipHideTimer);
    heroTooltipVisible = false;
    heroTooltipEl.classList.remove("is-visible");
    heroTooltipEl.hidden = true;
  }
  setStatsVisible(statsPinned);
});
figureButton.addEventListener("pointerenter", (event: PointerEvent) => {
  if (event.pointerType === "touch") return;
  showHeroTooltip();
});
figureButton.addEventListener("pointerleave", () => hideHeroTooltip(90));
figureButton.addEventListener("focus", () => showHeroTooltip());
figureButton.addEventListener("blur", () => hideHeroTooltip(60));
document.addEventListener("pointerdown", (event: PointerEvent) => {
  if (!statsPinned || event.button !== 0) return;
  const target = event.target;
  if (!(target instanceof Node)) return;
  if (statsEl.contains(target) || figureButton.contains(target)) return;
  closePinnedStats();
});
window.addEventListener("keydown", (event: KeyboardEvent) => {
  if (event.key === "Escape" && statsPinned) closePinnedStats();
});
continueButton.addEventListener('click', continueEvent);
drawerCloseButton.addEventListener('click', closeDrawer);
sideDrawerEl.addEventListener('click', (event) => {
  if (event.target === sideDrawerEl) closeDrawer();
});
for (const key of DRAWER_TABS) {
  drawerTabButtons[key].addEventListener('click', () => {
    drawerTab = key;
    syncSidePanels();
    drawerBodyEl?.scrollTo({ top: 0 });
  });
}
questBriefMain.addEventListener('click', () => openDrawer(panelAvailable.quests ? 'quests' : undefined));
questBriefLocateEl.addEventListener('click', () => {
  const nodeId = questBrief?.nodeId;
  if (nodeId) focusNode(nodeId);
});
pathCancelButton.addEventListener('click', () => {
  closePathPicker();
  if (pathPickerReturn) openMenu(pathPickerReturn);
});

const view = new MapView(
  canvas,
  scene(),
  (nodeId) => {
    audio.play('tap');
    selected = nodeId;
    view.setScene(scene());
    renderNodeMenu();
  },
  positionMenu,
);

/** 竖屏 / 窄屏时框选地图要避开顶栏、任务简略视窗与底部留白 */
function mapInsets(): { top: number; bottom: number } {
  if (!mobileLayout.matches) return { top: 0, bottom: 0 };
  const top = hudTopEl.getBoundingClientRect().bottom + 12;
  const bottom = 76;
  return { top: Math.min(top, window.innerHeight * 0.35), bottom };
}

function frameMap(): void {
  const insets = mapInsets();
  view.setInsets(insets.top, insets.bottom);
  view.frame(revealed());
}

let resizeScheduled = false;
window.addEventListener('resize', () => {
  if (resizeScheduled) return;
  resizeScheduled = true;
  requestAnimationFrame(() => {
    resizeScheduled = false;
    const nextPortrait = isPortraitViewport();
    if (nextPortrait !== portraitLayout) {
      /** 横竖屏切换：换用对应方向的世界布局并重新框选 */
      portraitLayout = nextPortrait;
      view.setInsets(0, 0);
      view.setScene(scene());
      frameMap();
    }
    /** 普通窗口变化只重新定位节点面板，不重置相机 */
    positionMenu();
  });
});

/** 首次交互即解锁音频；触屏、键盘一并监听，部分安卓 WebView 只认 touchstart */
for (const eventName of ['pointerdown', 'touchstart', 'keydown'] as const) {
  window.addEventListener(eventName, () => audio.unlock(), { passive: true });
}

/**
 * 昼夜、星辰与季节持续变化，需要定时重绘；标签页隐藏时浏览器会暂停动画帧。
 * 低端机放慢到约 6 帧/秒，且弹窗 / 菜单 / 卷宗打开时暂停背景重绘，把算力留给交互。
 */
const ambientInterval = (): number => (qualityTier().id === 'low' ? 170 : 110);
function ambientPaused(): boolean {
  return (
    document.visibilityState !== 'visible' ||
    menuView !== 'closed' ||
    pathPickerOpen ||
    drawerOpen ||
    Boolean(pending) ||
    Boolean(resultView) ||
    breakthroughDialog
  );
}
let lastAmbientDraw = 0;
function animate(now: number): void {
  if (now - lastAmbientDraw >= ambientInterval() && !ambientPaused()) {
    lastAmbientDraw = now;
    view.setScene(scene());
  }
  requestAnimationFrame(animate);

}
/** 天气系统：按当前地图背景独立调度天气与配套音效，画在轻量覆盖画布上，不拖累地貌底图重绘 */
const weatherLayer = new MapWeatherLayer({
  canvas: weatherCanvas,
  getMapInfo: () => ({ mapId: world.realmId, inSubmap: Boolean(state.submapId) }),
  getCamera: () => view.getCamera(),
  isPaused: () => ambientPaused() || document.documentElement.classList.contains('viewport-page-open'),
  onAudioSync: (mix) => audio.setWeather(mix),
  onThunder: (strength, delay) => audio.playThunder(strength, delay),
  onWeatherNotice: (label) => {
    if (menuView === 'closed' && !state.submapId) pushBubble(`天色 · ${label}`, 'notice');
  },
  initialOverride: parseWeatherOverride(new URLSearchParams(location.search).get('weather')),
});
weatherLayer.start();
view.onRender = () => weatherLayer.renderVisual(performance.now());

requestAnimationFrame(animate);

renderHud();
frameMap();
/**
 * 普通启动先停在标题主菜单；停在标题且没有存档时不能落盘，否则择好道途再跳转会被旧存档覆盖。
 */
if (new URLSearchParams(location.search).has('path')) {
  /** URL 显式指定仙途：直接进入并立刻落盘（便于分享、调试与自动化验证） */
  persist();
} else {
  /** 普通启动先进标题主菜单：有存档可继续，无存档则开始修行；停在标题时不落盘 */
  openMenu('title');
}

let lastTickAt = performance.now();
let hiddenAt: number | null = null;

function applyBackground(days: number, allowEvents: boolean): void {
  const before = state;
  const result = advanceBackground(state, activeWorld(world, state), days, allowEvents);
  state = result.state;
  pending = result.pending;
  if (result.strategyReport) {
    cacheStrategyReport(result.strategyReport);
    if (!statsEl.hidden) refreshStrategyPanel();
  }

  if (result.pending) {
    state = settleAchievements(state);
    persist();
    view.setScene(scene());
    renderHud();
    return;
  }

  if (state.day === before.day) return;

  const synced = syncQuestsNow(state, { kind: 'none' });
  state = settleAchievements(synced.state);
  queueHooks(before, state);
  pushNotices([
    ...synced.completed.map((def) => `任务完成：${def.title}`),
    ...deathNotices(before, state),
  ]);
  persist();

  /** 挂机期间完成的章节要立刻弹钩子，否则会等到下一次操作才出现 */
  if (hookQueue.length > 0 && !pending && !resultView) {
    renderHud();
    notifyLocalChanges(before, state);
    return;
  }

  renderTopBar();
  refreshActionButtons();
  /** 背景时钟里相遇的故人要及时出现在故人录，否则要等下一次事件才刷新 */
  renderPeople();
  renderLocal();
  renderGoals();
  renderTipBanner();
  notifyLocalChanges(before, state);
}

function tick(): void {
  const now = performance.now();
  const elapsed = (now - lastTickAt) / 1000;
  lastTickAt = now;

  if (document.visibilityState !== 'visible') return;
  if (menuView !== 'closed' || pending || resultView || breakthroughDialog || pathPickerOpen) return;

  applyBackground(backgroundDays(elapsed, state.speed), true);
}

window.setInterval(tick, 250);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    /** HF-4：切后台 / 锁屏即暂停音频上下文与配乐计时，避免退出后仍在后台播放 */
    audio.pause();
    const now = performance.now();
    const elapsed = (now - lastTickAt) / 1000;
    lastTickAt = now;
    if (menuView === 'closed' && !pending && !resultView && !breakthroughDialog && !pathPickerOpen) {
      applyBackground(backgroundDays(elapsed, state.speed), true);
    }
    hiddenAt = Date.now();
    /** 选仙途 / 道途与停在标题（含从标题打开的百科）时不要落盘，否则会抢先写死默认选择 */
    if (!pathPickerOpen && menuView !== 'title' && !(menuView === 'help' && helpReturn === 'title')) persist();
    return;
  }

  const since = hiddenAt;
  hiddenAt = null;
  lastTickAt = performance.now();
  /** 回到前台恢复音频；此前未解锁（无音频上下文）时保持安静，等首次交互再解锁 */
  audio.resume();
  if (since === null || menuView !== 'closed' || pending || resultView || breakthroughDialog || pathPickerOpen) return;
  applyBackground(offlineDays((Date.now() - since) / 1000), false);
});

/** 页面被卸载 / 离开时同样立即停掉音频，覆盖安卓 WebView 直接退出不触发 hidden 的情况 */
window.addEventListener('pagehide', () => audio.pause());
window.addEventListener('beforeunload', () => audio.pause());
/** 从往返缓存恢复时若页面可见，重新接上音频 */
window.addEventListener('pageshow', () => {
  if (document.visibilityState === 'visible') audio.resume();
});

if (import.meta.env.DEV) {
  Object.assign(window, {
    __sanqian: {
      view,
      world,
      getState: () => state,
      getPending: () => pending,
      applyBackground,
      scene,
      weather: {
        snapshot: () => weatherLayer.snapshot(),
        renderNow: (nowMs?: number) => weatherLayer.renderNow(nowMs),
        setOverride: (kind: Parameters<typeof weatherLayer.setOverride>[0]) => {
          weatherLayer.setOverride(kind);
          weatherLayer.renderNow();
        },
        canvas: weatherCanvas,
      },
      ambienceAt,
      anim: animator,
      audio,
      quality: () => ({ id: qualityTier().id, maxDpr: qualityTier().maxDpr }),
      sceneBackdrop: () => sceneBackdropDebug(scene().sceneBackdrop),
      tide: () => tideInfo(state, world),
      clues: () =>
        availableClues(state, world).map((item) => ({
          id: item.clue.id,
          canSurvey: item.canSurvey,
          reason: item.reason ?? null,
        })),
      expedition: () =>
        state.expedition
          ? {
              id: state.expedition.id,
              layer: state.expedition.layer,
              maxLayers: state.expedition.maxLayers,
              nodesDone: state.expedition.nodes.filter((node) => node.done).length,
              nodesTotal: state.expedition.nodes.length,
              stashCount: state.expedition.stash.reduce((sum, item) => sum + item.count, 0),
            }
          : null,
      strategy: () => ({
        enabled: state.strategy.enabled,
        ruleCount: state.strategy.rules.length,
        rules: state.strategy.rules.map((rule) => ({ id: rule.id, enabled: rule.enabled })),
      }),
      goals: () => goalStatuses(state, world),
      steps: () => nextSteps(state, world),
      legacyGain: () => legacyGain(state),
      help: () => ({
        categories: world.help.categories.length,
        entries: world.help.entries.length,
        tips: world.help.tips.length,
        activeTip: activeTip(state, world)?.id ?? null,
        seen: state.tipsSeen,
      }),
      openHelp: () => openHelp(menuView === 'closed' ? 'pause' : menuView),
      local: () => ({
        factions: world.loops.factions.map((faction) => {
          const renown = state.localRenown[faction.id] ?? 0;
          return { def: faction, renown, tier: factionTier(faction, renown) };
        }),
        commissions: world.loops.commissions.map((def) => commissionView(state, world, def)),
        incidents: world.loops.incidents.map((def) => incidentView(state, world, def)),
      }),
    },
  });
}
