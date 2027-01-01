/**
 * 自律挂机策略 v1 纯展示面板草稿（WorkBuddy 独占；C-022 过渡期草稿，尚未接入 main.ts）。
 * 指标/动作选项目录全部由 props 传入（core 导出后经接线层提供），面板不硬编码游戏规则；
 * 规则的合法性规范化由 core setStrategyConfig 在回调里完成。
 * 执行账单（StrategyReport）的 localStorage 读写由本模块负责（不入存档），并允许注入 storage 便于测试。
 */

export const STRATEGY_REPORT_STORAGE_KEY = 'sanqian-changsheng/strategy-report';

export interface StrategyOption {
  value: string;
  label: string;
}

export interface StrategyActionOption {
  /** 与存档 strategy.rules[].action.type 对齐（'useItem' | 'setPersistent'） */
  type: string;
  /** 动作目标（物品 defId 或常驻行动 actionId） */
  value: string;
  label: string;
  groupLabel: string;
}

export interface StrategyRuleView {
  id: string;
  enabled: boolean;
  metric: string;
  metricLabel: string;
  op: string;
  opLabel: string;
  value: number;
  actionType: string;
  actionValue: string;
  actionLabel: string;
}

export interface StrategyRulePatch {
  enabled?: boolean | undefined;
  metric?: string | undefined;
  op?: string | undefined;
  value?: number | undefined;
  actionType?: string | undefined;
  actionValue?: string | undefined;
}

export interface StrategyReportItem {
  ruleId: string;
  label: string;
  count: number;
  lastReason?: string | undefined;
}

export interface StrategyReportData {
  summary?: string | undefined;
  items: readonly StrategyReportItem[];
}

export interface StrategyPanelProps {
  enabled: boolean;
  maxRules: number;
  rules: readonly StrategyRuleView[];
  metricOptions: readonly StrategyOption[];
  opOptions: readonly StrategyOption[];
  actionOptions: readonly StrategyActionOption[];
  report?: StrategyReportData | undefined;
  safetyNote?: string | undefined;
  /** 嵌入带标题的折叠容器时可隐藏内部重复标题，只保留启停开关 */
  hideHeaderTitle?: boolean | undefined;
  onToggleAll: (enabled: boolean) => void;
  onToggleRule: (ruleId: string, enabled: boolean) => void;
  onMoveRule: (ruleId: string, direction: -1 | 1) => void;
  onRemoveRule: (ruleId: string) => void;
  onEditRule: (ruleId: string, patch: StrategyRulePatch) => void;
  onAddRule: () => void;
}

export interface StrategyPanelHandle {
  readonly element: HTMLElement;
  update(props: StrategyPanelProps): void;
}

export interface StrategyStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** core StrategyReport → 面板 StrategyReportData 纯映射（规则显示名由 labelOf 提供） */
export function toStrategyReportData(
  report: {
    days: number;
    totalTriggered: number;
    items: readonly { ruleId: string; count: number; lastReason: string | null }[];
  },
  labelOf: (ruleId: string) => string,
): StrategyReportData {
  return {
    summary: `近 ${report.days} 日执行 ${report.totalTriggered} 次`,
    items: report.items.map((item) => ({
      ruleId: item.ruleId,
      label: labelOf(item.ruleId),
      count: item.count,
      ...(item.lastReason ? { lastReason: item.lastReason } : {}),
    })),
  };
}

/** 面板规则的简短中文标签（供报告条目与确认提示复用） */
export function describeStrategyRuleView(rule: StrategyRuleView): string {
  const action = rule.actionType === 'useItem' ? `服${rule.actionLabel}` : `切${rule.actionLabel}`;
  return `${rule.metricLabel}${rule.opLabel}${rule.value}→${action}`;
}

function defaultStorage(): StrategyStorageLike | undefined {
  try {
    if (typeof localStorage === 'undefined') return undefined;
    return localStorage;
  } catch {
    return undefined;
  }
}

