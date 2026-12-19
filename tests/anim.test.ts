import { describe, expect, it } from 'vitest';
import {
  ACQUIRE_ANIM_MS,
  ANIM_INTENSITY_KEY,
  ANIM_SETTING_KEY,
  AnimationQueue,
  BREAKTHROUGH_ANIM_MS,
  CHAPTER_ANIM_MS,
  CONFLICT_ANIM_MS,
  FORGE_ANIM_MS,
  GENERIC_ANIM_MS,
  MAX_ANIM_MS,
  TRAVEL_ANIM_MS,
  ALCHEMY_ANIM_MS,
  clampDuration,
  easeInOutCubic,
  easeOutCubic,
  readAnimPref,
  readIntensityPref,
  scaleAnimDuration,
  segment,
  shouldPlayAnim,
  writeAnimPref,
  writeIntensityPref,
  type AnimClock,
} from '../src/ui/anim-core';

class ManualClock implements AnimClock {
  time = 0;
  private nextId = 1;
  private readonly timers = new Map<number, { at: number; fn: () => void }>();
  private readonly frames = new Map<number, (timestamp: number) => void>();

  now(): number {
    return this.time;
  }

  setTimeout(fn: () => void, ms: number): number {
    const id = this.nextId++;
    this.timers.set(id, { at: this.time + ms, fn });
    return id;
  }

  clearTimeout(id: number): void {
    this.timers.delete(id);
  }

  requestFrame(fn: (timestamp: number) => void): number {
    const id = this.nextId++;
    this.frames.set(id, fn);
    return id;
  }

  cancelFrame(id: number): void {
    this.frames.delete(id);
  }

  /** 推进时间并按到期顺序触发计时器与一帧 rAF */
  advance(ms: number): void {
    this.time += ms;
    this.runDueTimers();
    const frames = [...this.frames.values()];
    this.frames.clear();
    for (const fn of frames) fn(this.time);
  }

  /** 只推进时间与计时器，不触发 rAF（模拟标签页隐藏/帧停摆） */
  advanceWithoutFrames(ms: number): void {
    this.time += ms;
    this.runDueTimers();
  }

