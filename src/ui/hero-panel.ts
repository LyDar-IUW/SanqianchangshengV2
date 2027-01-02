/**
 * 主角头像二级详情面板与悬浮极简摘要（纯展示组件，不读写 core / localStorage）。
 * 所有节点一次性构建并复用：仅更新 textContent 与进度条宽度，避免每秒重刷导致立绘闪烁或过渡动画重置。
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
  /** 0..1，未传则不显示细进度条 */
  ratio?: number | undefined;
  accent?: 'xiuwei' | 'qili' | 'fali' | 'xianli' | undefined;
}

export interface HeroPanelInput {
  pathName: string;
  daotuName: string;
  life: number;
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
  meter: HTMLElement;
  bar: HTMLElement;
}

function createStatSlot(doc: Document, side: 'left' | 'right'): StatSlot {
  const root = makeEl(doc, 'div', `hero-stat-cell side-${side}`);
  const label = makeEl(doc, 'span', 'hero-stat-label');
  const value = makeEl(doc, 'strong', 'hero-stat-value');
  const meter = makeEl(doc, 'div', 'hero-stat-meter');
  const bar = makeEl(doc, 'i', 'hero-stat-bar');
  meter.append(bar);
  root.append(label, value, meter);
  return { root, label, value, meter, bar };
}

function applySlot(slot: StatSlot, item: HeroStatItem | undefined): void {
  if (!item) {
    slot.root.hidden = true;
    return;
  }
  slot.root.hidden = false;
  slot.label.textContent = item.label;
  slot.value.textContent = item.value;
  slot.root.dataset.accent = item.accent ?? '';
  if (item.ratio !== undefined) {
    slot.meter.hidden = false;
    const pct = Math.max(0, Math.min(100, item.ratio * 100));
    slot.bar.style.width = `${pct.toFixed(1)}%`;
  } else {
    slot.meter.hidden = true;
  }
}

export function createHeroPanelView(doc: Document = document, portraitSrc: string): HeroPanelViewHandle {
  const root = makeEl(doc, 'div', 'hero-detail-top');

  // 顶部：境界与身份核心标识
  const head = makeEl(doc, 'div', 'hero-head');
  const name = makeEl(doc, 'h2', 'hero-name');
  const sub = makeEl(doc, 'div', 'hero-sub');
  const badge = makeEl(doc, 'div', 'hero-realm-badge');
  badge.append(makeEl(doc, 'span', 'hero-realm-label', '境界'), (() => {
    const strong = makeEl(doc, 'strong', 'hero-realm-value');
    return strong;
  })());
  const badgeValue = badge.querySelector<HTMLElement>('.hero-realm-value');
  head.append(name, sub, badge);

  // 中段：左右属性栏 + 居中主角立绘舞台（光环、双环、灵尘微粒）
  const stage = makeEl(doc, 'div', 'hero-stage');
  const leftCol = makeEl(doc, 'div', 'hero-col hero-col-left');
  const rightCol = makeEl(doc, 'div', 'hero-col hero-col-right');
  const stageCenter = makeEl(doc, 'div', 'hero-portrait-stage');
  const halo = makeEl(doc, 'div', 'hero-portrait-halo');
  const ringOuter = makeEl(doc, 'div', 'hero-portrait-ring hero-ring-outer');
  const ringInner = makeEl(doc, 'div', 'hero-portrait-ring hero-ring-inner');
  const portraitWrap = makeEl(doc, 'div', 'hero-detail-portrait-frame');
  const portrait = makeEl(doc, 'img', 'hero-detail-portrait');
  portrait.src = portraitSrc;
  portrait.alt = '主角立绘';
  portrait.decoding = 'async';
  portrait.addEventListener('error', () => {
    portrait.hidden = true;
    portraitWrap.classList.add('is-fallback');
  });
  portraitWrap.append(portrait);
  const motes = [1, 2, 3, 4].map((idx) => makeEl(doc, 'i', `hero-mote hero-mote-${idx}`));
  stageCenter.append(halo, ringOuter, ringInner, portraitWrap, ...motes);
  stage.append(leftCol, stageCenter, rightCol);

  // 底部：潮汐状态 + 属性说明
  const foot = makeEl(doc, 'div', 'hero-foot');
  const tideRow = makeEl(doc, 'div', 'row hero-tide-row');
  const tideValue = makeEl(doc, 'span', 'hero-tide-value');
  tideRow.append(makeEl(doc, 'span', 'hero-tide-label', '潮位'), tideValue);
  const note = makeEl(doc, 'p', 'hero-attr-note');
  foot.append(tideRow, note);

  root.append(head, stage, foot);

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
    update(input: HeroPanelInput): void {
      if (name.textContent !== input.pathName) name.textContent = input.pathName;
      const subText = `${input.daotuName}道途 · 第 ${input.life} 世`;
      if (sub.textContent !== subText) sub.textContent = subText;
      if (badgeValue && badgeValue.textContent !== input.realm) badgeValue.textContent = input.realm;
      for (let i = 0; i < slotsPerSide; i++) {
        applySlot(leftSlots[i]!, input.leftStats[i]);
        applySlot(rightSlots[i]!, input.rightStats[i]);
      }
      if (tideValue.textContent !== input.tide) tideValue.textContent = input.tide;
      if (note.textContent !== input.note) note.textContent = input.note;
    },
  };
}
