/**
 * 主角头像悬浮极简摘要与全屏玩家面板（纯展示组件，不读写 core / localStorage）。
 * 全屏页采用持久节点 + textContent 局部更新：立绘不套边框/卡片/裁剪框，不含发光条或高亮光效。
 */

export interface HeroSummaryInput {
  realm: string;
  xiuwei: string;
  qili: string;
  fali: string;
  lingshi: string;
  tide: string;
}

export interface HeroStatItem {
  label: string;
  value: string;
}

export interface HeroPanelInput {
  pathName: string;
  daotuName: string;
  life: number;
  dayText: string;
  realm: string;
  leftStats: readonly HeroStatItem[];
  rightStats: readonly HeroStatItem[];
  tide: string;
  note: string;
}

export interface HeroTooltipHandle {
  readonly root: HTMLElement;
  update(input: HeroSummaryInput): void;
}

export interface HeroPanelViewHandle {
  readonly root: HTMLElement;
  /** 全屏页主滚动区（承载立绘主视觉与下方模块网格） */
  readonly scrollEl: HTMLElement;
  /** 下方模块网格容器（道途/百艺/装备/功法/传承/策略/行囊按模块挂载） */
  readonly modulesEl: HTMLElement;
  update(input: HeroPanelInput): void;
}

function makeEl<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const CORNER_SVG_NS = 'http://www.w3.org/2000/svg';
/** 国风古铜细线云纹角花（纯线稿、无发光滤镜） */
function createCornerOrnament(doc: Document, pos: 'tl' | 'tr' | 'br' | 'bl'): SVGSVGElement {
  const svg = doc.createElementNS(CORNER_SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `hero-corner hero-corner-${pos}`);
  svg.setAttribute('focusable', 'false');
  const paths: ReadonlyArray<readonly [string, string]> = [
    ['M3 61 L3 15 Q3 3 15 3 L61 3', 'hero-corner-line-main'],
    ['M10 52 L10 19 Q10 10 19 10 L52 10', 'hero-corner-line-sub'],
    ['M18 34 L18 24 Q18 18 24 18 L33 18 M24 25 Q24 30 29 30 Q34 30 34 25', 'hero-corner-line-cloud'],
  ];
  for (const [d, cls] of paths) {
    const path = doc.createElementNS(CORNER_SVG_NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('class', cls);
    svg.append(path);
  }
  const dot = doc.createElementNS(CORNER_SVG_NS, 'circle');
  dot.setAttribute('cx', '14');
  dot.setAttribute('cy', '14');
  dot.setAttribute('r', '1.8');
  dot.setAttribute('class', 'hero-corner-dot');
  svg.append(dot);
  return svg;
}

export function createHeroTooltip(doc: Document = document): HeroTooltipHandle {
  const root = makeEl(doc, 'div', 'hero-tooltip-card');
  const list = makeEl(doc, 'dl', 'hero-tip-list');
  const fields: ReadonlyArray<readonly [keyof HeroSummaryInput, string]> = [
    ['realm', '境界'],
    ['xiuwei', '修为'],
    ['qili', '气力'],
    ['fali', '法力'],
    ['lingshi', '灵石'],
    ['tide', '潮位'],
  ];
  const ddMap = new Map<keyof HeroSummaryInput, HTMLElement>();
  for (const [key, label] of fields) {
    const dt = makeEl(doc, 'dt', key === 'realm' || key === 'tide' ? 'hero-tip-dt accent' : 'hero-tip-dt', label);
    const dd = makeEl(doc, 'dd', 'hero-tip-dd', '—');
    ddMap.set(key, dd);
    list.append(dt, dd);
  }
  root.append(list);

  return {
    root,
    update(input: HeroSummaryInput): void {
      for (const [key] of fields) {
        const target = ddMap.get(key);
        if (target && target.textContent !== input[key]) target.textContent = input[key];
      }
    },
  };
}

interface StatSlot {
  root: HTMLElement;
  label: HTMLElement;
  value: HTMLElement;
}

function createStatSlot(doc: Document, side: 'left' | 'right'): StatSlot {
  const root = makeEl(doc, 'div', `hero-stat-cell side-${side}`);
  const label = makeEl(doc, 'span', 'hero-stat-label');
  const value = makeEl(doc, 'strong', 'hero-stat-value');
  root.append(label, value);
  return { root, label, value };
}

function applySlot(slot: StatSlot, item: HeroStatItem | undefined): void {
  if (!item) {
    slot.root.hidden = true;
    return;
  }
  slot.root.hidden = false;
  slot.label.textContent = item.label;
  slot.value.textContent = item.value;
}

export function createHeroPanelView(
  doc: Document = document,
  portraitSrc: string,
  options: { onClose?: (() => void) | undefined } = {},
): HeroPanelViewHandle {
  const root = makeEl(doc, 'div', 'hero-page-root');
  root.append(
    createCornerOrnament(doc, 'tl'),
    createCornerOrnament(doc, 'tr'),
    createCornerOrnament(doc, 'br'),
    createCornerOrnament(doc, 'bl'),
  );

  // 顶部整页工具栏（非悬浮弹窗头部）：返回 + 栏目标题 + 岁月日号
  const bar = makeEl(doc, 'div', 'hero-page-bar');
  const backBtn = makeEl(doc, 'button', 'hero-page-back', '返回');
  backBtn.type = 'button';
  backBtn.setAttribute('aria-label', '返回主界面');
  backBtn.addEventListener('click', () => options.onClose?.());
  const barTitle = makeEl(doc, 'span', 'hero-page-bar-title', '修行详情');
  const dayEl = makeEl(doc, 'span', 'hero-page-day');
  bar.append(backBtn, barTitle, dayEl);

  const scrollEl = makeEl(doc, 'div', 'hero-page-scroll');

  // 顶部核心标识（纯字体层级，无发光徽章底框）
  const head = makeEl(doc, 'div', 'hero-head');
  const name = makeEl(doc, 'h1', 'hero-name');
  const sub = makeEl(doc, 'div', 'hero-sub');
  const realmLine = makeEl(doc, 'div', 'hero-realm-line');
  const realmLabel = makeEl(doc, 'span', 'hero-realm-label', '境界');
  const realmValue = makeEl(doc, 'strong', 'hero-realm-value');
  realmLine.append(realmLabel, realmValue);
  head.append(name, sub, realmLine);

  // 中段：左右纯文字属性栏 + 居中裸立绘（无框、无卡片、无固定裁剪框）
  const stage = makeEl(doc, 'div', 'hero-stage');
  const leftCol = makeEl(doc, 'div', 'hero-col hero-col-left');
  const stageCenter = makeEl(doc, 'div', 'hero-portrait-stage');
  const portrait = makeEl(doc, 'img', 'hero-detail-portrait');
  portrait.src = portraitSrc;
  portrait.alt = '主角立绘';
  portrait.decoding = 'async';
  portrait.addEventListener('error', () => {
    portrait.hidden = true;
  });
  portrait.addEventListener('load', () => {
    portrait.hidden = false;
  });
  stageCenter.append(portrait);
  const rightCol = makeEl(doc, 'div', 'hero-col hero-col-right');
  stage.append(leftCol, stageCenter, rightCol);

  // 底部：潮位与属性说明（保留 .row 兼容类名）
  const foot = makeEl(doc, 'div', 'hero-foot');
  const tideRow = makeEl(doc, 'div', 'row hero-tide-row');
  const tideValue = makeEl(doc, 'span', 'hero-tide-value');
  tideRow.append(makeEl(doc, 'span', 'hero-tide-label', '潮位'), tideValue);
  const note = makeEl(doc, 'p', 'hero-attr-note');
  foot.append(tideRow, note);

  const modulesEl = makeEl(doc, 'div', 'hero-modules');

  scrollEl.append(head, stage, foot, modulesEl);
  root.append(bar, scrollEl);

  const slotsPerSide = 3;
  const leftSlots = Array.from({ length: slotsPerSide }, () => {
    const s = createStatSlot(doc, 'left');
    leftCol.append(s.root);
    return s;
  });
  const rightSlots = Array.from({ length: slotsPerSide }, () => {
    const s = createStatSlot(doc, 'right');
    rightCol.append(s.root);
    return s;
  });

  return {
    root,
    scrollEl,
    modulesEl,
    update(input: HeroPanelInput): void {
      if (name.textContent !== input.pathName) name.textContent = input.pathName;
      const subText = `${input.daotuName}道途 · 第 ${input.life} 世`;
      if (sub.textContent !== subText) sub.textContent = subText;
      const dayText = `岁月 · ${input.dayText}`;
      if (dayEl.textContent !== dayText) dayEl.textContent = dayText;
      if (realmValue.textContent !== input.realm) realmValue.textContent = input.realm;
      for (let i = 0; i < slotsPerSide; i++) {
        applySlot(leftSlots[i]!, input.leftStats[i]);
        applySlot(rightSlots[i]!, input.rightStats[i]);
      }
      if (tideValue.textContent !== input.tide) tideValue.textContent = input.tide;
      if (note.textContent !== input.note) note.textContent = input.note;
    },
  };
}
