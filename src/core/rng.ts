export interface Sfc32State {
  a: number;
  b: number;
  c: number;
  d: number;
}

export interface RngState {
  seed: number;
  streams: Record<string, Sfc32State>;
}

const UINT32_RANGE = 0x1_0000_0000;
const WARMUP_ROUNDS = 12;

function hashString(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function nextUint32(state: Sfc32State): number {
  state.a >>>= 0;
  state.b >>>= 0;
  state.c >>>= 0;
  state.d >>>= 0;

  let t = (state.a + state.b) | 0;
  state.a = state.b ^ (state.b >>> 9);
  state.b = (state.c + (state.c << 3)) | 0;
  state.c = (state.c << 21) | (state.c >>> 11);
  state.d = (state.d + 1) | 0;
  t = (t + state.d) | 0;
  state.c = (state.c + t) | 0;

  return t >>> 0;
}

function createStream(seed: number, name: string): Sfc32State {
  const state: Sfc32State = {
    a: hashString(`${seed}:${name}`),
    b: hashString(name),
    c: hashString(`${name}:${seed}`),
    d: 1,
  };
  for (let i = 0; i < WARMUP_ROUNDS; i++) nextUint32(state);
  return state;
}

/**
 * 确定性随机数。按用途分流（旅行 / 事件 / NPC / 冲突 / 地图装饰），
 * 任一流被消耗都不会改变其他流的结果，UI 重绘与动画也不会影响核心模拟。
 */
export class Rng {
  private readonly seed: number;
  private readonly streams: Record<string, Sfc32State>;

  constructor(state: RngState) {
    this.seed = state.seed >>> 0;
    this.streams = Object.fromEntries(
      Object.entries(state.streams).map(([name, stream]) => [name, { ...stream }]),
    );
  }

  static create(seed: number): Rng {
    return new Rng({ seed: seed >>> 0, streams: {} });
  }

  private stream(name: string): Sfc32State {
    const existing = this.streams[name];
    if (existing) return existing;
    const created = createStream(this.seed, name);
    this.streams[name] = created;
    return created;
  }

  /** [0, 1) */
  next(name: string): number {
    return nextUint32(this.stream(name)) / UINT32_RANGE;
  }

  /** 闭区间整数 */
  int(name: string, min: number, max: number): number {
    const low = Math.ceil(Math.min(min, max));
    const high = Math.floor(Math.max(min, max));
    return low + Math.floor(this.next(name) * (high - low + 1));
  }

  /** [min, max) 浮点 */
  range(name: string, min: number, max: number): number {
    return min + this.next(name) * (max - min);
  }

  chance(name: string, probability: number): boolean {
    return this.next(name) < probability;
  }

  pick<T>(name: string, items: readonly T[]): T {
    if (items.length === 0) throw new Error(`随机流 ${name} 无法从空数组中抽取`);
    const index = Math.floor(this.next(name) * items.length);
    const item = items[index];
    if (item === undefined) throw new Error(`随机流 ${name} 抽取下标越界`);
    return item;
  }

  /** 按权重返回下标；权重为 0 的项不会被抽中 */
  weighted(name: string, weights: readonly number[]): number {
    let total = 0;
    for (const weight of weights) total += Math.max(0, weight);
    if (total <= 0) throw new Error(`随机流 ${name} 的权重总和必须大于 0`);

    let roll = this.next(name) * total;
    for (let i = 0; i < weights.length; i++) {
      roll -= Math.max(0, weights[i] ?? 0);
      if (roll < 0) return i;
    }
    return weights.length - 1;
  }

  snapshot(): RngState {
    const streams: Record<string, Sfc32State> = {};
    for (const [name, state] of Object.entries(this.streams)) {
      streams[name] = { a: state.a, b: state.b, c: state.c, d: state.d };
    }
    return { seed: this.seed, streams };
  }
}
