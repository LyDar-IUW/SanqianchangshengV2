/**
 * 音频设置的纯逻辑层（无 DOM / 无 Web Audio 依赖）：
 * 静音与音量分组读写、分图 BGM 曲目表与环境音配置、曲目按氛围取音型。
 * 实际发声在 `audio.ts`，测试只依赖本文件。
 */

export type AudioGroup = 'music' | 'ambience' | 'sfx';
export const AUDIO_GROUPS: readonly AudioGroup[] = ['music', 'ambience', 'sfx'];
export const AUDIO_GROUP_LABEL: Record<AudioGroup, string> = {
  music: '配乐',
  ambience: '环境',
  sfx: '音效',
};

export const MUTE_KEY = 'sanqian-changsheng/muted';
export const AUDIO_VOLUME_KEY = 'sanqian-changsheng/volumes';

export interface VolumeSettings {
  music: number;
  ambience: number;
  sfx: number;
}

export const DEFAULT_VOLUMES: VolumeSettings = { music: 0.55, ambience: 0.5, sfx: 0.85 };

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, Math.round(value * 100) / 100));
}

export function readMuted(storage: Pick<Storage, 'getItem'> | null | undefined): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeMuted(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  muted: boolean,
): void {
  if (!storage) return;
  try {
    storage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // 隐私模式下忽略持久化失败
  }
}

export function readVolumes(storage: Pick<Storage, 'getItem'> | null | undefined): VolumeSettings {
  if (!storage) return { ...DEFAULT_VOLUMES };
  let raw: string | null = null;
  try {
    raw = storage.getItem(AUDIO_VOLUME_KEY);
  } catch {
    return { ...DEFAULT_VOLUMES };
  }
  if (!raw) return { ...DEFAULT_VOLUMES };
  try {
    const parsed = JSON.parse(raw) as Partial<Record<AudioGroup, unknown>>;
    return {
      music: typeof parsed.music === 'number' ? clampVolume(parsed.music) : DEFAULT_VOLUMES.music,
      ambience:
        typeof parsed.ambience === 'number' ? clampVolume(parsed.ambience) : DEFAULT_VOLUMES.ambience,
      sfx: typeof parsed.sfx === 'number' ? clampVolume(parsed.sfx) : DEFAULT_VOLUMES.sfx,
    };
  } catch {
    return { ...DEFAULT_VOLUMES };
  }
}

export function writeVolumes(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  volumes: VolumeSettings,
): void {
  if (!storage) return;
  try {
    storage.setItem(AUDIO_VOLUME_KEY, JSON.stringify(volumes));
  } catch {
    // 隐私模式下忽略持久化失败
  }
}

export function volumePercent(value: number): string {
  return `${Math.round(clampVolume(value) * 100)}%`;
}

export function stepVolume(value: number, delta: number): number {
  return clampVolume(value + delta);
}

/* ------------------------------------------------------------------ */
/* 分图 BGM 与环境音                                                     */
/* ------------------------------------------------------------------ */

export type AmbienceKind = 'wind' | 'sand' | 'water' | 'star';

export interface AmbienceProfile {
  kind: AmbienceKind;
  /** 噪声低通滤波中心频率（Hz） */
  filterHz: number;
  filterQ: number;
  /** 环境音相对强度 0..1 */
  gain: number;
  /** 阵风起伏 LFO 频率（Hz） */
  lfoHz: number;
}

const AMBIENCE: Record<AmbienceKind, AmbienceProfile> = {
  wind: { kind: 'wind', filterHz: 480, filterQ: 0.7, gain: 1, lfoHz: 0.11 },
  sand: { kind: 'sand', filterHz: 820, filterQ: 0.9, gain: 1.1, lfoHz: 0.17 },
  water: { kind: 'water', filterHz: 1180, filterQ: 1.2, gain: 0.9, lfoHz: 0.22 },
  star: { kind: 'star', filterHz: 260, filterQ: 1.8, gain: 0.9, lfoHz: 0.06 },
};

export function ambienceProfile(kind: AmbienceKind): AmbienceProfile {
  return AMBIENCE[kind];
}

/** 五声音阶倍率（宫商角徵羽+高八度宫） */
export const PENTATONIC: readonly number[] = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2];

export interface BgmTheme {
  id: string;
  /** 主音频率（Hz） */
  root: number;
  /** 音阶倍率表 */
  scale: readonly number[];
  /** 平缓时每拍毫秒数 */
  beatMs: number;
  /** 平缓时音型，下标为音阶序号，-1 为休止 */
  pattern: readonly number[];
  wave: OscillatorType;
  /** 音符相对音量 0..1 */
  gain: number;
  ambience: AmbienceProfile;
  /** 冲突时的紧张音型（更密、下行） */
  tensionPattern: readonly number[];
  tensionBeatMs: number;
}

