/**
 * 远航秘境（秘境 2.0）纯展示面板草稿（WorkBuddy 独占；C-022 过渡期草稿，尚未接入 main.ts）。
 * 纯 props + 回调：进入/岔路探索/撤离/深入均只回调；风险确认由 main.ts 统一调 openConfirm 处理。
 * 本组件不生成节点、不抽词缀、不结算 stash，也不碰背包与地点。
 */

export interface ExpeditionNodeItem {
  /** 岔路索引或编号，回调原样回传 */
  index: number;
  label: string;
  hint: string;
  done: boolean;
  enabled: boolean;
  reason?: string | undefined;
}

export interface ExpeditionStashItem {
  label: string;
  count: number;
}

export interface ExpeditionPanelProps {
  name: string;
  desc: string;
  /** true 显示进行中的本局面板；false 显示入口介绍 */
  active: boolean;
  layer: number;
  maxLayers: number;
  affixName?: string | undefined;
  affixText?: string | undefined;
  nodes: readonly ExpeditionNodeItem[];
  stash: readonly ExpeditionStashItem[];
  /** 入口模式用 */
  canEnter?: boolean | undefined;
  entryCostText?: string | undefined;
  enterReason?: string | undefined;
  /** 进行模式用（由 core 结果传入，UI 不自行判定） */
  canExtract?: boolean | undefined;
  canDescend?: boolean | undefined;
  bossAvailable?: boolean | undefined;
  busy?: boolean | undefined;
  onEnter?: (() => void) | undefined;
  onExploreNode?: ((index: number) => void) | undefined;
  onExtract?: (() => void) | undefined;
  onDescend?: (() => void) | undefined;
  onChallengeBoss?: (() => void) | undefined;
}

export interface ExpeditionPanelHandle {
  readonly element: HTMLElement;
  update(props: ExpeditionPanelProps): void;
}

function makeEl<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createExpeditionPanel(doc: Document = document): ExpeditionPanelHandle {
  const root = makeEl(doc, 'section', 'expedition-panel');
  root.setAttribute('aria-label', '远航秘境');

  const titleEl = makeEl(doc, 'h3', 'expedition-title');
  const layerBadge = makeEl(doc, 'span', 'expedition-layer-badge');
  const descEl = makeEl(doc, 'p', 'expedition-desc');
  const head = makeEl(doc, 'div', 'panel-section-head');
  head.append(titleEl, layerBadge);

  const affixBox = makeEl(doc, 'div', 'expedition-affix');
  affixBox.hidden = true;
  const affixNameEl = makeEl(doc, 'strong', 'expedition-affix-name');
  const affixTextEl = makeEl(doc, 'span', 'expedition-affix-text');
  affixBox.append(affixNameEl, affixTextEl);

  const nodesBox = makeEl(doc, 'div', 'expedition-nodes');

  const stashBox = makeEl(doc, 'div', 'expedition-stash');
  const stashTitle = makeEl(doc, 'strong', 'expedition-stash-title', '收获袋（撤离落袋后才入背包）');
  const stashList = makeEl(doc, 'div', 'expedition-stash-list');
  stashBox.append(stashTitle, stashList);

  const costOrHint = makeEl(doc, 'p', 'expedition-hint');
  const actions = makeEl(doc, 'div', 'expedition-actions');
  root.append(head, descEl, affixBox, nodesBox, stashBox, costOrHint, actions);

  return {
    element: root,
    update(props: ExpeditionPanelProps): void {
      titleEl.textContent = props.name;
      descEl.textContent = props.desc;
      descEl.hidden = props.active;
      layerBadge.textContent = props.active ? `第 ${props.layer} / ${props.maxLayers} 层` : '远航';
      const busy = Boolean(props.busy);

      if (props.affixName && props.active) {
        affixBox.hidden = false;
        affixNameEl.textContent = `环境词缀 · ${props.affixName}`;
        affixTextEl.textContent = props.affixText ?? '';
      } else {
        affixBox.hidden = true;
      }

      nodesBox.replaceChildren();
      if (props.active) {
        for (const node of props.nodes) {
          const btn = makeEl(doc, 'button', 'choice expedition-node-btn');
          btn.type = 'button';
          const status = node.done ? '（已探索）' : '';
          btn.append(
            makeEl(doc, 'span', 'choice-label', `${node.label}${status}`),
            makeEl(doc, 'small', 'choice-check', node.reason && !node.enabled ? node.reason : node.hint),
          );
          btn.disabled = node.done || !node.enabled || busy;
          btn.addEventListener('click', () => {
            if (!btn.disabled) props.onExploreNode?.(node.index);
          });
          nodesBox.append(btn);
        }
      }
      nodesBox.hidden = !props.active;

      stashBox.hidden = !props.active;
      stashList.replaceChildren();
      if (props.stash.length === 0) {
        stashList.append(makeEl(doc, 'span', 'panel-empty', '收获袋暂空'));
      } else {
        for (const item of props.stash) {
          stashList.append(
            makeEl(doc, 'span', 'expedition-stash-item', item.count > 1 ? `${item.label} ×${item.count}` : item.label),
          );
        }
      }

      actions.replaceChildren();
      if (!props.active) {
        costOrHint.textContent = props.canEnter === false && props.enterReason
          ? props.enterReason
          : (props.entryCostText ?? '每层结束时可选收帆撤离或深入下一层；未落袋收获在失败时会部分损失。');
        const enterBtn = makeEl(doc, 'button', 'choice expedition-enter-btn', '启程远航');
        enterBtn.type = 'button';
        enterBtn.disabled = !(props.canEnter ?? false) || busy;
        enterBtn.addEventListener('click', () => {
          if (!enterBtn.disabled) props.onEnter?.();
        });
        actions.append(enterBtn);
        return;
      }

      costOrHint.textContent = '撤离可将收获袋全部带回主图；深入下一层将重抽环境词缀并提高风险。';
      const extractBtn = makeEl(doc, 'button', 'choice expedition-extract-btn', '收帆撤离');
      extractBtn.type = 'button';
      extractBtn.disabled = !(props.canExtract ?? false) || busy;
      extractBtn.addEventListener('click', () => {
        if (!extractBtn.disabled) props.onExtract?.();
      });
      actions.append(extractBtn);

      if (props.bossAvailable && props.onChallengeBoss) {
        const bossBtn = makeEl(doc, 'button', 'choice choice-danger expedition-boss-btn', '挑战守关');
        bossBtn.type = 'button';
        bossBtn.disabled = busy;
        bossBtn.addEventListener('click', () => {
          if (!bossBtn.disabled) props.onChallengeBoss?.();
        });
        actions.append(bossBtn);
      }

      if (props.canDescend && props.layer < props.maxLayers) {
        const descendBtn = makeEl(doc, 'button', 'choice choice-danger expedition-descend-btn', '深入下一层');
        descendBtn.type = 'button';
        descendBtn.disabled = busy;
        descendBtn.addEventListener('click', () => {
          if (!descendBtn.disabled) props.onDescend?.();
        });
        actions.append(descendBtn);
      }
    },
  };
}
