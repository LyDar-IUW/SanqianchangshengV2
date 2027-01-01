/**
 * 传闻与循线堪舆纯展示面板草稿（WorkBuddy 独占；C-022 过渡期草稿，尚未接入 main.ts）。
 * 纯 props + 回调：线索可用性与能否堪舆由 core（availableClues 返回 canSurvey/reason）判定后传入，
 * 面板本身不算条件、不算区域解锁、不改存档。
 */

export interface CluePanelItem {
  id: string;
  title: string;
  text: string;
  /** 目标地点展示名（由接线层按 world 查名后传入） */
  targetLabel: string;
  costDays: number;
  costQili: number;
  /** 深度收益说明（如「揭开迷雾」「推进深探」） */
  grantLabel: string;
  canSurvey: boolean;
  /** 不可堪舆原因（气力不足等），有则展示在卡片底部 */
  reason?: string | undefined;
}

export interface CluePanelProps {
  items: readonly CluePanelItem[];
  /** 正在执行中的线索 id（防止连点重复发起） */
  busyId?: string | null | undefined;
  onSurvey: (clueId: string) => void;
}

export interface CluePanelHandle {
  readonly element: HTMLElement;
  update(props: CluePanelProps): void;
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

export function createCluePanel(doc: Document = document): CluePanelHandle {
  const root = makeEl(doc, 'section', 'clue-panel');
  root.setAttribute('aria-label', '传闻与堪舆');

  const head = makeEl(doc, 'div', 'panel-section-head');
  const heading = makeEl(doc, 'h3', 'panel-section-title', '传闻与堪舆');
  const countBadge = makeEl(doc, 'span', 'panel-count-badge', '0');
  head.append(heading, countBadge);

  const listEl = makeEl(doc, 'div', 'clue-list');
  root.append(head, listEl);

  return {
    element: root,
    update(props: CluePanelProps): void {
      countBadge.textContent = String(props.items.length);
      listEl.replaceChildren();
      if (props.items.length === 0) {
        listEl.append(makeEl(doc, 'p', 'panel-empty', '当前没有浮现的传闻线索。'));
        return;
      }

      for (const item of props.items) {
        const card = makeEl(doc, 'article', 'clue-card');
        card.dataset.clueId = item.id;

        const titleRow = makeEl(doc, 'div', 'clue-title-row');
        titleRow.append(
          makeEl(doc, 'strong', 'clue-title', item.title),
          makeEl(doc, 'span', 'clue-grant-tag', item.grantLabel),
        );

        const body = makeEl(doc, 'p', 'clue-body', item.text);
        const meta = makeEl(doc, 'div', 'clue-meta');
        meta.textContent = `目标：${item.targetLabel}　耗时 ${item.costDays} 日 · 耗气力 ${item.costQili}`;

        const foot = makeEl(doc, 'div', 'clue-foot');
        if (item.reason && !item.canSurvey) {
          foot.append(makeEl(doc, 'small', 'clue-reason', item.reason));
        }
        const busy = props.busyId === item.id;
        const btn = makeEl(
          doc,
          'button',
          'choice clue-survey-btn',
          busy ? '堪舆中' : item.canSurvey ? '循线堪舆' : '暂不可堪舆',
        );
        btn.type = 'button';
        btn.disabled = !item.canSurvey || props.busyId != null;
        btn.addEventListener('click', () => {
          if (!btn.disabled) props.onSurvey(item.id);
        });
        foot.append(btn);

        card.append(titleRow, body, meta, foot);
        listEl.append(card);
      }
    },
  };
}
