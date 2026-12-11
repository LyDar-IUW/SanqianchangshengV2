import './styles.css';
import { loadWorld, realmName } from './content';
import { xiuweiNeed } from './core/balance';
import { DAYS_PER_YEAR, offlineDays } from './core/clock';
import type { EffectDelta } from './core/effects';
import { presentEvent } from './core/event';
import { neighbors, type ExploreState } from './core/map';
import { Rng } from './core/rng';
import { readSave, writeSave } from './core/save';
import {
  advance,
  performAction,
  resolvePending,
  travelTo,
  type ActionFailure,
  type PendingEvent,
} from './core/sim';
import { createInitialState, type GameState } from './core/state';
import { isRevealed, type TravelFailure } from './core/travel';
import { MapView } from './ui/map-view';
import { layoutMap } from './ui/map-render/layout';
import type { MapScene } from './ui/map-render/render';
import { browserStore } from './ui/storage';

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

const TARGET_LABEL: Record<string, string> = {
  'g.attrs.xianli': '仙力',
  'g.attrs.fali': '法力',
  'g.attrs.qili': '气力',
  'g.attrs.lingshi': '灵石',
  'g.attrs.xinjing': '心境',
  'g.attrs.xinmo': '心魔',
  'g.xiuwei': '修为',
  'g.day': '岁月',
};

const world = loadWorld();
const layout = layoutMap(world.map, 1600, 1000);
const store = browserStore();

function newGame(): GameState {
  return createInitialState({
    seed: TERRAIN_SEED,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: world.startNode,
    knownNodes: neighbors(world.map, world.startNode),
    now: Date.now(),
  });
}

function loadGame(): GameState {
  const loaded = readSave(store);
  if (!loaded.ok || !world.map.nodes[loaded.state.location]) return newGame();
  if (loaded.state.pendingEvent) return loaded.state;

  const days = Math.floor(offlineDays((Date.now() - loaded.state.savedAt) / 1000));
  if (days < 1) return loaded.state;

  const rng = new Rng(loaded.state.rng);
  const settled = advance(loaded.state, world, days, [], 0, rng);
  return { ...settled.state, rng: rng.snapshot() };
}

function restorePending(current: GameState): PendingEvent | null {
  const record = current.pendingEvent;
  if (!record) return null;

  const def = world.events.find((event) => event.id === record.eventId);
  if (!def) return null;

  const placeName = world.map.nodes[current.location]?.name ?? current.location;
  return {
    def,
    view: presentEvent(current, def, placeName),
    remainingDays: record.remainingDays,
    pools: record.pools,
    cultivation: record.cultivation,
  };
}

let state = loadGame();
let selected: string | null = state.location;
let pending: PendingEvent | null = restorePending(state);
let outcome = '';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('找不到 #app 容器');

const CORNER_PATH = 'M4 36 V4 H36 V28 H12 V12 H28 V20 H20';

function cornerSvg(position: string): string {
  return `<svg class="corner ${position}" viewBox="0 0 40 40" aria-hidden="true"><path d="${CORNER_PATH}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" /></svg>`;
}

