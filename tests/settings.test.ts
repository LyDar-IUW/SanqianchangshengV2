import { describe, expect, it } from 'vitest';
import {
  SAVE_MAGIC,
  checksumOf,
  exportSave,
  formatSaveFileName,
  importSave,
} from '../src/core/save';
import { createInitialState } from '../src/core/state';
import { SCHEMA_VERSION } from '../src/core/version';
import {
  ANIM_INTENSITY_KEY,
  ANIM_SETTING_KEY,
  readAnimPref,
  readIntensityPref,
  writeAnimPref,
  writeIntensityPref,
} from '../src/ui/anim-core';
import {
  AUDIO_VOLUME_KEY,
  DEFAULT_VOLUMES,
  MUTE_KEY,
  readMuted,
  readVolumes,
  writeMuted,
  writeVolumes,
} from '../src/ui/audio-core';
import {
  FONT_SCALE_KEY,
  FONT_SCALE_LABEL,
  FONT_SCALE_PX,
  fontScalePx,
  isFontScale,
  readFontScale,
  writeFontScale,
} from '../src/ui/preferences';

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
}

function state() {
  return createInitialState({
    seed: 20261225,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: 'node_gate',
    knownNodes: ['node_market'],
    now: 0,
  });
}

function envelopeOf(version: number, payload: unknown): string {
  const text = JSON.stringify(payload);
  return JSON.stringify({ magic: SAVE_MAGIC, version, checksum: checksumOf(text), payload: text });
}

describe('Task 14 设置扩展：字号 / 可读性与既有设置持久化', () => {
  it('字号偏好读写：缺省标准、非法值回落标准、三档标签与根字号正确', () => {
    const storage = memoryStorage();
    expect(readFontScale(storage)).toBe('standard');
    expect(readFontScale(null)).toBe('standard');

    writeFontScale(storage, 'large');
    expect(storage.data.get(FONT_SCALE_KEY)).toBe('large');
    expect(readFontScale(storage)).toBe('large');

    writeFontScale(storage, 'xlarge');
    expect(readFontScale(storage)).toBe('xlarge');
    expect(fontScalePx('standard')).toBe(16);
    expect(fontScalePx('large')).toBe(17);
    expect(fontScalePx('xlarge')).toBe(18.5);
    expect(FONT_SCALE_LABEL).toEqual({ standard: '标准', large: '大', xlarge: '特大' });
    expect(FONT_SCALE_PX.xlarge).toBe(18.5);
    expect(isFontScale('large')).toBe(true);
    expect(isFontScale('huge')).toBe(false);

    storage.setItem(FONT_SCALE_KEY, 'bogus');
    expect(readFontScale(storage)).toBe('standard');
    storage.setItem(FONT_SCALE_KEY, '');
    expect(readFontScale(storage)).toBe('standard');
  });

  it('静音记忆、音量分组、动效开关/强度、字号各自独立持久化且互不覆盖', () => {
    const storage = memoryStorage();
    expect(readMuted(storage)).toBe(false);
    expect(readVolumes(storage)).toEqual(DEFAULT_VOLUMES);
    expect(readAnimPref(storage)).toBe(true);
    expect(readIntensityPref(storage)).toBe('full');
    expect(readFontScale(storage)).toBe('standard');

    writeMuted(storage, true);
    writeVolumes(storage, { music: 0.2, ambience: 0.3, sfx: 0.4 });
    writeAnimPref(storage, false);
    writeIntensityPref(storage, 'lite');
    writeFontScale(storage, 'xlarge');

    expect([...storage.data.keys()].sort()).toEqual(
      [ANIM_INTENSITY_KEY, ANIM_SETTING_KEY, AUDIO_VOLUME_KEY, FONT_SCALE_KEY, MUTE_KEY].sort(),
    );
    expect(readMuted(storage)).toBe(true);
    expect(readVolumes(storage)).toEqual({ music: 0.2, ambience: 0.3, sfx: 0.4 });
    expect(readAnimPref(storage)).toBe(false);
    expect(readIntensityPref(storage)).toBe('lite');
    expect(readFontScale(storage)).toBe('xlarge');

    /** 改一项不影响其余设置 */
    writeMuted(storage, false);
    expect(readMuted(storage)).toBe(false);
    expect(readVolumes(storage)).toEqual({ music: 0.2, ambience: 0.3, sfx: 0.4 });
    expect(readAnimPref(storage)).toBe(false);
    expect(readIntensityPref(storage)).toBe('lite');
    expect(readFontScale(storage)).toBe('xlarge');
    /** 空 / 坏存储回落默认值，不抛错 */
    expect(readMuted(null)).toBe(false);
    expect(readVolumes(null)).toEqual(DEFAULT_VOLUMES);
    expect(readIntensityPref(null)).toBe('full');
  });
});

