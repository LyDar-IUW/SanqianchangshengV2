/**
 * 音频：全部用 Web Audio 实时合成，不加载任何音频文件。
 * 浏览器要求用户交互后才能发声，因此首次点击时才创建音频上下文。
 * 音量分为配乐 / 环境 / 音效三组（互不干扰），另有总静音开关；设置全部持久化。
 * 纯逻辑（读写设置、分图曲目表）在 `audio-core.ts`。
 */

import {
  bgmPatternFor,
  bgmThemeFor,
  readMuted,
  readVolumes,
  writeMuted,
  writeVolumes,
  type AudioGroup,
  type AudioMood,
  type BgmTheme,
  type VolumeSettings,
} from './audio-core';

export type SoundId =
  | 'tap'
  | 'action'
  | 'event'
  | 'success'
  | 'failure'
  | 'breakthrough'
  | 'breakthrough-fail'
  | 'harvest'
  | 'notice'
  | 'death'
  | 'travel'
  | 'alchemy'
  | 'forge'
  | 'strike'
  | 'hit'
  | 'victory'
  | 'retreat'
  | 'reforge'
  | 'acquire'
  | 'chapter';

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
  'breakthrough-fail': [
    { freq: 220, duration: 0.3, type: 'sawtooth', gain: 0.12, glideTo: 110 },
    { freq: 147, delay: 0.2, duration: 0.6, type: 'sine', gain: 0.12, glideTo: 82 },
    { freq: 98, delay: 0.4, duration: 0.8, type: 'triangle', gain: 0.1 },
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
  travel: [{ freq: 330, duration: 0.28, type: 'sine', gain: 0.09, glideTo: 440 }],
  alchemy: [
    { freq: 196, duration: 0.32, type: 'sine', gain: 0.12 },
    { freq: 294, delay: 0.12, duration: 0.26, type: 'triangle', gain: 0.1 },
    { freq: 392, delay: 0.26, duration: 0.32, type: 'sine', gain: 0.1 },
    { freq: 523, delay: 0.42, duration: 0.36, type: 'triangle', gain: 0.09 },
  ],
  forge: [
    { freq: 1046, duration: 0.08, type: 'square', gain: 0.07 },
    { freq: 1568, delay: 0.02, duration: 0.1, type: 'triangle', gain: 0.08 },
    { freq: 784, delay: 0.1, duration: 0.16, type: 'sawtooth', gain: 0.05 },
  ],
  strike: [
    { freq: 880, duration: 0.12, type: 'sawtooth', gain: 0.12, glideTo: 220 },
    { freq: 440, delay: 0.02, duration: 0.16, type: 'triangle', gain: 0.1 },
  ],
  hit: [
    { freq: 120, duration: 0.18, type: 'square', gain: 0.14, glideTo: 60 },
    { freq: 90, delay: 0.02, duration: 0.22, type: 'sine', gain: 0.12 },
  ],
  victory: [
    { freq: 523, duration: 0.14, type: 'triangle', gain: 0.16 },
    { freq: 659, delay: 0.1, duration: 0.14, type: 'triangle', gain: 0.15 },
    { freq: 784, delay: 0.2, duration: 0.16, type: 'triangle', gain: 0.16 },
    { freq: 1046, delay: 0.3, duration: 0.4, type: 'sine', gain: 0.14 },
  ],
  retreat: [
    { freq: 523, duration: 0.12, type: 'sine', gain: 0.1, glideTo: 392 },
    { freq: 392, delay: 0.12, duration: 0.2, type: 'sine', gain: 0.09, glideTo: 294 },
  ],
  reforge: [
    { freq: 1318, duration: 0.08, type: 'square', gain: 0.06 },
    { freq: 988, delay: 0.06, duration: 0.18, type: 'triangle', gain: 0.11 },
    { freq: 1318, delay: 0.2, duration: 0.3, type: 'sine', gain: 0.1 },
  ],
  acquire: [
    { freq: 784, duration: 0.08, type: 'sine', gain: 0.12 },
    { freq: 1046, delay: 0.06, duration: 0.12, type: 'sine', gain: 0.1 },
    { freq: 1318, delay: 0.13, duration: 0.22, type: 'triangle', gain: 0.09 },
  ],
  chapter: [
    { freq: 130, duration: 0.9, type: 'sine', gain: 0.16 },
    { freq: 196, delay: 0.05, duration: 1.1, type: 'sine', gain: 0.1 },
    { freq: 523, delay: 0.25, duration: 0.5, type: 'triangle', gain: 0.08 },
    { freq: 784, delay: 0.4, duration: 0.7, type: 'sine', gain: 0.07 },
  ],
};

type BusName = 'master' | AudioGroup;

function safeStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