app.innerHTML = `
  <main class="stage">
    <header class="title-bar">
      <span class="rule"></span>
      <h1 class="title">三千长生</h1>
      <span class="rule"></span>
    </header>
    <div class="seal-bar"><span class="seal" id="realm"></span></div>
    <section class="map-frame">
      ${cornerSvg('tl')}${cornerSvg('tr')}${cornerSvg('bl')}${cornerSvg('br')}
      <canvas class="map" id="map"></canvas>
    </section>
    <section class="talisman" id="panel"></section>
  </main>
  <div class="event" id="event" hidden>
    <div class="event-card" role="dialog" aria-modal="true">
      <h2 class="event-title" id="event-title"></h2>
      <p class="event-text" id="event-text"></p>
      <div class="event-choices" id="event-choices"></div>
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

const seal = requireElement<HTMLElement>('#realm');
const canvas = requireElement<HTMLCanvasElement>('#map');
const panelEl = requireElement<HTMLElement>('#panel');
const eventEl = requireElement<HTMLElement>('#event');
const eventTitleEl = requireElement<HTMLElement>('#event-title');
const eventTextEl = requireElement<HTMLElement>('#event-text');
const eventChoicesEl = requireElement<HTMLElement>('#event-choices');

seal.textContent = world.realmName;

function scene(): MapScene {
  return {
    map: world.map,
    layout,
    progress: state.nodes,
    location: state.location,
    selected,
    terrainSeed: TERRAIN_SEED,
  };
}

function revealed(): string[] {
  return Object.keys(state.nodes).filter((nodeId) => state.nodes[nodeId]?.explore !== 'unknown');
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

function fmt(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function describeDeltas(deltas: readonly EffectDelta[]): string {
  const parts = deltas
    .map((delta) => {
      const label = TARGET_LABEL[delta.target];
      if (!label) return '';
      const diff = delta.after - delta.before;
      if (diff === 0) return '';
      return `${label} ${diff > 0 ? '+' : ''}${fmt(diff)}`;
    })
    .filter((part) => part !== '');

  return parts.join('，');
}

function renderPanel(): void {
  panelEl.replaceChildren();

  const attrs = state.attrs;
  panelEl.append(sectionTitle('道基'));
  panelEl.append(
    row('境界', `${realmName(state.realm)} · 修为 ${fmt(state.xiuwei)} / ${fmt(xiuweiNeed(state.realm))}`),
  );
  panelEl.append(row('仙力', `${fmt(attrs.xianli)} / ${fmt(attrs.xianliMax)}`));
  panelEl.append(row('法力', `${fmt(attrs.fali)} / ${fmt(attrs.faliMax)}`));
  panelEl.append(row('气力', `${fmt(attrs.qili)} / ${fmt(attrs.qiliMax)}`));
  panelEl.append(row('灵石', fmt(attrs.lingshi)));
  panelEl.append(row('心境', `${fmt(attrs.xinjing)} · 心魔 ${fmt(attrs.xinmo)}`));
  panelEl.append(
    row('岁月', `第 ${state.day} 日 · 第 ${Math.floor(state.day / DAYS_PER_YEAR) + 1} 年`),
  );

  const here = world.map.nodes[state.location];
  panelEl.append(sectionTitle(`此地 · ${here?.name ?? '—'}`));

  const actions = el('div', 'actions');
  for (const actionId of here?.actions ?? []) {
    const action = world.actions[actionId];
    if (!action) continue;

    const button = el('button', 'action');
    button.disabled = state.attrs.qili < action.qili;
    button.append(
      el('span', 'action-name', action.name),
      el('small', 'action-meta', `${action.days} 日 · 气力 ${action.qili}`),
    );
    button.addEventListener('click', () => runAction(actionId));
    actions.append(button);
  }
  panelEl.append(actions);

  const node = selected ? world.map.nodes[selected] : undefined;
  if (node && node.id !== state.location) {
    const progress = state.nodes[node.id];
    panelEl.append(sectionTitle('选中地点'));
    panelEl.append(row('名称', node.name));
    panelEl.append(row('状态', EXPLORE_LABEL[progress?.explore ?? 'unknown']));
    panelEl.append(row('危险', node.danger > 0 ? '★'.repeat(node.danger) : '无'));
    panelEl.append(row('标签', node.tags.length > 0 ? node.tags.join(' · ') : '—'));

    const go = el('button', 'go', '前往');
    go.disabled = !isRevealed(progress);
    go.addEventListener('click', goToSelected);
    panelEl.append(go);
  }

  panelEl.append(el('p', 'hint', outcome));
}

function renderEvent(): void {
  if (!pending) {
    eventEl.hidden = true;
    return;
  }

  eventEl.hidden = false;
  eventTitleEl.textContent = pending.view.title;
  eventTextEl.textContent = pending.view.text;
  eventChoicesEl.replaceChildren();

  for (const choice of pending.view.choices) {
    const button = el('button', 'choice', choice.label);
    button.addEventListener('click', () => choose(choice.index));
    eventChoicesEl.append(button);
  }
}

function commit(next: GameState, nextPending: PendingEvent | null, message: string): void {
  state = {
    ...next,
    pendingEvent: nextPending
      ? {
          eventId: nextPending.def.id,
          remainingDays: nextPending.remainingDays,
          pools: nextPending.pools,
          cultivation: nextPending.cultivation,
        }
      : null,
  };
  pending = nextPending;
  outcome = message;
  persist();
  view.setScene(scene());
  renderPanel();
  renderEvent();
}

function runAction(actionId: string): void {
  const result = performAction(state, world, actionId);
  if (!result.ok) {
    commit(state, pending, ACTION_REASON[result.reason]);
    return;
  }
  commit(result.state, result.pending, '');
}

function choose(choiceIndex: number): void {
  if (!pending) return;
  const result = resolvePending(state, world, pending, choiceIndex);
  commit(result.state, result.pending, describeDeltas(result.deltas));
}

function goToSelected(): void {
  if (!selected) return;
  const result = travelTo(state, world, selected);
  if (!result.ok) {
    commit(state, pending, TRAVEL_REASON[result.reason]);
    return;
  }

  selected = state.location;
  commit(result.state, result.pending, '');
  view.frame(revealed());
}

function persist(): void {
  writeSave(store, state, Date.now());
}

const view = new MapView(canvas, scene(), (nodeId) => {
  selected = nodeId;
  view.setScene(scene());
  renderPanel();
});

view.frame(revealed());
renderPanel();
renderEvent();

if (import.meta.env.DEV) {
  Object.assign(window, {
    __sanqian: { view, world, getState: () => state, getPending: () => pending },
  });
}