describe('Task 14 存档导出 / 导入', () => {
  it('导出：生成带校验和的完整存档与稳定文件名，可被导入还原', () => {
    const current = state();
    const exported = exportSave(current, 1_700_000_000_000);
    expect(exported.fileName).toBe('sanqian-sect-20231114-2213.json');
    expect(formatSaveFileName('shijia', 1_700_000_000_000)).toBe('sanqian-shijia-20231114-2213.json');
    expect(exported.savedAt).toBe(1_700_000_000_000);

    const imported = importSave(exported.text);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.state).toEqual({ ...current, savedAt: 1_700_000_000_000 });
  });

  it('导入容忍 BOM / 首尾空白 / 换行包裹；非法文本给出明确失败原因', () => {
    const exported = exportSave(state(), 1_700_000_000_000);
    const wrapped = `\uFEFF\n  ${exported.text}  \n`;
    expect(importSave(wrapped).ok).toBe(true);

    expect(importSave('')).toEqual({ ok: false, reason: 'empty' });
    expect(importSave('   \n\t ')).toEqual({ ok: false, reason: 'empty' });
    expect(importSave('not json')).toEqual({ ok: false, reason: 'malformed' });
    expect(importSave('[1,2,3]')).toEqual({ ok: false, reason: 'not-a-save' });
    expect(importSave(JSON.stringify({ magic: SAVE_MAGIC }))).toEqual({ ok: false, reason: 'malformed' });
    expect(importSave(envelopeOf(99, state()))).toMatchObject({ ok: false, reason: 'unsupported-version' });
    expect(importSave(envelopeOf(1, { hello: 'world' }))).toMatchObject({ ok: false, reason: 'invalid-payload' });

    const tampered = JSON.parse(exported.text) as { payload: string };
    tampered.payload = tampered.payload.replace('"day":0', '"day":999');
    expect(importSave(JSON.stringify(tampered))).toEqual({ ok: false, reason: 'checksum-mismatch' });
  });

  it('导入旧版本存档会自动走迁移链（v22 → 当前版本）', () => {
    const legacy = state() as unknown as Record<string, unknown>;
    delete legacy.tipsSeen;
    delete legacy.clues;
    delete legacy.expedition;
    delete legacy.strategy;
    legacy.version = 22;
    const imported = importSave(envelopeOf(22, legacy));
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.state.version).toBe(SCHEMA_VERSION);
    expect(imported.state.tipsSeen).toEqual([]);
    expect(imported.state.clues).toEqual([]);
    expect(imported.state.expedition).toBeNull();
    expect(imported.state.strategy).toEqual({ enabled: false, rules: [] });
  });

  it('校验失败时返回结果不包含可写入的状态（调用方不会触碰现有存档）', () => {
    const before = state();
    const bad = importSave('{"magic":"wrong"}');
    expect(bad.ok).toBe(false);
    expect('state' in bad).toBe(false);
    const raw = exportSave(before, 1_700_000_000_000).text;
    const good = importSave(raw);
    expect(good.ok).toBe(true);
    /** 纯函数不修改原状态 */
    expect(before.day).toBe(0);
    expect(before.tipsSeen).toEqual([]);
  });
});
