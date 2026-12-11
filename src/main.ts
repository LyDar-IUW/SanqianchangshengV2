import './styles.css';
import { loadWorld } from './content';
import { neighbors, type ExploreState } from './core/map';
import { createInitialState, type GameState } from './core/state';
import { isRevealed, travel, type TravelFailure } from './core/travel';
import { MapView } from './ui/map-view';
import { layoutMap } from './ui/map-render/layout';
import type { MapScene } from './ui/map-render/render';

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

const world = loadWorld();
const layout = layoutMap(world.map, 1600, 1000);

let state: GameState = createInitialState({
  seed: TERRAIN_SEED,
  pathId: 'sect',
  daotuId: 'lianqi',
  startNode: world.startNode,
  knownNodes: neighbors(world.map, world.startNode),
  now: Date.now(),
});

let selected: string | null = state.location;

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
  <svg width="0" height="0" style="position:absolute" aria-hidden="true">
    <filter id="burnt-edge" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="3" seed="7" result="noise" />
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="8" xChannelSelector="R" yChannelSelector="G" />
    </filter>
  </svg>
`;

const seal = document.querySelector<HTMLElement>('#realm');
if (seal) seal.textContent = world.realmName;

const mapCanvas = document.querySelector<HTMLCanvasElement>('#map');
const panel = document.querySelector<HTMLElement>('#panel');
if (!mapCanvas || !panel) throw new Error('缺少地图或面板容器');
const canvas: HTMLCanvasElement = mapCanvas;
const panelEl: HTMLElement = panel;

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

function row(label: string, value: string): HTMLElement {
  const line = document.createElement('div');
  line.className = 'row';
  const key = document.createElement('span');
  key.className = 'label';
  key.textContent = label;
  const text = document.createElement('span');
  text.textContent = value;
  line.append(key, text);
  return line;
}

function renderPanel(): void {
  panelEl.replaceChildren();

  const here = world.map.nodes[state.location];
  panelEl.append(row('当前所在', here?.name ?? '—'));

  const node = selected ? world.map.nodes[selected] : undefined;
  if (!node) {
    const hint = document.createElement('p');
    hint.className = 'hint';
    hint.textContent = '点选地图上的地点查看详情。';
    panelEl.append(hint);
    return;
  }

  const progress = state.nodes[node.id];
  panelEl.append(row('选中', node.name));
  panelEl.append(row('状态', EXPLORE_LABEL[progress?.explore ?? 'unknown']));
  panelEl.append(row('危险', node.danger > 0 ? '★'.repeat(node.danger) : '无'));
  panelEl.append(row('标签', node.tags.length > 0 ? node.tags.join(' · ') : '—'));
  panelEl.append(row('行动', node.actions.length > 0 ? node.actions.join(' · ') : '—'));

  const hint = document.createElement('p');
  hint.className = 'hint';

  const button = document.createElement('button');
  button.className = 'go';
  button.textContent = '前往';
  button.disabled = node.id === state.location || !isRevealed(progress);
  button.addEventListener('click', () => {
    const result = travel(state, world.map, node.id);
    if (!result.ok) {
      hint.textContent = TRAVEL_REASON[result.reason];
      return;
    }
    state = result.state;
    selected = state.location;
    view.setScene(scene());
    view.frame(revealed());
    renderPanel();
  });

  panelEl.append(button, hint);
}

function revealed(): string[] {
  return Object.keys(state.nodes).filter((nodeId) => state.nodes[nodeId]?.explore !== 'unknown');
}

const view = new MapView(canvas, scene(), (nodeId) => {
  selected = nodeId;
  view.setScene(scene());
  renderPanel();
});

view.frame(revealed());
renderPanel();

if (import.meta.env.DEV) {
  Object.assign(window, { __sanqian: { view, world, getState: () => state } });
}