const THEMES: Record<string, BgmTheme> = {
  lingshan: {
    id: 'lingshan',
    root: 220,
    scale: PENTATONIC,
    beatMs: 620,
    pattern: [0, 1, 2, 3, 2, 1, 2, -1, 3, 4, 3, 2, 1, -1, 0, -1],
    wave: 'triangle',
    gain: 0.07,
    ambience: ambienceProfile('wind'),
    tensionPattern: [0, -1, 1, 0, 2, 1, -1, 2, 0, -1, 1, 2, 3, 2, 1, 0],
    tensionBeatMs: 380,
  },
  lingshan_shijia: {
    id: 'lingshan_shijia',
    root: 196,
    scale: PENTATONIC,
    beatMs: 680,
    pattern: [0, 2, 3, 2, 1, -1, 0, 1, 2, 3, 4, 3, 2, -1, 1, -1],
    wave: 'sine',
    gain: 0.075,
    ambience: ambienceProfile('wind'),
    tensionPattern: [1, -1, 2, 1, 3, 2, -1, 0, 1, -1, 0, 1, 2, 1, 0, -1],
    tensionBeatMs: 400,
  },
  renjian: {
    id: 'renjian',
    root: 262,
    scale: PENTATONIC,
    beatMs: 540,
    pattern: [0, 1, 2, -1, 3, 2, 1, -1, 2, 3, 4, 3, 2, 1, 0, -1],
    wave: 'triangle',
    gain: 0.065,
    ambience: ambienceProfile('wind'),
    tensionPattern: [2, 1, -1, 2, 3, 2, 1, 0, -1, 1, 2, 1, 0, -1, 1, 0],
    tensionBeatMs: 340,
  },
  huangyuan: {
    id: 'huangyuan',
    root: 165,
    scale: PENTATONIC,
    beatMs: 740,
    pattern: [0, -1, -1, 2, -1, 1, -1, -1, 3, -1, 2, 1, -1, -1, 0, -1],
    wave: 'sine',
    gain: 0.075,
    ambience: ambienceProfile('sand'),
    tensionPattern: [0, -1, 1, 0, -1, 2, -1, 1, 0, -1, 3, 2, 1, -1, 0, 1],
    tensionBeatMs: 420,
  },
  cangming: {
    id: 'cangming',
    root: 294,
    scale: PENTATONIC,
    beatMs: 580,
    pattern: [0, 2, 4, 3, 2, -1, 1, 2, 3, 4, 5, 4, 3, 2, -1, -1],
    wave: 'sine',
    gain: 0.065,
    ambience: ambienceProfile('water'),
    tensionPattern: [0, 1, 2, 1, -1, 3, 2, 1, 0, -1, 2, 1, 0, 1, 2, -1],
    tensionBeatMs: 380,
  },
  xingxu: {
    id: 'xingxu',
    root: 131,
    scale: PENTATONIC,
    beatMs: 820,
    pattern: [0, -1, 2, -1, -1, 3, -1, 1, -1, 4, -1, 2, -1, 0, -1, -1],
    wave: 'sine',
    gain: 0.085,
    ambience: ambienceProfile('star'),
    tensionPattern: [0, -1, 1, -1, 2, -1, 1, 0, -1, 3, 2, -1, 1, 0, -1, 1],
    tensionBeatMs: 460,
  },
};

const FALLBACK_THEME: BgmTheme = {
  id: 'default',
  root: 220,
  scale: PENTATONIC,
  beatMs: 640,
  pattern: [0, 1, 2, 1, 0, -1, 2, 3, 2, 1, 0, -1, 1, 2, 1, -1],
  wave: 'sine',
  gain: 0.07,
  ambience: ambienceProfile('wind'),
  tensionPattern: [0, -1, 1, 0, 2, 1, -1, 2, 0, -1, 1, 2, 1, 0, -1, 1],
  tensionBeatMs: 400,
};

/** 场景 id：地图 id（如 lingshan），秘境用 `${realmId}:sub` */
export function bgmThemeFor(sceneId: string): BgmTheme {
  const [base] = sceneId.split(':');
  const theme = (base ? THEMES[base] : undefined) ?? FALLBACK_THEME;
  if (sceneId.endsWith(':sub')) {
    /** 秘境：音型倒序、节奏放缓、水气更重 */
    return {
      ...theme,
      id: `${theme.id}:sub`,
      beatMs: Math.round(theme.beatMs * 1.15),
      pattern: [...theme.pattern].reverse(),
      wave: 'sine',
      gain: theme.gain * 0.85,
      ambience: ambienceProfile('water'),
    };
  }
  return theme;
}

export type AudioMood = 'calm' | 'conflict';

/** 按当前氛围取音型与每拍时长：冲突时切紧张音型 */
export function bgmPatternFor(
  theme: BgmTheme,
  mood: AudioMood,
): { pattern: readonly number[]; beatMs: number } {
  if (mood === 'conflict') {
    return { pattern: theme.tensionPattern, beatMs: theme.tensionBeatMs };
  }
  return { pattern: theme.pattern, beatMs: theme.beatMs };
}

/** 场景 id 解析：在地图内用地图 id，秘境用 `${realmId}:sub` */
export function sceneIdFor(realmId: string, inSubmap: boolean): string {
  return inSubmap ? `${realmId}:sub` : realmId;
}
