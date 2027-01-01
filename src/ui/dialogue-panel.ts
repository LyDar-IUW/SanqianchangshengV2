/**
 * 对话窗口 2.0 纯展示组件草稿（WorkBuddy 独占；C-022 过渡期草稿，尚未接入 main.ts）。
 * 只接收纯 props + 回调，不读 core 状态、不做规则计算、不写存档。
 * 立绘 <img> 节点在 src 未变时复用，避免每次 render 重建导致闪烁或重复请求；
 * 缺图/坏图时隐藏立绘槽位，回退为纯文字对话卡。
 */

export interface DialogueToneChoice {
  /** 与 core EventChoiceView.index 一致的选项索引，回调原样回传 */
  index: number;
  label: string;
  /** C-022 口吻标签（1–6 字），缺省不显示标签 */
  tone?: string | undefined;
  /** 构筑联动来源标签（功法/符箓等），有则按原样小标签展示 */
  source?: string | undefined;
  /** 检定/风险/说明等附加说明，由接线层格式化后传入 */
  details?: readonly string[] | undefined;
  disabled?: boolean | undefined;
  /** 接线层指定按钮样式类（默认 choice；冲突/联动选项可传 choice-danger 等保持原样式） */
  variantClass?: string | undefined;
}

export interface DialoguePanelProps {
  title: string;
  text: string;
  /** 立绘绝对或相对 URL；null 时不显示立绘，回退纯文字/既有剪影由接线层决定 */
  portraitUrl: string | null;
  /** 卡片类型角标（如「对话」「传闻」），可选 */
  kindLabel?: string | undefined;
  choices: readonly DialogueToneChoice[];
  onChoose: (index: number) => void;
}

export interface DialoguePanelHandle {
  readonly element: HTMLElement;
  update(props: DialoguePanelProps): void;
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

/** 单独构建一个带口吻标签的选项按钮，便于在事件卡内按需复用 */
export function buildDialogueChoiceButton(
  choice: DialogueToneChoice,
  onChoose: (index: number) => void,
  doc: Document = document,
): HTMLButtonElement {
  const baseClass = choice.variantClass ?? 'choice';
  const button = makeEl(doc, 'button', choice.disabled ? `${baseClass} choice-disabled` : baseClass, undefined);
  button.type = 'button';
  button.disabled = Boolean(choice.disabled);
  if (choice.source) button.append(makeEl(doc, 'small', 'choice-source', `【${choice.source}】`));
  if (choice.tone && choice.tone.length > 0) {
    button.append(makeEl(doc, 'small', 'dialogue-tone', choice.tone));
  }
  button.append(makeEl(doc, 'span', 'choice-label', choice.label));
  const details = choice.details ?? [];
  if (details.length > 0) {
    button.append(makeEl(doc, 'small', 'choice-check', details.join(' · ')));
  }
  button.addEventListener('click', () => {
    if (!button.disabled) onChoose(choice.index);
  });
  return button;
}

/** 直接渲染一组带口吻标签的选项按钮到指定容器（供 main.ts 事件卡/对话卡内嵌复用） */
export function renderDialogueChoices(
  container: HTMLElement,
  choices: readonly DialogueToneChoice[],
  onChoose: (index: number) => void,
  doc: Document = document,
): void {
  container.replaceChildren();
  for (const choice of choices) {
    container.append(buildDialogueChoiceButton(choice, onChoose, doc));
  }
}

export function createDialoguePanel(doc: Document = document): DialoguePanelHandle {
  const root = makeEl(doc, 'section', 'dialogue-panel');
  root.setAttribute('aria-label', '对话');

  const head = makeEl(doc, 'div', 'dialogue-panel-head');
  const portraitSlot = makeEl(doc, 'div', 'dialogue-portrait-slot');
  portraitSlot.hidden = true;
  portraitSlot.setAttribute('aria-hidden', 'true');

  const headText = makeEl(doc, 'div', 'dialogue-panel-headtext');
  const kindEl = makeEl(doc, 'span', 'dialogue-kind');
  kindEl.hidden = true;
  const titleEl = makeEl(doc, 'h2', 'dialogue-title');
  headText.append(kindEl, titleEl);
  head.append(portraitSlot, headText);

  const bodyEl = makeEl(doc, 'p', 'dialogue-body');
  const choicesEl = makeEl(doc, 'div', 'event-choices dialogue-choices');
  root.append(head, bodyEl, choicesEl);

  /** 缓存当前立绘元素与 URL；同 src 不重建 <img>，防止闪烁 */
  let currentPortraitSrc: string | null = null;
  const failedUrls = new Set<string>();

  function syncPortrait(src: string | null): void {
    if (src === currentPortraitSrc) return;
    currentPortraitSrc = src;
    portraitSlot.replaceChildren();
    portraitSlot.hidden = true;
    portraitSlot.classList.remove('has-portrait');
    if (!src || failedUrls.has(src)) return;

    const img = doc.createElement('img');
    img.className = 'dialogue-portrait-img';
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.decoding = 'async';
    img.addEventListener('load', () => {
      portraitSlot.classList.add('has-portrait');
      portraitSlot.hidden = false;
    });
    img.addEventListener('error', () => {
      failedUrls.add(src);
      if (currentPortraitSrc === src) {
        currentPortraitSrc = null;
        portraitSlot.classList.remove('has-portrait');
        portraitSlot.hidden = true;
        portraitSlot.replaceChildren();
      }
    });
    portraitSlot.append(img);
    img.src = src;
  }

  return {
    element: root,
    update(props: DialoguePanelProps): void {
      titleEl.textContent = props.title;
      bodyEl.textContent = props.text;
      if (props.kindLabel && props.kindLabel.length > 0) {
        kindEl.textContent = props.kindLabel;
        kindEl.hidden = false;
      } else {
        kindEl.hidden = true;
      }
      syncPortrait(props.portraitUrl);
      choicesEl.replaceChildren();
      for (const choice of props.choices) {
        choicesEl.append(buildDialogueChoiceButton(choice, props.onChoose, doc));
      }
    },
  };
}
