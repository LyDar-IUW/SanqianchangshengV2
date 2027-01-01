/**
 * 展示层美术映射（Task 6）：只负责把首批静态素材挂到界面，缺图/坏图静默回退。
 * 不进入核心逻辑、不读写存档；路径相对页面 `./art/...`（与节点图 `./art/nodes/<id>.webp` 一致）。
 * CSS 变量里的 url() 在构建后会按样式表目录解析，因此写入样式前需先按 document.baseURI 转成绝对地址。
 */

/** 把 `./art/...` 解析为相对页面 base 的绝对 URL；无 document 环境（测试）时原样返回 */
export function artUrl(path: string): string {
  if (typeof document === 'undefined' || !document.baseURI) return path;
  try {
    return new URL(path, document.baseURI).href;
  } catch {
    return path;
  }
}

/** 首批入库、带独立图标的物品 defId 白名单（与 public/art/items/<defId>.png 一一对应） */
export const ITEM_ICON_IDS = [
  'item_qi_pill',
  'item_heal_pill',
  'item_calm_pill',
  'item_qi_grass',
  'item_iron_ore',
  'item_qingfeng_sword',
  'item_lingxi_pearl',
  'item_clearmind_talisman',
  'item_calm_talisman',
  'item_gather_array',
  'item_field_puppet',
  'item_herb_puppet',
  'item_manual_qi_flow',
  'item_manual_sword_heart',
  'item_alchemy_furnace',
  'item_forging_hammer',
] as const;

const ITEM_ICON_SET: ReadonlySet<string> = new Set(ITEM_ICON_IDS);

export function itemIconSrc(defId: string | null | undefined): string | null {
  return defId && ITEM_ICON_SET.has(defId) ? `./art/items/${defId}.png` : null;
}

/** 主角炼气立绘（状态区头像）；后续按道途扩展 */
export const PROTAGONIST_PORTRAIT = './art/portraits/protagonist-lianqi.png';

/** NPC 立绘映射：未列入的 NPC 保持纯文字/剪影回退 */
export const NPC_PORTRAITS: Readonly<Record<string, string>> = {
  npc_chen: './art/portraits/npc_lingshan_chen.png',
  npc_rj_apothecary: './art/portraits/npc_yinshi_apothecary.png',
  npc_cm_keeper: './art/portraits/npc_cangming_keeper.png',
  npc_cm_harbormaster: './art/portraits/npc_cangming_harbormaster.png',
  npc_cm_elder: './art/portraits/npc_cangming_elder.png',
  npc_cm_diver: './art/portraits/npc_cangming_diver.png',
  npc_cm_merchant: './art/portraits/npc_cangming_merchant.png',
  npc_cm_fisher: './art/portraits/npc_cangming_fisher.png',
};

export function portraitSrcForNpc(npcId: string | null | undefined): string | null {
  return npcId ? (NPC_PORTRAITS[npcId] ?? null) : null;
}

/** 主场景：首批仅灵山宗门（sect）；其余仙途回退现有墨色底 */
export const SCENE_PATHS: Readonly<Record<string, string>> = {
  sect: './art/scenes/home-lingshan.webp',
};

export function sceneSrcFor(pathId: string | null | undefined): string | null {
  return pathId ? (SCENE_PATHS[pathId] ?? null) : null;
}

export const EVENT_ART = {
  gate: './art/events/ch1-gate.webp',
  conflictBeast: './art/events/conflict-beast.webp',
} as const;

/** 开局/早期灵山剧情事件：山门晨雾插画 */
const GATE_EVENT_IDS: ReadonlySet<string> = new Set(['ev_sect_errand', 'hk_ls_ch1']);

export interface EventArtQuery {
  kind: 'event' | 'conflict';
  id: string;
  hasEnemy?: boolean;
}

/** 事件卡插画：多回合冲突（带敌方）用妖兽拦路；指定灵山开局事件用山门晨雾；其余纯文字卡 */
export function eventArtFor(query: EventArtQuery): string | null {
  if (query.kind === 'conflict' && query.hasEnemy) return EVENT_ART.conflictBeast;
  if (query.kind === 'event' && GATE_EVENT_IDS.has(query.id)) return EVENT_ART.gate;
  return null;
}

/** 首批 UI 装饰（手写矢量，透明叠加；加载失败保留 Task 3 的 CSS 渐变与角花） */
export const UI_ART = {
  scroll: './art/ui/carrier-scroll.svg',
  bamboo: './art/ui/carrier-bamboo.svg',
  note: './art/ui/carrier-note.svg',
  cloud: './art/ui/frame-cloud.svg',
} as const;

const UI_ART_VARS: ReadonlyArray<readonly [string, string]> = [
  ['--ui-scroll', UI_ART.scroll],
  ['--ui-bamboo', UI_ART.bamboo],
  ['--ui-note', UI_ART.note],
  ['--ui-cloud', UI_ART.cloud],
];

/**
 * 装饰图预检：只有真正加载成功才写入 CSS 变量；缺图时变量留空，样式回退到原渐变/角花。
 * 仅触发浏览器静默图片请求，不抛错、不写控制台。
 */
export function installArtDecor(doc: Document = document): void {
  for (const [name, src] of UI_ART_VARS) {
    const url = artUrl(src);
    const probe = new Image();
    probe.addEventListener('load', () => doc.documentElement.style.setProperty(name, `url("${url}")`));
    probe.src = url;
  }
}

/** 场景背景层：给标题/择仙途/结局遮罩挂上场景图与墨色蒙版；无图或加载失败时只是透明层，回退原墨色底 */
export function applySceneBackdrop(element: HTMLElement, pathId: string | null | undefined): void {
  const src = sceneSrcFor(pathId);
  if (!src) {
    element.classList.remove('has-scene');
    element.style.removeProperty('--scene-art');
    return;
  }
  element.classList.add('has-scene');
  element.style.setProperty('--scene-art', `url("${artUrl(src)}")`);
}

/** 生成缺图自动移除的装饰图片；未命中映射时返回 null，调用方保持原布局 */
export function decorativeImage(
  src: string | null | undefined,
  className: string,
  options: { lazy?: boolean } = {},
): HTMLImageElement | null {
  if (!src) return null;
  const img = document.createElement('img');
  img.className = className;
  img.src = artUrl(src);
  img.alt = '';
  img.setAttribute('aria-hidden', 'true');
  if (options.lazy !== false) img.loading = 'lazy';
  img.decoding = 'async';
  img.addEventListener('error', () => img.remove());
  return img;
}
