import { describe, expect, it } from 'vitest';
import {
  AUDIO_GROUPS,
  AUDIO_GROUP_LABEL,
  AUDIO_VOLUME_KEY,
  AUDIO_VOLUME_VERSION,
  DEFAULT_VOLUMES,
  MUTE_KEY,
  PENTATONIC,
  ambienceProfile,
  bgmPatternFor,
  bgmThemeFor,
  clampVolume,
  readMuted,
  readVolumes,
  sceneIdFor,
  stepVolume,
  volumePercent,
  writeMuted,
  writeVolumes,
  type VolumeSettings,
} from '../src/ui/audio-core';

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe('音频设置纯逻辑（audio-core）', () => {
  it('音量限制在 0..1，非法数值归零', () => {
    expect(clampVolume(0.42)).toBe(0.42);
    expect(clampVolume(-1)).toBe(0);
    expect(clampVolume(2)).toBe(1);
    expect(clampVolume(0.567)).toBe(0.57);
    expect(clampVolume(Number.NaN)).toBe(0);
    expect(clampVolume(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('静音偏好默认关闭，可读写；存储异常时回退', () => {
    const storage = memoryStorage();
    expect(readMuted(storage)).toBe(false);
    writeMuted(storage, true);
    expect(storage.getItem(MUTE_KEY)).toBe('1');
    expect(readMuted(storage)).toBe(true);
    writeMuted(storage, false);
    expect(readMuted(storage)).toBe(false);

    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(readMuted(broken)).toBe(false);
    expect(() => writeMuted(broken, true)).not.toThrow();
    expect(readMuted(null)).toBe(false);
    expect(() => writeMuted(null, true)).not.toThrow();
  });

  it('音量分组默认值、持久化往返与异常回退', () => {
    expect(AUDIO_GROUPS).toEqual(['music', 'ambience', 'sfx']);
    expect(AUDIO_GROUP_LABEL.music).toBe('配乐');
    expect(readVolumes(null)).toEqual(DEFAULT_VOLUMES);

    const storage = memoryStorage();
    expect(readVolumes(storage)).toEqual(DEFAULT_VOLUMES);

    const custom: VolumeSettings = { music: 0.3, ambience: 0.4, sfx: 1 };
    writeVolumes(storage, custom);
    expect(JSON.parse(storage.getItem(AUDIO_VOLUME_KEY) ?? '{}')).toEqual({
      version: AUDIO_VOLUME_VERSION,
      ...custom,
    });
    expect(readVolumes(storage)).toEqual(custom);

    /** 缺字段与越界值按字段回退/钳制 */
    storage.setItem(AUDIO_VOLUME_KEY, JSON.stringify({ music: 5, sfx: -2 }));
    expect(readVolumes(storage)).toEqual({
      music: 1,
      ambience: DEFAULT_VOLUMES.ambience,
      sfx: 0,
    });

    storage.setItem(AUDIO_VOLUME_KEY, '{broken');
    expect(readVolumes(storage)).toEqual(DEFAULT_VOLUMES);

    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(readVolumes(broken)).toEqual(DEFAULT_VOLUMES);
    expect(() => writeVolumes(broken, custom)).not.toThrow();
  });

  it('百分比显示与步进钳制', () => {
    expect(volumePercent(0)).toBe('0%');
    expect(volumePercent(0.55)).toBe('55%');
    expect(volumePercent(2)).toBe('100%');
    expect(stepVolume(0.5, 0.1)).toBe(0.6);
    expect(stepVolume(0.95, 0.1)).toBe(1);
    expect(stepVolume(0.05, -0.1)).toBe(0);
  });

  it('HF-4：默认音量整体调高，旧版记忆值按相对比例迁移且不丢玩家偏好', () => {
    expect(DEFAULT_VOLUMES).toEqual({ music: 0.8, ambience: 0.75, sfx: 1 });
    expect(AUDIO_VOLUME_VERSION).toBe(2);

    const storage = memoryStorage();
    /** 旧版默认值原样迁移到新默认值 */
    storage.setItem(
      AUDIO_VOLUME_KEY,
      JSON.stringify({ music: 0.55, ambience: 0.5, sfx: 0.85 }),
    );
    expect(readVolumes(storage)).toEqual(DEFAULT_VOLUMES);

    /** 玩家调低过的旧值按同一比例放大，0 仍为 0，上限钳到 1 */
    storage.setItem(AUDIO_VOLUME_KEY, JSON.stringify({ music: 0.275, ambience: 0, sfx: 0.5 }));
    expect(readVolumes(storage)).toEqual({ music: 0.4, ambience: 0, sfx: 0.59 });

    /** 已写入新版本号的值不再二次放大 */
    writeVolumes(storage, { music: 0.4, ambience: 0, sfx: 0.59 });
    expect(readVolumes(storage)).toEqual({ music: 0.4, ambience: 0, sfx: 0.59 });
  });
});

describe('分图 BGM 与环境音配置（audio-core）', () => {
  it('六张地图各对应独立曲目，未知地图回退默认曲目', () => {
    const maps = ['lingshan', 'lingshan_shijia', 'renjian', 'huangyuan', 'cangming', 'xingxu'];
    const themes = maps.map((id) => bgmThemeFor(id));
    expect(new Set(themes.map((theme) => theme.id)).size).toBe(maps.length);
    for (const theme of themes) {
      expect(theme.scale).toEqual(PENTATONIC);
      expect(theme.beatMs).toBeGreaterThan(0);
      expect(theme.gain).toBeGreaterThanOrEqual(0.13);
      expect(theme.pattern.length).toBeGreaterThan(0);
      expect(theme.tensionPattern.length).toBeGreaterThan(0);
      expect(theme.tensionBeatMs).toBeLessThan(theme.beatMs);
    }
    expect(bgmThemeFor('unknown_map').id).toBe('default');
    expect(bgmThemeFor('').id).toBe('default');
  });

  it('秘境曲目沿用所在地图主音，音型倒序、节奏放缓、水气更重', () => {
    const base = bgmThemeFor('huangyuan');
    const sub = bgmThemeFor(sceneIdFor('huangyuan', true));
    expect(sceneIdFor('huangyuan', false)).toBe('huangyuan');
    expect(sceneIdFor('huangyuan', true)).toBe('huangyuan:sub');
    expect(sub.id).toBe('huangyuan:sub');
    expect(sub.root).toBe(base.root);
    expect(sub.pattern).toEqual([...base.pattern].reverse());
    expect(sub.beatMs).toBeGreaterThan(base.beatMs);
    expect(sub.ambience.kind).toBe('water');
    expect(sub.gain).toBeLessThan(base.gain);
  });

  it('曲目音型下标不越界，平缓与冲突音型均含可发音符', () => {
    for (const id of ['lingshan', 'lingshan_shijia', 'renjian', 'huangyuan', 'cangming', 'xingxu', 'unknown']) {
      const theme = bgmThemeFor(id);
      for (const mood of ['calm', 'conflict'] as const) {
        const { pattern, beatMs } = bgmPatternFor(theme, mood);
        expect(beatMs).toBeGreaterThan(0);
        expect(pattern.some((index) => index >= 0)).toBe(true);
        for (const index of pattern) {
          expect(index).toBeGreaterThanOrEqual(-1);
          expect(index).toBeLessThan(theme.scale.length);
        }
      }
    }
  });

  it('冲突氛围切换为紧张音型与更快的节拍', () => {
    const theme = bgmThemeFor('lingshan');
    const calm = bgmPatternFor(theme, 'calm');
    const conflict = bgmPatternFor(theme, 'conflict');
    expect(calm.pattern).toBe(theme.pattern);
    expect(calm.beatMs).toBe(theme.beatMs);
    expect(conflict.pattern).toBe(theme.tensionPattern);
    expect(conflict.beatMs).toBe(theme.tensionBeatMs);
    expect(conflict.beatMs).toBeLessThan(calm.beatMs);
  });

  it('环境音档案包含滤波、增益与起伏参数', () => {
    for (const kind of ['wind', 'sand', 'water', 'star'] as const) {
      const profile = ambienceProfile(kind);
      expect(profile.kind).toBe(kind);
      expect(profile.filterHz).toBeGreaterThan(0);
      expect(profile.filterQ).toBeGreaterThan(0);
      expect(profile.gain).toBeGreaterThan(0);
      expect(profile.lfoHz).toBeGreaterThan(0);
    }
  });
});
