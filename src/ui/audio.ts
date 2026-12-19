/**
 * 音效：全部用 Web Audio 实时合成，不加载任何音频文件。
 * 浏览器要求用户交互后才能发声，因此首次点击时才创建音频上下文。
 */

export type SoundId =
  | 'tap'
  | 'action'
  | 'event'
  | 'success'
  | 'failure'
  | 'breakthrough'
  | 'harvest'
  | 'notice'
  | 'death';

const MUTE_KEY = 'sanqian-changsheng/muted';

interface Tone {
  freq: number;
  /** 相对起点的延迟（秒） */
  delay?: number;
  duration: number;
  type?: OscillatorType;
  gain?: number;
  /** 终点频率，用于滑音 */
  glideTo?: number;
}

const SOUNDS: Record<SoundId, Tone[]> = {
  tap: [{ freq: 660, duration: 0.06, type: 'sine', gain: 0.12 }],
  action: [
    { freq: 440, duration: 0.12, type: 'triangle', gain: 0.16 },
    { freq: 554, delay: 0.07, duration: 0.14, type: 'triangle', gain: 0.14 },
  ],
  event: [
    { freq: 880, duration: 0.6, type: 'sine', gain: 0.14 },
    { freq: 1320, delay: 0.02, duration: 0.5, type: 'sine', gain: 0.08 },
  ],
  success: [
    { freq: 523, duration: 0.16, type: 'triangle', gain: 0.16 },
    { freq: 659, delay: 0.1, duration: 0.16, type: 'triangle', gain: 0.16 },
    { freq: 784, delay: 0.2, duration: 0.3, type: 'triangle', gain: 0.18 },
  ],
  failure: [
    { freq: 392, duration: 0.2, type: 'sawtooth', gain: 0.1 },
    { freq: 294, delay: 0.16, duration: 0.35, type: 'sawtooth', gain: 0.1 },
  ],
  breakthrough: [
    { freq: 220, duration: 0.9, type: 'sine', gain: 0.18, glideTo: 880 },
    { freq: 660, delay: 0.5, duration: 0.7, type: 'triangle', gain: 0.12 },
    { freq: 990, delay: 0.7, duration: 0.9, type: 'sine', gain: 0.1 },
  ],
  harvest: [
    { freq: 587, duration: 0.1, type: 'sine', gain: 0.14 },
    { freq: 784, delay: 0.08, duration: 0.16, type: 'sine', gain: 0.12 },
  ],
  notice: [{ freq: 740, duration: 0.25, type: 'sine', gain: 0.1 }],
  death: [
    { freq: 196, duration: 1.2, type: 'sine', gain: 0.2, glideTo: 82 },
    { freq: 147, delay: 0.2, duration: 1.4, type: 'triangle', gain: 0.12, glideTo: 73 },
  ],
};

class AudioEngine {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private ambienceNodes: AudioNode[] = [];
  private muted: boolean;

  constructor() {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(MUTE_KEY);
    } catch {
      stored = null;
    }
    this.muted = stored === '1';
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch {
      // 隐私模式下无法写入，忽略
    }
    if (this.master) this.master.gain.value = muted ? 0 : 0.6;
  }

  /** 首次用户交互后调用，创建并恢复音频上下文 */
  unlock(): void {
    if (this.context) {
      this.resumeIfNeeded();
      return;
    }

    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;

    try {
      this.context = new Ctor();
    } catch {
      return;
    }

    this.master = this.context.createGain();
    this.master.gain.value = this.muted ? 0 : 0.6;
    this.master.connect(this.context.destination);
    this.startAmbience();
    /** 部分安卓 WebView 在首次交互里创建仍是 suspended，需要手动恢复 */
    this.resumeIfNeeded();
  }

  private resumeIfNeeded(): void {
    if (!this.context) return;
    if (this.context.state === 'suspended') {
      try {
        void this.context.resume();
      } catch {
        // 恢复失败时等下一次用户交互重试
      }
    }
  }

  play(id: SoundId): void {
    if (this.muted || !this.context || !this.master) return;
    this.resumeIfNeeded();

    const now = this.context.currentTime;
    for (const tone of SOUNDS[id]) {
      const start = now + (tone.delay ?? 0);
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();

      osc.type = tone.type ?? 'sine';
      osc.frequency.setValueAtTime(tone.freq, start);
      if (tone.glideTo) osc.frequency.exponentialRampToValueAtTime(tone.glideTo, start + tone.duration);

      const peak = tone.gain ?? 0.12;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + tone.duration);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(start);
      osc.stop(start + tone.duration + 0.02);
    }
  }

  /** 背景氛围：低频持续音加缓慢起伏，不抢戏 */
  private startAmbience(): void {
    if (!this.context || !this.master || this.ambienceNodes.length > 0) return;

    const drone = this.context.createOscillator();
    const fifth = this.context.createOscillator();
    const droneGain = this.context.createGain();
    const lfo = this.context.createOscillator();
    const lfoGain = this.context.createGain();

    drone.type = 'sine';
    drone.frequency.value = 55;
    fifth.type = 'sine';
    fifth.frequency.value = 82.5;

    droneGain.gain.value = 0.05;
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 0.025;

    lfo.connect(lfoGain);
    lfoGain.connect(droneGain.gain);
    drone.connect(droneGain);
    fifth.connect(droneGain);
    droneGain.connect(this.master);

    drone.start();
    fifth.start();
    lfo.start();

    this.ambienceNodes.push(drone, fifth, droneGain, lfo, lfoGain);
  }
}

export const audio = new AudioEngine();
