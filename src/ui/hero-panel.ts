/**
 * 主角头像悬浮极简摘要与全屏玩家面板（纯展示组件，不读写 core / localStorage）。
 * 节点持久化复用：立绘裸图居中放大、改修紧邻立绘、下方横向滑动模块分区 + 细短低对比指示条、潮位置于底部低优先级区。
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
  readonly scrollEl: HTMLElement;
  /** 横向滑动模块轨道 */
  readonly modulesEl: HTMLElement;
  /** 顶部栏的改修道途挂载容器（与下方快捷行上下对调后的位置） */
  readonly daotuBarEl: HTMLElement;
  syncRailIndicator(): void;
  update(input: HeroPanelInput): void;
}

/** 为分区内部纵向滚动区挂载「短、细、低对比」的纯视觉小指示条（原生滚动不受影响、不挡点击） */
export function createModuleScrollWrap(doc: Document): {
  wrap: HTMLElement;
  body: HTMLElement;
  sync(): void;
} {
  const wrap = makeEl(doc, 'div', 'hero-module-body-wrap');
  const body = makeEl(doc, 'div', 'hero-module-body');
  const rail = makeEl(doc, 'div', 'hero-mod-vind');
  const thumb = makeEl(doc, 'i', 'hero-mod-vind-thumb');
  rail.append(thumb);
  wrap.append(body, rail);

  const sync = (): void => {
    const maxTop = Math.max(0, body.scrollHeight - body.clientHeight);
    if (maxTop <= 2 || body.clientHeight <= 0) {
      rail.hidden = true;
      return;
    }
    rail.hidden = false;
    // 视觉滑块固定为轨道的 38% 高（短而小），仅位置随真实滚动比例移动
    const thumbPct = 38;
    const posPct = (body.scrollTop / maxTop) * (100 - thumbPct);
    thumb.style.height = `${thumbPct}%`;
    thumb.style.top = `${posPct.toFixed(2)}%`;
  };

  body.addEventListener('scroll', sync, { passive: true });
  return { wrap, body, sync };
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

function prefersReducedMotion(doc: Document): boolean {
  try {
    return doc.documentElement.classList.contains('fx-calm') || Boolean(doc.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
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

  const scrollEl = makeEl(doc, 'div', 'hero-page-scroll');

  // 顶部集中排列：返回 + 快捷定位按钮组 + 岁月日号
  const bar = makeEl(doc, 'div', 'hero-page-bar');
  const backBtn = makeEl(doc, 'button', 'hero-page-back', '返回');
  backBtn.type = 'button';
  backBtn.setAttribute('aria-label', '返回主界面');
  backBtn.addEventListener('click', () => options.onClose?.());

  const quickGroup = makeEl(doc, 'div', 'hero-quick-actions');
  quickGroup.setAttribute('role', 'group');
  quickGroup.setAttribute('aria-label', '面板快捷定位');
  const quickButtons: ReadonlyArray<readonly [string, string]> = [
    ['bag', '行囊'],
    ['strategy', '策略'],
    ['tech', '功法'],
    ['legacy', '传承'],
  ];
  const daotuBarEl = makeEl(doc, 'div', 'hero-daotu-bar');
  const dayEl = makeEl(doc, 'span', 'hero-page-day');
  bar.append(backBtn, daotuBarEl, dayEl);

  // 顶部核心标识（紧凑纯排版）
  const head = makeEl(doc, 'div', 'hero-head');
  const name = makeEl(doc, 'h1', 'hero-name');
  const sub = makeEl(doc, 'div', 'hero-sub');
  const realmLine = makeEl(doc, 'div', 'hero-realm-line');
  const realmLabel = makeEl(doc, 'span', 'hero-realm-label', '境界');
  const realmValue = makeEl(doc, 'strong', 'hero-realm-value');
  realmLine.append(realmLabel, realmValue);
  head.append(name, sub, realmLine);

  // 中段：左属性 + 放大居中裸立绘 + 右属性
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

  // 横向滑动模块轨道 + 细短低对比自定义指示条与小箭头
  const modulesEl = makeEl(doc, 'div', 'hero-modules hero-rail');
  const railControls = makeEl(doc, 'div', 'hero-rail-controls');
  const prevBtn = makeEl(doc, 'button', 'hero-rail-arrow', '‹');
  prevBtn.type = 'button';
  prevBtn.setAttribute('aria-label', '向左滑动分区');
  const track = makeEl(doc, 'button', 'hero-rail-track');
  track.type = 'button';
  track.setAttribute('aria-label', '横向分区滚动位置');
  const thumb = makeEl(doc, 'i', 'hero-rail-thumb');
  track.append(thumb);
  const nextBtn = makeEl(doc, 'button', 'hero-rail-arrow', '›');
  nextBtn.type = 'button';
  nextBtn.setAttribute('aria-label', '向右滑动分区');
  railControls.append(prevBtn, track, nextBtn);

  const railBlock = makeEl(doc, 'div', 'hero-rail-block');
  railBlock.append(modulesEl, railControls);

  // 底部低优先级信息区：潮位 + 丹毒心魔说明（位于属性横滑区之下）
  const foot = makeEl(doc, 'div', 'hero-foot');
  const tideRow = makeEl(doc, 'div', 'row hero-tide-row');
  const tideValue = makeEl(doc, 'span', 'hero-tide-value');
  tideRow.append(makeEl(doc, 'span', 'hero-tide-label', '潮位'), tideValue);
  const note = makeEl(doc, 'p', 'hero-attr-note');
  foot.append(tideRow, note);

  scrollEl.append(head, stage, quickGroup, railBlock, foot);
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

  function smoothScrollLeft(left: number): void {
    const maxLeft = Math.max(0, modulesEl.scrollWidth - modulesEl.clientWidth);
    const clamped = Math.max(0, Math.min(maxLeft, left));
    modulesEl.scrollTo({ left: clamped, behavior: prefersReducedMotion(doc) ? 'auto' : 'smooth' });
    // 立即同步一次（平滑滚动中 scroll 事件会持续驱动）
    syncRailIndicator();
  }

  function syncRailIndicator(): void {
    const maxLeft = Math.max(0, modulesEl.scrollWidth - modulesEl.clientWidth);
    if (maxLeft <= 2 || modulesEl.clientWidth <= 0) {
      railControls.hidden = true;
      return;
    }
    railControls.hidden = false;
    const ratio = Math.max(0.2, Math.min(0.36, modulesEl.clientWidth / modulesEl.scrollWidth));
    const thumbPct = ratio * 100;
    const posPct = (modulesEl.scrollLeft / maxLeft) * (100 - thumbPct);
    thumb.style.width = `${thumbPct.toFixed(1)}%`;
    thumb.style.left = `${posPct.toFixed(2)}%`;
    prevBtn.disabled = modulesEl.scrollLeft <= 2;
    nextBtn.disabled = modulesEl.scrollLeft >= maxLeft - 2;
  }

  prevBtn.addEventListener('click', () => smoothScrollLeft(modulesEl.scrollLeft - modulesEl.clientWidth * 0.62));
  nextBtn.addEventListener('click', () => smoothScrollLeft(modulesEl.scrollLeft + modulesEl.clientWidth * 0.62));
  track.addEventListener('click', (event: MouseEvent) => {
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = (event.clientX - rect.left) / rect.width;
    smoothScrollLeft(ratio * Math.max(0, modulesEl.scrollWidth - modulesEl.clientWidth));
  });
  modulesEl.addEventListener('scroll', () => syncRailIndicator(), { passive: true });
  // 鼠标悬停横滑区时滚轮直接左右滑动，减少纵向大幅拖动
  modulesEl.addEventListener(
    'wheel',
    (event: WheelEvent) => {
      if (modulesEl.scrollWidth <= modulesEl.clientWidth + 2) return;
      const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      if (delta === 0) return;
      modulesEl.scrollLeft += delta;
      event.preventDefault();
      syncRailIndicator();
    },
    { passive: false },
  );

  for (const [key, label] of quickButtons) {
    const btn = makeEl(doc, 'button', 'hero-quick-btn', label);
    btn.type = 'button';
    btn.dataset.quickModule = key;
    btn.addEventListener('click', () => {
      const target = modulesEl.querySelector<HTMLElement>(`[data-module-key="${key}"]`);
      if (!target) return;
      if (key === 'strategy') {
        const details = target.querySelector<HTMLDetailsElement>('#stats-strategy-details');
        if (details) details.open = true;
      }
      const offset = target.offsetLeft - modulesEl.offsetLeft - 2;
      const run = () => smoothScrollLeft(offset);
      if (key === 'strategy') doc.defaultView?.requestAnimationFrame(run);
      else run();
    });
    quickGroup.append(btn);
  }

  return {
    root,
    scrollEl,
    modulesEl,
    daotuBarEl,
    syncRailIndicator,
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