class AudioEngine {
  private context: AudioContext | null = null;
  private buses: Record<BusName, GainNode> | null = null;
  private muted: boolean;
  private volumes: VolumeSettings;
  private sceneId = '';
  private mood: AudioMood = 'calm';
  private theme: BgmTheme | null = null;
  private musicTimer: number | null = null;
  /** 切后台 / 锁屏 / 退出时挂起，期间不再调度配乐，也不响应播放 */
  private paused = false;
  private patternStep = 0;
  private played: Partial<Record<SoundId, number>> = {};
  private ambienceNodes: {
    source: AudioBufferSourceNode;
    filter: BiquadFilterNode;
    gain: GainNode;
    lfo: OscillatorNode;
    lfoGain: GainNode;
  } | null = null;

  constructor() {
    const storage = safeStorage();
    this.muted = readMuted(storage);
    this.volumes = readVolumes(storage);
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    writeMuted(safeStorage(), muted);
    this.applyGains();
    if (!muted && !this.paused && this.context && this.musicTimer === null) this.restartMusic();
  }

  getVolume(group: AudioGroup): number {
    return this.volumes[group];
  }

  getVolumes(): VolumeSettings {
    return { ...this.volumes };
  }

  setVolume(group: AudioGroup, value: number): void {
    const next = Math.min(1, Math.max(0, Math.round(value * 100) / 100));
    this.volumes = { ...this.volumes, [group]: next };
    writeVolumes(safeStorage(), this.volumes);
    this.applyGains();
  }

  /** 切换所在场景（地图 id，或 `${realmId}:sub`）：分图 BGM 与环境音同步切换 */
  setScene(sceneId: string): void {
    if (!sceneId || sceneId === this.sceneId) return;
    this.sceneId = sceneId;
    this.theme = bgmThemeFor(sceneId);
    this.patternStep = 0;
    if (this.context) {
      if (!this.paused) this.restartMusic();
      this.applyAmbience();
    }
  }

  /** 切换氛围：冲突时切紧张音型，平时回平缓音型 */
  setMood(mood: AudioMood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    if (this.context && !this.paused) this.restartMusic();
  }

  currentScene(): string {
    return this.sceneId;
  }

  currentMood(): AudioMood {
    return this.mood;
  }

  /** 首次用户交互后调用，创建并恢复音频上下文 */
  unlock(): void {
    if (this.context) {
      if (this.paused) return;
      this.resumeIfNeeded();
      if (this.musicTimer === null && this.theme) this.restartMusic();
      return;
    }

    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;

    try {
      this.context = new Ctor();
    } catch {
      return;
    }

    const ctx = this.context;
    const master = ctx.createGain();
    const music = ctx.createGain();
    const ambience = ctx.createGain();
    const sfx = ctx.createGain();
    music.connect(master);
    ambience.connect(master);
    sfx.connect(master);
    master.connect(ctx.destination);
    this.buses = { master, music, ambience, sfx };
    this.paused = false;
    this.applyGains(true);
    this.startAmbience();
    this.restartMusic();
    /** 部分安卓 WebView 在首次交互里创建仍是 suspended，需要手动恢复 */
    this.resumeIfNeeded();
  }

  /**
   * 切后台 / 锁屏 / 退出时暂停：停掉配乐计时并挂起音频上下文，
   * 防止安卓 WebView 在后台继续调度与播放音乐。
   */
  pause(): void {
    if (!this.context) return;
    this.paused = true;
    this.clearMusicTimer();
    try {
      const result = this.context.suspend();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      // 挂起失败时至少已停止配乐计时
    }
  }

  /** 回到前台时恢复：恢复音频上下文并重新开始配乐 */
  resume(): void {
    if (!this.context) return;
    this.paused = false;
    this.resumeIfNeeded();
    if (this.musicTimer === null && this.theme) {
      this.patternStep = 0;
      this.restartMusic();
    }
  }

  isPaused(): boolean {
    return this.paused;
  }

