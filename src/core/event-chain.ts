import type { EventChoice, EventDef } from './event';

/** 多幕链最大链深（含链入口事件本身）：C-022 约定 ≤12 */
export const MAX_CHAIN_DEPTH = 12;

export interface ChainCheckInput {
  events: readonly Pick<EventDef, 'id' | 'chainOnly' | 'choices'>[];
  dialogues?: readonly { id: string; choices: readonly EventChoice[] }[];
}

/**
 * C-022 多幕链静态校验（纯函数，供 validate 与单测共用）：
 * - failureNext 仅在选项带 check 时允许；
 * - next / failureNext 目标必须存在且 chainOnly === true；
 * - 链依赖图无环且最大链深 ≤12（链深口径：沿 next/failureNext 最长路径经过的事件数，含链入口本身）。
 */
export function checkEventChainRules(input: ChainCheckInput): string[] {
  const problems: string[] = [];
  const nodes = new Map<string, { label: string; chainOnly: boolean; edges: string[] }>();

  for (const event of input.events) {
    if (nodes.has(event.id)) continue;
    const edges: string[] = [];
    event.choices.forEach((choice, index) => {
      const where = `事件 ${event.id} 选项 ${index}`;
      if (choice.failureNext && !choice.check) {
        problems.push(`${where} 写了 failureNext 但没有 check 检定，失败分支永远不会触发`);
      }
      if (choice.next) edges.push(choice.next);
      if (choice.failureNext) edges.push(choice.failureNext);
    });
    nodes.set(event.id, { label: `事件 ${event.id}`, chainOnly: event.chainOnly === true, edges });
  }

  for (const dialogue of input.dialogues ?? []) {
    if (nodes.has(dialogue.id)) continue;
    const edges: string[] = [];
    dialogue.choices.forEach((choice, index) => {
      const where = `对话 ${dialogue.id} 选项 ${index}`;
      if (choice.failureNext && !choice.check) {
        problems.push(`${where} 写了 failureNext 但没有 check 检定，失败分支永远不会触发`);
      }
      if (choice.next) edges.push(choice.next);
      if (choice.failureNext) edges.push(choice.failureNext);
    });
    nodes.set(dialogue.id, { label: `对话 ${dialogue.id}`, chainOnly: false, edges });
  }

  for (const [id, node] of nodes) {
    for (const targetId of node.edges) {
      const target = nodes.get(targetId);
      if (!target || target.label.startsWith('对话 ')) {
        problems.push(`${node.label} 的跳转目标 ${targetId} 不存在（须为本图事件 id）`);
      } else if (!target.chainOnly) {
        problems.push(`${node.label} 的跳转目标 ${targetId} 未标记 chainOnly: true`);
      }
    }
  }

  /** 三色 DFS 检测环，并缓存从每个节点出发的最大事件数（不含环上无限重复） */
  const state = new Map<string, 0 | 1 | 2>();
  const memo = new Map<string, number>();
  const reportedCycles = new Set<string>();

  const visit = (id: string, trail: string[]): number => {
    const mark = state.get(id) ?? 0;
    if (mark === 2) return memo.get(id) ?? 1;
    if (mark === 1) {
      const cycleStart = trail.indexOf(id);
      const cycle = [...trail.slice(cycleStart >= 0 ? cycleStart : 0), id];
      const key = [...new Set(cycle)].sort().join('|');
      if (!reportedCycles.has(key)) {
        reportedCycles.add(key);
        problems.push(`多幕链成环：${cycle.join(' → ')}`);
      }
      return 0;
    }
    state.set(id, 1);
    const nextTrail = [...trail, id];
    let longest = 1;
    for (const targetId of nodes.get(id)?.edges ?? []) {
      if (nodes.get(targetId)?.chainOnly !== true) continue;
      const sub = visit(targetId, nextTrail);
      longest = Math.max(longest, 1 + sub);
    }
    state.set(id, 2);
    memo.set(id, longest);
    return longest;
  };

  let maxDepth = 1;
  for (const [id, node] of nodes) {
    if (node.chainOnly) continue;
    const depth = visit(id, []);
    maxDepth = Math.max(maxDepth, depth);
  }
  for (const [id, node] of nodes) {
    if (!node.chainOnly) continue;
    const depth = visit(id, []);
    maxDepth = Math.max(maxDepth, depth);
  }

  if (maxDepth > MAX_CHAIN_DEPTH) {
    problems.push(`多幕链最大链深 ${maxDepth} 超过上限 ${MAX_CHAIN_DEPTH}（含链入口事件）`);
  }

  return problems;
}
