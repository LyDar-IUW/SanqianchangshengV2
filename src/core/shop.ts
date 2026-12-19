import { registerItem } from './codex';
import {
  QUALITY_IDS,
  createInstance,
  findItem,
  removeItem,
  type ItemDef,
  type ItemKind,
  type QualityId,
} from './item';
import type { GameState } from './state';
import type { World } from './world';
/** 没有在货架上标价时的回收底价，按品类给 */
const SELL_BASE: Record<ItemKind, number> = {
  material: 4,
  pill: 12,
  weapon: 30,
  tool: 20,
  manual: 60,
  talisman: 10,
  formation: 20,
  puppet: 30,
  artifact: 35,
};

/** 卖出价 = 基准价 × 50% × 品质系数（下品 0.5，仙品 1.5） */
export function sellPrice(
  stockPrice: number | undefined,
  def: ItemDef,
  quality: QualityId,
): number {
  const base = stockPrice ?? SELL_BASE[def.kind];
  const qualityScale = 0.5 + QUALITY_IDS.indexOf(quality) * 0.25;
  return Math.max(1, Math.floor(base * 0.5 * qualityScale));
}

export interface ShopRow {
  index: number;
  itemId: string;
  name: string;
  price: number;
  affordable: boolean;
}

/** 某个地点的货架视图；没有货架时返回空数组 */
export function shopRows(state: GameState, world: World, nodeId: string): ShopRow[] {
  const entries = world.map.nodes[nodeId]?.shop ?? [];

  return entries.map((entry, index) => ({
    index,
    itemId: entry.itemId,
    name: world.items[entry.itemId]?.name ?? entry.itemId,
    price: entry.price,
    affordable: state.attrs.lingshi >= entry.price,
  }));
}

export type ShopFailure = 'no-shop' | 'not-enough-lingshi' | 'not-found' | 'not-accepted';

export type ShopResult =
  | { ok: true; state: GameState; itemName: string; price: number }
  | { ok: false; reason: ShopFailure };

/** 买入：扣灵石、按货架品质生成实例并登记图鉴 */
export function buyItem(state: GameState, world: World, nodeId: string, index: number): ShopResult {
  const entry = world.map.nodes[nodeId]?.shop?.[index];
  if (!entry) return { ok: false, reason: 'no-shop' };

  const def = world.items[entry.itemId];
  if (!def) return { ok: false, reason: 'not-found' };
  if (state.attrs.lingshi < entry.price) return { ok: false, reason: 'not-enough-lingshi' };

  const quality = (entry.quality ?? 'lower') as QualityId;
  const created = createInstance(state, entry.itemId, quality, []);
  const paid = { ...created.state, attrs: { ...created.state.attrs, lingshi: created.state.attrs.lingshi - entry.price } };
  const registered = registerItem(paid, created.item);

  return { ok: true, state: registered, itemName: def.name, price: entry.price };
}

/** 卖出：行囊里的一件物品换灵石；本坊市有同款时按其标价折算，否则按品类底价 */
export function sellItem(state: GameState, world: World, nodeId: string, uid: string): ShopResult {
  const item = findItem(state, uid);
  if (!item) return { ok: false, reason: 'not-found' };

  const def = world.items[item.defId];
  if (!def) return { ok: false, reason: 'not-found' };

  const entries = world.map.nodes[nodeId]?.shop ?? [];
  const entry = entries.find((candidate) => candidate.itemId === item.defId);
  if (entries.length === 0) return { ok: false, reason: 'not-accepted' };
  if (def.kind === 'tool' && !entry) return { ok: false, reason: 'not-accepted' };

  const price = sellPrice(entry?.price, def, item.quality);
  const sold = removeItem(state, uid);
  const paid = { ...sold, attrs: { ...sold.attrs, lingshi: sold.attrs.lingshi + price } };

  return { ok: true, state: paid, itemName: def.name, price };
}