  private clearMusicTimer(): void {
    if (typeof window === 'undefined') return;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private applyGains(immediate = false): void {
    const buses = this.buses;
    const ctx = this.context;
    if (!buses || !ctx) return;
    const now = ctx.currentTime;
    const set = (param: AudioParam, value: number): void => {
      if (immediate) {
        param.value = value;
      } else {
        try {
          param.setTargetAtTime(value, now, 0.04);
        } catch {
          param.value = value;
        }
      }
    };
    /** HF-4：总增益由 0.6 提到 1.0，配合调高的分组默认值让音量明显可闻 */
    set(buses.master.gain, this.muted ? 0 : 1);
    set(buses.music.gain, this.volumes.music);
    set(buses.ambience.gain, this.volumes.ambience);
    set(buses.sfx.gain, this.volumes.sfx);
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
    this.played[id] = (this.played[id] ?? 0) + 1;
    if (this.muted || this.paused || !this.context || !this.buses) return;
    this.resumeIfNeeded();
    for (const tone of SOUNDS[id]) this.playTone(this.buses.sfx, tone);
  }

  private playTone(dest: AudioNode, tone: Tone): void {
    const ctx = this.context;
    if (!ctx) return;
    const now = ctx.currentTime;
    const start = now + (tone.delay ?? 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = tone.type ?? 'sine';
    osc.frequency.setValueAtTime(tone.freq, start);
    if (tone.glideTo) {
      osc.frequency.exponentialRampToValueAtTime(tone.glideTo, start + tone.duration);
    }

    const peak = tone.gain ?? 0.12;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + tone.duration);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(start);
    osc.stop(start + tone.duration + 0.02);
  }

  /** 背景配乐：按场景曲目表逐拍合成五声音阶旋律与低音铺底 */
  private restartMusic(): void {
    if (typeof window === 'undefined') return;
    this.clearMusicTimer();
    const theme = this.theme;
    if (!this.context || !this.buses || !theme || this.paused) return;
    const { beatMs } = bgmPatternFor(theme, this.mood);
    this.patternStep = 0;
    this.musicTimer = window.setInterval(() => this.stepMusic(), beatMs);
  }

  private stepMusic(): void {
    const theme = this.theme;
    const buses = this.buses;
    if (!theme || !buses || this.muted || this.paused || !this.context) return;
    const { pattern } = bgmPatternFor(theme, this.mood);
    const index = pattern[this.patternStep % pattern.length] ?? -1;
    if (index >= 0) {
      const ratio = theme.scale[index % theme.scale.length] ?? 1;
      const extraOctave = index >= theme.scale.length ? 2 : 1;
      this.playTone(buses.music, {
        freq: theme.root * ratio * extraOctave,
        duration: Math.min(1.4, (theme.beatMs / 1000) * 1.8),
        type: theme.wave,
        gain: theme.gain,
      });
    }
    /** 每八拍一次低音铺底 */
    if (this.patternStep % 8 === 0) {
      this.playTone(buses.music, {
        freq: theme.root / 2,
        duration: 2.4,
        type: 'sine',
        gain: theme.gain * 0.9,
      });
    }
    this.patternStep++;
  }

  /** 环境音：确定性噪声循环经低通滤波，慢速 LFO 制造阵风起伏 */
  private startAmbience(): void {
    const ctx = this.context;
    const buses = this.buses;
    if (!ctx || !buses || this.ambienceNodes) return;

    try {
      const length = Math.floor(ctx.sampleRate * 2);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let seed = 1234567;
      for (let i = 0; i < length; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        data[i] = (seed / 0xffffffff) * 2 - 1;
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 480;
      filter.Q.value = 0.7;

      const gain = ctx.createGain();
      gain.gain.value = 0.001;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.11;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.05;

      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(buses.ambience);
      source.start();
      lfo.start();

      this.ambienceNodes = { source, filter, gain, lfo, lfoGain };
      this.applyAmbience();
    } catch {
      // 环境音创建失败不影响音效
    }
  }

  private applyAmbience(): void {
    const ctx = this.context;
    const theme = this.theme;
    const nodes = this.ambienceNodes;
    if (!ctx || !theme || !nodes) return;
    const profile = theme.ambience;
    const now = ctx.currentTime;
    try {
      nodes.filter.frequency.setTargetAtTime(profile.filterHz, now, 0.4);
      nodes.filter.Q.setTargetAtTime(profile.filterQ, now, 0.4);
      nodes.gain.gain.setTargetAtTime(0.24 * profile.gain, now, 0.6);
      nodes.lfo.frequency.setTargetAtTime(profile.lfoHz, now, 0.4);
      nodes.lfoGain.gain.setTargetAtTime(0.12 * profile.gain, now, 0.6);
    } catch {
      // 忽略参数调节失败
    }
  }

  /** 调试与无头走查用的状态快照 */
  debugState(): {
    unlocked: boolean;
    contextState: string | null;
    muted: boolean;
    paused: boolean;
    volumes: VolumeSettings;
    scene: string;
    mood: AudioMood;
    theme: string | null;
    musicRunning: boolean;
    played: Partial<Record<SoundId, number>>;
  } {
    return {
      unlocked: this.context !== null,
      contextState: this.context?.state ?? null,
      muted: this.muted,
      paused: this.paused,
      volumes: { ...this.volumes },
      scene: this.sceneId,
      mood: this.mood,
      theme: this.theme?.id ?? null,
      musicRunning: this.musicTimer !== null,
      played: { ...this.played },
    };
  }
}

export const audio = new AudioEngine();
