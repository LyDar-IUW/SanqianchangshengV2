/**
 * 行动定义。行动是显式执行的一次性结算：消耗固定修仙日与气力，不受背景倍速影响。
 * 节点通过 `NodeDef.actions` 引用行动 id。
 */
export interface ActionDef {
  id: string;
  name: string;
  /** 耗时（修仙日） */
  days: number;
  /** 气力消耗 */
  qili: number;
  /** 修炼倍率：每日修为 = cultivation × cultivationPerDay(境界)，非修炼行动为 0 */
  cultivation: number;
  /** 行动期间可触发的事件池 */
  eventPools: string[];
}
