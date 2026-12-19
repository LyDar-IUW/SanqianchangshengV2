/**
 * 动画基础设施（纯逻辑，无 DOM 依赖）：
 * 设置/系统偏好判定、时长上限、补间工具与串行动画队列。
 * 画布绘制与 DOM 图层在 `anim.ts`，测试只依赖本文件。
 */

export const ANIM_SETTING_KEY = 'sanqian-changsheng/animations';
export const ANIM_INTENSITY_KEY = 'sanqian-changsheng/anim-intensity';
/** 单段动画硬上限（毫秒），保证不会长时间挡住操作 */
export const MAX_ANIM_MS = 2600;
export const TRAVEL_ANIM_MS = 1450;
export const ALCHEMY_ANIM_MS = 2200;
export const FORGE_ANIM_MS = 520;
export const GENERIC_ANIM_MS = 360;
export const CONFLICT_ANIM_MS = 900;
export const BREAKTHROUGH_ANIM_MS = 2000;
export const ACQUIRE_ANIM_MS = 900;
export const CHAPTER_ANIM_MS = 1500;

/** 动效强度：完整 / 简约（简约缩短时长并减少粒子数量，低性能设备用） */
export type AnimIntensity = 'full' | 'lite';
/** 简约强度下的时长系数 */
export const LITE_ANIM_FACTOR = 0.6;

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function clampDuration(ms: number): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.min(MAX_ANIM_MS, Math.round(ms));
}

export function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

/** 取 t 在 [from, to] 区间内的归一化进度 */
export function segment(t: number, from: number, to: number): number {
  if (to <= from) return t >= to ? 1 : 0;
  return clamp01((t - from) / (to - from));
}

export function readAnimPref(storage: Pick<Storage, 'getItem'> | null | undefined): boolean {
  if (!storage) return true;
  try {
    return storage.getItem(ANIM_SETTING_KEY) !== '0';
  } catch {
    return true;
  }
}

export function writeAnimPref(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  enabled: boolean,
): void {
  if (!storage) return;
  try {
    storage.setItem(ANIM_SETTING_KEY, enabled ? '1' : '0');
  } catch {
    // 隐私模式下忽略持久化失败
  }
}

export function readIntensityPref(
  storage: Pick<Storage, 'getItem'> | null | undefined,
): AnimIntensity {
  if (!storage) return 'full';
  try {
    return storage.getItem(ANIM_INTENSITY_KEY) === 'lite' ? 'lite' : 'full';
  } catch {
    return 'full';
  }
}

export function writeIntensityPref(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  intensity: AnimIntensity,
): void {
  if (!storage) return;
  try {
    storage.setItem(ANIM_INTENSITY_KEY, intensity === 'lite' ? 'lite' : 'full');
  } catch {
    // 隐私模式下忽略持久化失败
  }
}

/** 按动效强度折算时长；简约强度缩短但不会低于 1ms（0 表示原本就是立即完成） */
export function scaleAnimDuration(ms: number, intensity: AnimIntensity): number {
  const clamped = clampDuration(ms);
  if (clamped <= 0) return 0;
  return intensity === 'lite' ? Math.max(1, Math.round(clamped * LITE_ANIM_FACTOR)) : clamped;
}

export interface AnimPolicyInput {
  /** 是否有可用的 DOM / 画布环境 */
  hasDom: boolean;
  /** 设置项开关 */
  enabled: boolean;
  /** 系统 prefers-reduced-motion */
  reducedMotion: boolean;
  /** 地址栏查询串，支持 ?anim=0 强制关闭（自动化走查用） */
  search?: string;
}

/** 是否播放动画；任一降级条件命中都走立即结算路径 */
export function shouldPlayAnim(input: AnimPolicyInput): boolean {
  if (!input.hasDom) return false;
  if (!input.enabled) return false;
  if (input.reducedMotion) return false;
  if (input.search) {
    const params = new URLSearchParams(input.search);
    if (params.get('anim') === '0') return false;
  }
  return true;
}

export interface AnimClock {
  now(): number;
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
  requestFrame(fn: (timestamp: number) => void): number;
  cancelFrame(id: number): void;
}

export interface AnimTaskOptions {
  duration: number;
  /** 每帧绘制；progress 已 clamp 到 0..1，elapsed 为已过毫秒数 */
  draw?: (progress: number, elapsed: number) => void;
  /** 开始播放时调用一次（显示图层、初始化） */
  onStart?: () => void;
  /** 结束时调用一次；skipped 为 true 表示被跳过或超时中止 */
  onEnd?: (skipped: boolean) => void;
}

interface QueuedTask {
  options: AnimTaskOptions;
  duration: number;
  resolve: (skipped: boolean) => void;
}

/**
 * 串行动画队列：同一时刻只播一段，其余排队；
 * 点击跳过只结束当前段，`skipAll` 用于关闭动效/隐藏页面。
 * 队列不持有任何游戏状态，调用方在 Promise 结束后再做界面结算。
 */
export class AnimationQueue {
  private readonly pending: QueuedTask[] = [];
  private running: QueuedTask | null = null;
  private frameId: number | null = null;
  private deadlineId: number | null = null;
  private startedAt = 0;

  constructor(
    private readonly clock: AnimClock,
    private readonly enabled: () => boolean,
  ) {}

  get active(): boolean {
    return this.running !== null;
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  play(options: AnimTaskOptions): Promise<boolean> {
    const duration = clampDuration(options.duration);
    if (!this.enabled() || duration <= 0) return Promise.resolve(true);

    return new Promise<boolean>((resolve) => {
      this.pending.push({ options, duration, resolve });
      this.pump();
    });
  }

  /** 跳过当前动画；返回是否确实有动画被跳过 */
  skip(): boolean {
    if (!this.running) return false;
    this.finish(true);
    return true;
  }

  /** 中止全部动画（关闭动效、页面隐藏），排队中的直接跳过 */
  skipAll(): void {
    if (this.running) this.finish(true, false);
    while (this.pending.length > 0) {
      const task = this.pending.shift();
      task?.resolve(true);
    }
  }

  private pump(): void {
    if (this.running) return;
    const task = this.pending.shift();
    if (!task) return;

    this.running = task;
    this.startedAt = this.clock.now();
    task.options.onStart?.();
    task.options.draw?.(0, 0);
    this.frameId = this.clock.requestFrame(this.tick);
    /** 时限上限：即使 rAF 被挂起，也在硬上限后强制收尾 */
    this.deadlineId = this.clock.setTimeout(() => {
      if (this.running === task) this.finish(true);
    }, task.duration + 180);
  }

  private readonly tick = (timestamp: number): void => {
    const task = this.running;
    if (!task) return;

    const elapsed = Math.max(0, timestamp - this.startedAt);
    const progress = clamp01(elapsed / task.duration);
    task.options.draw?.(progress, elapsed);

    if (progress >= 1) {
      this.finish(false);
      return;
    }
    this.frameId = this.clock.requestFrame(this.tick);
  };

  private finish(skipped: boolean, continueQueue = true): void {
    const task = this.running;
    if (!task) return;

    if (this.frameId !== null) {
      this.clock.cancelFrame(this.frameId);
      this.frameId = null;
    }
    if (this.deadlineId !== null) {
      this.clock.clearTimeout(this.deadlineId);
      this.deadlineId = null;
    }

    this.running = null;
    task.options.onEnd?.(skipped);
    task.resolve(skipped);
    if (continueQueue) this.pump();
  }
}