export function readCachedStrategyReport(
  storage: StrategyStorageLike | undefined = defaultStorage(),
): StrategyReportData | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STRATEGY_REPORT_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const candidate = parsed as { items?: unknown };
    if (!Array.isArray(candidate.items)) return null;
    return parsed as StrategyReportData;
  } catch {
    return null;
  }
}

export function writeCachedStrategyReport(
  report: StrategyReportData,
  storage: StrategyStorageLike | undefined = defaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(STRATEGY_REPORT_STORAGE_KEY, JSON.stringify(report));
    return true;
  } catch {
    return false;
  }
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

function fillSelect(
  doc: Document,
  select: HTMLSelectElement,
  options: readonly StrategyOption[],
  currentValue: string,
): void {
  select.replaceChildren();
  let foundCurrent = false;
  for (const opt of options) {
    if (opt.value === currentValue) foundCurrent = true;
    const node = makeEl(doc, 'option', '', opt.label);
    node.value = opt.value;
    node.selected = opt.value === currentValue;
    select.append(node);
  }
  if (!foundCurrent && currentValue.length > 0) {
    const node = makeEl(doc, 'option', '', currentValue);
    node.value = currentValue;
    node.selected = true;
    select.append(node);
  }
}

export function createStrategyPanel(doc: Document = document): StrategyPanelHandle {
  const root = makeEl(doc, 'section', 'strategy-panel');
  root.setAttribute('aria-label', '自律挂机策略');

  const head = makeEl(doc, 'div', 'strategy-head');
  const headTitle = makeEl(doc, 'h3', 'panel-section-title', '自律策略');
  const masterLabel = makeEl(doc, 'label', 'strategy-master-toggle');
  const masterInput = makeEl(doc, 'input', 'strategy-master-input');
  masterInput.type = 'checkbox';
  masterLabel.append(masterInput, makeEl(doc, 'span', 'strategy-master-text', '启用自律'));
  head.append(headTitle, masterLabel);

  const safetyEl = makeEl(doc, 'p', 'strategy-safety');
  const rulesBox = makeEl(doc, 'div', 'strategy-rules');
  const addBtn = makeEl(doc, 'button', 'choice strategy-add-btn', '新增规则');
  addBtn.type = 'button';

  const reportBox = makeEl(doc, 'div', 'strategy-report');
  const reportTitle = makeEl(doc, 'strong', 'strategy-report-title', '最近策略账单');
  const reportSummary = makeEl(doc, 'p', 'strategy-report-summary');
  const reportList = makeEl(doc, 'ul', 'strategy-report-list');
  reportBox.append(reportTitle, reportSummary, reportList);

  root.append(head, safetyEl, rulesBox, addBtn, reportBox);

  let currentProps: StrategyPanelProps | null = null;

  masterInput.addEventListener('change', () => {
    currentProps?.onToggleAll(masterInput.checked);
  });
  addBtn.addEventListener('click', () => {
    if (currentProps && currentProps.rules.length < currentProps.maxRules) currentProps.onAddRule();
  });

  return {
    element: root,
    update(props: StrategyPanelProps): void {
      currentProps = props;
      headTitle.hidden = Boolean(props.hideHeaderTitle);
      masterInput.checked = props.enabled;
      safetyEl.textContent =
        props.safetyNote ?? '安全护栏：每日每条规则最多一次；仙力偏低时不做非恢复动作；不自动突破或代替抉择。';

      rulesBox.replaceChildren();
      props.rules.forEach((rule, idx) => {
        const card = makeEl(doc, 'div', 'strategy-rule-card');
        card.dataset.ruleId = rule.id;

        const top = makeEl(doc, 'div', 'strategy-rule-top');
        const enableLabel = makeEl(doc, 'label', 'strategy-rule-enable');
        const enableBox = makeEl(doc, 'input', '');
        enableBox.type = 'checkbox';
        enableBox.checked = rule.enabled;
        enableBox.addEventListener('change', () => props.onToggleRule(rule.id, enableBox.checked));
        enableLabel.append(enableBox, makeEl(doc, 'span', '', `#${idx + 1} ${rule.enabled ? '启用' : '停用'}`));

        const controls = makeEl(doc, 'div', 'strategy-rule-controls');
        const upBtn = makeEl(doc, 'button', 'mini strategy-move-up', '上移');
        upBtn.type = 'button';
        upBtn.disabled = idx === 0;
        upBtn.addEventListener('click', () => props.onMoveRule(rule.id, -1));

        const downBtn = makeEl(doc, 'button', 'mini strategy-move-down', '下移');
        downBtn.type = 'button';
        downBtn.disabled = idx === props.rules.length - 1;
        downBtn.addEventListener('click', () => props.onMoveRule(rule.id, 1));

        const delBtn = makeEl(doc, 'button', 'mini strategy-remove-btn', '删除');
        delBtn.type = 'button';
        delBtn.addEventListener('click', () => props.onRemoveRule(rule.id));
        controls.append(upBtn, downBtn, delBtn);
        top.append(enableLabel, controls);

        const form = makeEl(doc, 'div', 'strategy-rule-form');
        const metricSel = makeEl(doc, 'select', 'strategy-select strategy-metric');
        fillSelect(doc, metricSel, props.metricOptions, rule.metric);
        metricSel.setAttribute('aria-label', '条件指标');
        metricSel.addEventListener('change', () => props.onEditRule(rule.id, { metric: metricSel.value }));

        const opSel = makeEl(doc, 'select', 'strategy-select strategy-op');
        fillSelect(doc, opSel, props.opOptions, rule.op);
        opSel.setAttribute('aria-label', '比较方式');
        opSel.addEventListener('change', () => props.onEditRule(rule.id, { op: opSel.value }));

        const valInput = makeEl(doc, 'input', 'strategy-value');
        valInput.type = 'number';
        valInput.step = rule.metric === 'dandu' || rule.metric === 'lingshi' ? '1' : '0.01';
        valInput.value = String(rule.value);
        valInput.setAttribute('aria-label', '阈值');
        valInput.addEventListener('change', () => {
          const next = Number(valInput.value);
          if (Number.isFinite(next)) props.onEditRule(rule.id, { value: next });
        });

        const actionSel = makeEl(doc, 'select', 'strategy-select strategy-action');
        actionSel.replaceChildren();
        for (const opt of props.actionOptions) {
          const node = makeEl(doc, 'option', '', `${opt.groupLabel}：${opt.label}`);
          node.value = `${opt.type}|${opt.value}`;
          node.selected = opt.type === rule.actionType && opt.value === rule.actionValue;
          actionSel.append(node);
        }
        actionSel.setAttribute('aria-label', '执行动作');
        actionSel.addEventListener('change', () => {
          const sep = actionSel.value.indexOf('|');
          if (sep > 0) {
            props.onEditRule(rule.id, {
              actionType: actionSel.value.slice(0, sep),
              actionValue: actionSel.value.slice(sep + 1),
            });
          }
        });

        form.append(metricSel, opSel, valInput, actionSel);
        card.append(top, form);
        rulesBox.append(card);
      });

      if (props.rules.length === 0) {
        rulesBox.append(makeEl(doc, 'p', 'panel-empty', '尚未配置规则，可点击下方新增。'));
      }
      addBtn.disabled = props.rules.length >= props.maxRules;
      addBtn.textContent = props.rules.length >= props.maxRules
        ? `最多 ${props.maxRules} 条规则`
        : `新增规则（${props.rules.length}/${props.maxRules}）`;

      reportSummary.textContent = props.report?.summary ?? '本段尚无策略执行记录';
      reportList.replaceChildren();
      for (const item of props.report?.items ?? []) {
        const li = makeEl(doc, 'li', 'strategy-report-item');
        li.textContent = item.lastReason
          ? `${item.label}：${item.count} 次（${item.lastReason}）`
          : `${item.label}：${item.count} 次`;
        reportList.append(li);
      }
    },
  };
}