  private runDueTimers(): void {
    for (const [id, timer] of [...this.timers]) {
      if (timer.at <= this.time) {
        this.timers.delete(id);
        timer.fn();
      }
    }
  }
}

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe('动画策略与工具（anim-core）', () => {
  it('默认播放；关闭设置、减弱动效、无 DOM、?anim=0 任一命中均跳过', () => {
    expect(shouldPlayAnim({ hasDom: true, enabled: true, reducedMotion: false })).toBe(true);
    expect(shouldPlayAnim({ hasDom: false, enabled: true, reducedMotion: false })).toBe(false);
    expect(shouldPlayAnim({ hasDom: true, enabled: false, reducedMotion: false })).toBe(false);
    expect(shouldPlayAnim({ hasDom: true, enabled: true, reducedMotion: true })).toBe(false);
    expect(shouldPlayAnim({ hasDom: true, enabled: true, reducedMotion: false, search: '?anim=0' })).toBe(false);
    expect(shouldPlayAnim({ hasDom: true, enabled: true, reducedMotion: false, search: '?path=sect' })).toBe(true);
  });

  it('动效开关偏好可读写，存储异常时回退为开启', () => {
    const storage = memoryStorage();
    expect(readAnimPref(storage)).toBe(true);
    writeAnimPref(storage, false);
    expect(storage.getItem(ANIM_SETTING_KEY)).toBe('0');
    expect(readAnimPref(storage)).toBe(false);
    writeAnimPref(storage, true);
    expect(readAnimPref(storage)).toBe(true);

    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
    };
    expect(readAnimPref(broken)).toBe(true);
    expect(readAnimPref(null)).toBe(true);
  });

  it('时长钳制在 0..上限之间，非法值归零', () => {
    expect(clampDuration(1450)).toBe(1450);
    expect(clampDuration(99999)).toBe(MAX_ANIM_MS);
    expect(clampDuration(-5)).toBe(0);
    expect(clampDuration(Number.NaN)).toBe(0);
    expect(clampDuration(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('缓动函数端点正确且单调递增', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    let previous = 0;
    for (let i = 1; i <= 10; i++) {
      const value = easeInOutCubic(i / 10);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
    expect(segment(0.5, 0.5, 1)).toBe(0);
    expect(segment(2, 0, 1)).toBe(1);
    expect(segment(0.25, 0, 0.5)).toBeCloseTo(0.5);
  });

  it('动效强度偏好默认完整，可切换简约并持久化，异常时回退完整', () => {
    const storage = memoryStorage();
    expect(readIntensityPref(storage)).toBe('full');
    writeIntensityPref(storage, 'lite');
    expect(storage.getItem(ANIM_INTENSITY_KEY)).toBe('lite');
    expect(readIntensityPref(storage)).toBe('lite');
    writeIntensityPref(storage, 'full');
    expect(readIntensityPref(storage)).toBe('full');

    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(readIntensityPref(broken)).toBe('full');
    expect(() => writeIntensityPref(broken, 'lite')).not.toThrow();
    expect(readIntensityPref(null)).toBe('full');
    expect(() => writeIntensityPref(null, 'lite')).not.toThrow();
  });

  it('简约强度按比例缩短时长且不超出上限，0 时长保持立即完成', () => {
    expect(scaleAnimDuration(1000, 'full')).toBe(1000);
    expect(scaleAnimDuration(1000, 'lite')).toBe(600);
    expect(scaleAnimDuration(99999, 'full')).toBe(MAX_ANIM_MS);
    expect(scaleAnimDuration(99999, 'lite')).toBe(Math.round(MAX_ANIM_MS * 0.6));
    expect(scaleAnimDuration(0, 'lite')).toBe(0);
    expect(scaleAnimDuration(1, 'lite')).toBe(1);
    expect(scaleAnimDuration(Number.NaN, 'lite')).toBe(0);
  });

  it('Task 5 新增动效时长均在上限内，简约模式短于完整模式', () => {
    const durations = {
      conflict: CONFLICT_ANIM_MS,
      breakthrough: BREAKTHROUGH_ANIM_MS,
      acquire: ACQUIRE_ANIM_MS,
      chapter: CHAPTER_ANIM_MS,
      travel: TRAVEL_ANIM_MS,
      alchemy: ALCHEMY_ANIM_MS,
      forge: FORGE_ANIM_MS,
      generic: GENERIC_ANIM_MS,
    };
    for (const duration of Object.values(durations)) {
      expect(duration).toBeGreaterThan(0);
      expect(duration).toBeLessThanOrEqual(MAX_ANIM_MS);
      expect(scaleAnimDuration(duration, 'lite')).toBeLessThan(duration);
    }
  });
});

describe('动画队列（AnimationQueue）', () => {
  it('关闭动效时立即以跳过完成，且不触发任何绘制', async () => {
    const clock = new ManualClock();
    let started = 0;
    let drew = 0;
    const queue = new AnimationQueue(clock, () => false);
    const skipped = await queue.play({
      duration: 1000,
      onStart: () => {
        started += 1;
      },
      draw: () => {
        drew += 1;
      },
    });
    expect(skipped).toBe(true);
    expect(started).toBe(0);
    expect(drew).toBe(0);
    expect(queue.active).toBe(false);
  });

  it('按帧推进到结束，返回未跳过并清理活动状态', async () => {
    const clock = new ManualClock();
    const progress: number[] = [];
    const events: string[] = [];
    const queue = new AnimationQueue(clock, () => true);
    const done = queue.play({
      duration: 100,
      onStart: () => events.push('start'),
      draw: (value) => progress.push(value),
      onEnd: (skipped) => events.push(`end:${skipped}`),
    });
    expect(queue.active).toBe(true);
    clock.advance(50);
    clock.advance(50);
    await expect(done).resolves.toBe(false);
    expect(events).toEqual(['start', 'end:false']);
    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(1);
    expect(queue.active).toBe(false);
  });

  it('时长超出上限时按 MAX_ANIM_MS 收尾', async () => {
    const clock = new ManualClock();
    let endAt = -1;
    const queue = new AnimationQueue(clock, () => true);
    const done = queue.play({
      duration: 999_999,
      onEnd: () => {
        endAt = clock.time;
      },
    });
    for (let i = 0; i < 40 && queue.active; i++) clock.advance(100);
    await expect(done).resolves.toBe(false);
    expect(endAt).toBe(MAX_ANIM_MS);
  });

  it('跳过当前动画后自动播放下一段，且跳过不计为正常结束', async () => {
    const clock = new ManualClock();
    const events: string[] = [];
    const queue = new AnimationQueue(clock, () => true);
    const first = queue.play({
      duration: 500,
      onStart: () => events.push('a:start'),
      onEnd: (skipped) => events.push(`a:end:${skipped}`),
    });
    const second = queue.play({
      duration: 200,
      onStart: () => events.push('b:start'),
      onEnd: (skipped) => events.push(`b:end:${skipped}`),
    });
    expect(queue.pendingCount).toBe(1);
    expect(queue.skip()).toBe(true);
    await expect(first).resolves.toBe(true);
    expect(events).toEqual(['a:start', 'a:end:true', 'b:start']);
    clock.advance(200);
    await expect(second).resolves.toBe(false);
    expect(events.at(-1)).toBe('b:end:false');
    expect(queue.skip()).toBe(false);
  });

  it('skipAll 同时结束当前与排队动画，排队的任务不启动', async () => {
    const clock = new ManualClock();
    const events: string[] = [];
    const queue = new AnimationQueue(clock, () => true);
    const first = queue.play({
      duration: 500,
      onStart: () => events.push('a:start'),
      onEnd: (skipped) => events.push(`a:end:${skipped}`),
    });
    const second = queue.play({
      duration: 500,
      onStart: () => events.push('b:start'),
      onEnd: (skipped) => events.push(`b:end:${skipped}`),
    });
    queue.skipAll();
    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(true);
    expect(events).toEqual(['a:start', 'a:end:true']);
    expect(queue.active).toBe(false);
    expect(queue.pendingCount).toBe(0);
  });

  it('rAF 停摆时硬上限计时器仍会强制收尾', async () => {
    const clock = new ManualClock();
    let ended = false;
    const queue = new AnimationQueue(clock, () => true);
    const done = queue.play({
      duration: 100,
      onEnd: () => {
        ended = true;
      },
    });
    // 不触发任何 rAF，只让时间走过硬上限
    for (let i = 0; i < 6; i++) clock.advanceWithoutFrames(100);
    await expect(done).resolves.toBe(true);
    expect(ended).toBe(true);
    expect(queue.active).toBe(false);
  });
});
