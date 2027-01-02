/**
 * 建筑名称牌：挂在建筑与岛台正下方的独立小牌匾（非屏幕裸文字描边）。
 * - 字体统一楷体栈、统一字号字重与字距（逐字排版保证各浏览器间距一致）；
 * - 深墨青漆面衬底 + 古铜细边 + 内衬细金线 + 左右铜铆钉 + 顶部细挂杆；
 * - 用中心水平坐标与台地前唇投影定位，不遮挡屋顶与立面主体；无 shadowBlur 模糊开销；
 * - 绘制与点击命中共用同一锚点/尺寸公式，保证点牌匾即选中对应地点且随拖动同步移动。
 */

const KAI_STACK = '"KaiTi", "楷体", "STKaiti", "Kaiti SC", serif';

export const NAMEPLATE_FONT_SIZE = 13;
export const NAMEPLATE_TRACKING = 1.5;
export const NAMEPLATE_HEIGHT = 23;
/** 台地草皮前唇相对地点锚点 at.y 的世界坐标偏移：baseY(at.y+6) + 前唇厚 16 = +22 */
export const NAMEPLATE_WORLD_LIP_OFFSET = 22;
export const NAMEPLATE_LIP_GAP = 4;
export const NAMEPLATE_STEM_LENGTH = 4;

export interface NameplateStyle {
  isHere: boolean;
  isSelected: boolean;
  explored: boolean;
}

function fontSpec(): string {
  return `600 ${NAMEPLATE_FONT_SIZE}px ${KAI_STACK}`;
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/** 纯函数尺寸预算：输入总字宽，输出牌匾外框宽度与高度（便于测试） */
export function nameplateBoxMetrics(totalCharWidth: number, charCount: number, tracking = NAMEPLATE_TRACKING): { width: number; height: number; textWidth: number } {
  const textWidth = totalCharWidth + Math.max(0, charCount - 1) * tracking;
  const width = Math.ceil(textWidth + 26);
  return { width, height: NAMEPLATE_HEIGHT, textWidth };
}

/**
 * 名称牌统一锚点（纯函数，与 project 同公式）：
 * render.ts 绘制与 hit.ts 点选命中共同调用，拖动/缩放时牌匾与命中框绝不脱节。
 */
export function nameplateAnchor(
  world: { x: number; y: number },
  camera: { x: number; y: number; zoom: number },
  viewWidth: number,
  viewHeight: number,
): { centerX: number; topY: number } {
  return {
    centerX: (world.x - camera.x) * camera.zoom + viewWidth / 2,
    topY: (world.y + NAMEPLATE_WORLD_LIP_OFFSET - camera.y) * camera.zoom + viewHeight / 2 + NAMEPLATE_LIP_GAP,
  };
}

/** 无 canvas 环境下的字宽估算（楷体汉字全角约等于字号，ASCII 约 0.56 倍），供纯逻辑命中测试使用 */
export function estimateNameWidth(name: string): number {
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i) < 128 ? NAMEPLATE_FONT_SIZE * 0.56 : NAMEPLATE_FONT_SIZE;
  return sum;
}

export function nameplateHitBox(centerX: number, topY: number, name: string): { left: number; right: number; top: number; bottom: number } {
  const { width } = nameplateBoxMetrics(estimateNameWidth(name), name.length);
  const left = Math.round(centerX - width / 2);
  const top = Math.round(topY);
  return { left: left - 4, right: left + width + 4, top: top - 2, bottom: top + NAMEPLATE_HEIGHT + 3 };
}

function measureTracked(ctx: CanvasRenderingContext2D, name: string): number {
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum += ctx.measureText(name[i]!).width;
  return sum;
}

/**
 * 绘制挂在建筑正下方的名称牌。
 * @param centerX 牌匾水平中心（屏幕坐标）
 * @param topY 牌匾顶边（屏幕坐标，应位于建筑台地前唇之下）
 * @param stemLength 从地面到牌匾顶边的细挂杆长度（>=0）
 */
export function drawNameplate(
  ctx: CanvasRenderingContext2D,
  name: string,
  centerX: number,
  topY: number,
  style: NameplateStyle,
  stemLength = 5,
): void {
  const prevFont = ctx.font;
  const prevAlign = ctx.textAlign;
  const prevBaseline = ctx.textBaseline;
  ctx.font = fontSpec();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  const sumW = measureTracked(ctx, name);
  const { width, height, textWidth } = nameplateBoxMetrics(sumW, name.length);
  const left = Math.round(centerX - width / 2);
  const top = Math.round(topY);
  const midY = top + height / 2;

  // 顶部细挂杆与小铜箍（连接台地前唇与牌匾，形成独立挂牌感）
  if (stemLength > 0.5) {
    ctx.strokeStyle = 'rgba(176, 138, 79, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(centerX, topY - stemLength);
    ctx.lineTo(centerX, top);
    ctx.stroke();
    ctx.fillStyle = 'rgba(196, 160, 96, 0.85)';
    ctx.beginPath();
    ctx.moveTo(centerX, topY - stemLength - 2);
    ctx.lineTo(centerX + 2, topY - stemLength);
    ctx.lineTo(centerX, topY - stemLength + 2);
    ctx.lineTo(centerX - 2, topY - stemLength);
    ctx.closePath();
    ctx.fill();
  }

  // 轻薄落影（纯偏移色块，不用 blur）
  ctx.fillStyle = 'rgba(4, 10, 10, 0.34)';
  rr(ctx, left, top + 1.6, width, height, 5);
  ctx.fill();

  // 漆面衬底
  ctx.fillStyle = style.isHere
    ? 'rgba(28, 50, 43, 0.95)'
    : style.explored
      ? 'rgba(15, 30, 29, 0.9)'
      : 'rgba(22, 36, 38, 0.8)';
  rr(ctx, left, top, width, height, 5);
  ctx.fill();

  // 外铜框与内金细线
  ctx.strokeStyle = style.isSelected
    ? 'rgba(239, 223, 186, 0.95)'
    : style.isHere
      ? 'rgba(212, 184, 120, 0.85)'
      : style.explored
        ? 'rgba(176, 138, 79, 0.52)'
        : 'rgba(150, 175, 168, 0.34)';
  ctx.lineWidth = style.isHere || style.isSelected ? 1.25 : 1;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(212, 184, 120, 0.14)';
  ctx.lineWidth = 0.6;
  rr(ctx, left + 2, top + 2, width - 4, height - 4, 3.5);
  ctx.stroke();

  // 左右古铜菱形铆钉
  ctx.fillStyle = style.isHere ? 'rgba(232, 198, 116, 0.92)' : 'rgba(184, 146, 82, 0.78)';
  for (const sx of [left + 5.5, left + width - 5.5]) {
    ctx.beginPath();
    ctx.moveTo(sx, midY - 1.8);
    ctx.lineTo(sx + 1.5, midY);
    ctx.lineTo(sx, midY + 1.8);
    ctx.lineTo(sx - 1.5, midY);
    ctx.closePath();
    ctx.fill();
  }

  // 逐字居中排版：严格统一字距与字色
  ctx.fillStyle = style.isHere ? '#f5dfa6' : style.explored ? '#efe7d2' : '#b4c6bf';
  let cursor = centerX - textWidth / 2;
  for (let i = 0; i < name.length; i++) {
    const ch = name[i]!;
    ctx.fillText(ch, cursor, midY + 0.5);
    cursor += ctx.measureText(ch).width + NAMEPLATE_TRACKING;
  }

  ctx.font = prevFont;
  ctx.textAlign = prevAlign;
  ctx.textBaseline = prevBaseline;
}
