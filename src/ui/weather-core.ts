/**
 * 地图天气与环境特效纯逻辑层（无 DOM / 无 Canvas / 无 Web Audio 依赖，可直接单测）。
 *
 * 设计原则：
 * 1. 天气分布由各地图背景设定决定：海岛（沧溟）用海风晴岚/海雾/阵雨/海上雷暴，绝不出现飞花落叶；
 *    灵山用云海晴光/山岚/灵雨/雷劫与少量高山飞雪；世家偏晴煦烟雨；人间有细雨/雷雨/飞雪/晨雾；
 *    荒原以风沙/狂沙蔽日为主、偶见冷雨；星墟则是星雨流星/虚空灵潮/虚空雷涡/星云迷雾。
 * 2. 秘境子图（inSubmap=true）为静境：不叠加户外降水/风沙/雷暴天气与额外天气声部。
 * 3. 确定性时间线：同一地图同一时刻天气快照完全一致（方便走查与重放），天气槽位之间不连续重复，
 *    末尾 10 秒 smoothstep 平滑过渡；季节（ambience.season）不再驱动通用飞花落叶。
 */

import { hash01 } from './map-render/noise';

export type WeatherKind =
  | 'clear'
  | 'seaBreeze'
  | 'mist'
  | 'rain'
  | 'thunderstorm'
  | 'snow'
  | 'sandstorm'
  | 'duststorm'
  | 'starfall'
  | 'voidTide'
  | 'voidstorm';

export interface WeatherEntry {
  kind: WeatherKind;
  label: string;
  weight: number;
}

export interface WeatherMapProfile {
  mapId: string;
  entries: readonly WeatherEntry[];
  /** 雨丝颜色（RGB 分量） */
  rainTint: readonly [number, number, number];
}

/** 天气槽位时长（真实秒）与末尾平滑过渡时长（真实秒） */
export const WEATHER_SLOT_SECONDS = 54;
export const WEATHER_TRANSITION_SECONDS = 10;
/** 闪电候选窗口长度（秒），保证一个窗口内至多一次闪电且不会跨窗重叠 */
export const LIGHTNING_WINDOW_SECONDS = 7.5;

export const WEATHER_MAP_PROFILES: Readonly<Record<string, WeatherMapProfile>> = {
  /** 仙岛·沧溟：海岛氛围——海风、海雾、阵雨、海上雷暴；无花瓣、无落叶、无飞雪 */
  cangming: {
    mapId: 'cangming',
    rainTint: [206, 234, 242],
    entries: [
      { kind: 'seaBreeze', label: '海风晴岚', weight: 34 },
      { kind: 'mist', label: '海上晨雾', weight: 18 },
      { kind: 'rain', label: '海岛阵雨', weight: 30 },
      { kind: 'thunderstorm', label: '海上雷暴', weight: 18 },
    ],
  },
  /** 灵山：浮空仙山与云海——晴光灵气、山岚、灵雨、云海雷劫与少量高山飞雪 */
  lingshan: {
    mapId: 'lingshan',
    rainTint: [206, 232, 248],
    entries: [
      { kind: 'clear', label: '云海晴光', weight: 28 },
      { kind: 'mist', label: '山岚云雾', weight: 24 },
      { kind: 'rain', label: '灵山灵雨', weight: 24 },
      { kind: 'thunderstorm', label: '云海雷劫', weight: 14 },
      { kind: 'snow', label: '仙山飞雪', weight: 10 },
    ],
  },
  /** 灵山·世家：世家府邸与山脚城镇——晴煦、晨雾、烟雨、骤雨 */
  lingshan_shijia: {
    mapId: 'lingshan_shijia',
    rainTint: [214, 234, 244],
    entries: [
      { kind: 'clear', label: '晴煦天光', weight: 34 },
      { kind: 'mist', label: '庭院晨雾', weight: 20 },
      { kind: 'rain', label: '绵绵烟雨', weight: 34 },
      { kind: 'thunderstorm', label: '骤雨惊雷', weight: 12 },
    ],
  },
  /** 人间：王朝田野河湾与村镇——晴野、细雨、雷雨、飞雪、平野晨雾 */
  renjian: {
    mapId: 'renjian',
    rainTint: [218, 234, 240],
    entries: [
      { kind: 'clear', label: '风和日丽', weight: 28 },
      { kind: 'rain', label: '田野细雨', weight: 28 },
      { kind: 'thunderstorm', label: '夏日雷雨', weight: 20 },
      { kind: 'snow', label: '平野飞雪', weight: 16 },
      { kind: 'mist', label: '平野晨雾', weight: 8 },
    ],
  },
  /** 荒原：戈壁沙丘与台地——晴燥风尘、戈壁风沙、狂沙蔽日、荒原冷雨 */
  huangyuan: {
    mapId: 'huangyuan',
    rainTint: [214, 208, 190],
    entries: [
      { kind: 'clear', label: '戈壁晴燥', weight: 30 },
      { kind: 'sandstorm', label: '戈壁风沙', weight: 28 },
      { kind: 'duststorm', label: '狂沙蔽日', weight: 22 },
      { kind: 'rain', label: '荒原冷雨', weight: 20 },
    ],
  },
  /** 星墟：域外星云与晶簇残骸——星雨流星、虚空灵潮、虚空雷涡、星云迷雾（无凡间雨雪） */
  xingxu: {
    mapId: 'xingxu',
    rainTint: [190, 176, 248],
    entries: [
      { kind: 'starfall', label: '星雨流星', weight: 34 },
      { kind: 'voidTide', label: '虚空灵潮', weight: 28 },
      { kind: 'voidstorm', label: '虚空雷涡', weight: 20 },
      { kind: 'mist', label: '星云迷雾', weight: 18 },
    ],
  },
};

const FALLBACK_MAP_PROFILE: WeatherMapProfile = {
  mapId: 'default',
  rainTint: [210, 230, 240],
  entries: [
    { kind: 'clear', label: '天色清朗', weight: 60 },
    { kind: 'mist', label: '薄雾', weight: 25 },
    { kind: 'rain', label: '细雨', weight: 15 },
  ],
};

export function weatherProfileFor(mapId: string): WeatherMapProfile {
  return WEATHER_MAP_PROFILES[mapId] ?? FALLBACK_MAP_PROFILE;
}

/** 各天气种类的环境信号向量（0..1），快照按过渡比例线性混合 */
export interface WeatherSignals {
  rain: number;
  wind: number;
  snow: number;
  sand: number;
  mist: number;
  seaSpray: number;
  starDust: number;
  starfall: number;
  aurora: number;
  storm: number;
  thunder: number;
}

export const ZERO_SIGNALS: WeatherSignals = {
  rain: 0,
  wind: 0,
  snow: 0,
  sand: 0,
  mist: 0,
  seaSpray: 0,
  starDust: 0,
  starfall: 0,
  aurora: 0,
  storm: 0,
  thunder: 0,
};

export const WEATHER_SIGNALS: Record<WeatherKind, WeatherSignals> = {
  clear: { rain: 0, wind: 0.12, snow: 0, sand: 0, mist: 0, seaSpray: 0, starDust: 0.45, starfall: 0, aurora: 0, storm: 0, thunder: 0 },
  seaBreeze: { rain: 0, wind: 0.45, snow: 0, sand: 0, mist: 0.12, seaSpray: 1, starDust: 0, starfall: 0, aurora: 0, storm: 0, thunder: 0 },
  mist: { rain: 0, wind: 0.12, snow: 0, sand: 0, mist: 1, seaSpray: 0, starDust: 0, starfall: 0, aurora: 0, storm: 0, thunder: 0 },
  rain: { rain: 0.72, wind: 0.28, snow: 0, sand: 0, mist: 0.18, seaSpray: 0, starDust: 0, starfall: 0, aurora: 0, storm: 0.25, thunder: 0 },
  thunderstorm: { rain: 1, wind: 0.65, snow: 0, sand: 0, mist: 0.24, seaSpray: 0, starDust: 0, starfall: 0, aurora: 0, storm: 1, thunder: 1 },
  snow: { rain: 0, wind: 0.36, snow: 1, sand: 0, mist: 0.16, seaSpray: 0, starDust: 0, starfall: 0, aurora: 0, storm: 0.12, thunder: 0 },
  sandstorm: { rain: 0, wind: 0.78, snow: 0, sand: 0.68, mist: 0, seaSpray: 0, starDust: 0, starfall: 0, aurora: 0, storm: 0.22, thunder: 0 },
  duststorm: { rain: 0, wind: 1, snow: 0, sand: 1, mist: 0, seaSpray: 0, starDust: 0, starfall: 0, aurora: 0, storm: 0.45, thunder: 0 },
  starfall: { rain: 0, wind: 0.1, snow: 0, sand: 0, mist: 0, seaSpray: 0, starDust: 0.8, starfall: 1, aurora: 0.25, storm: 0, thunder: 0 },
  voidTide: { rain: 0, wind: 0.22, snow: 0, sand: 0, mist: 0.2, seaSpray: 0, starDust: 0.9, starfall: 0, aurora: 1, storm: 0.1, thunder: 0 },
  voidstorm: { rain: 0, wind: 0.6, snow: 0, sand: 0, mist: 0.15, seaSpray: 0, starDust: 0.5, starfall: 0, aurora: 0.4, storm: 0.55, thunder: 1 },
};


/* ---------------- 雨势预设等级（随机抽档，纯逻辑确定性） ---------------- */

export type RainLevelKey = "light" | "moderate" | "heavy" | "downpour";

export interface RainLevelPreset {
  key: RainLevelKey;
  label: string;
  /** 视觉雨量信号 0..1 */
  rain: number;
  /** 风势联动倍率 */
  windScale: number;
  /** 雨声音量倍率 */
  soundScale: number;
}

export const RAIN_LEVEL_PRESETS: readonly RainLevelPreset[] = [
  { key: "light", label: "小雨", rain: 0.34, windScale: 0.75, soundScale: 0.6 },
  { key: "moderate", label: "中雨", rain: 0.58, windScale: 0.95, soundScale: 0.8 },
  { key: "heavy", label: "大雨", rain: 0.82, windScale: 1.15, soundScale: 0.96 },
  { key: "downpour", label: "暴雨", rain: 1, windScale: 1.35, soundScale: 1.08 },
];

export function rainBearingKind(kind: WeatherKind): boolean {
  return kind === "rain" || kind === "thunderstorm";
}

/**
 * 某天气实例在其原生槽位 weatherSlotIndex 上的雨势档位（按地图与种子哈希随机抽取）。
 * from 属于 slotIndex、to 属于 slotIndex+1，因此跨槽过渡同一实例档位完全一致。
 */
export function rainLevelForSlot(
  mapId: string,
  kind: WeatherKind,
  weatherSlotIndex: number,
  seed = 2027,
): RainLevelPreset | null {
  if (!rainBearingKind(kind)) return null;
  const salt = (mapSeedOffset(mapId) ^ (seed | 0) ^ 0x33aa) | 0;
  const r = hash01(weatherSlotIndex * 13 + 29, salt);
  const idx = kind === "thunderstorm" ? 1 + (Math.floor(r * 3) % 3) : (Math.floor(r * 4) % 4);
  return RAIN_LEVEL_PRESETS[idx] ?? RAIN_LEVEL_PRESETS[1]!;
}

export interface WeatherSnapshot extends WeatherSignals {
  mapId: string;
  enabled: boolean;
  inSubmap: boolean;
  /** 当前主导天气（blend < 0.5 为 from，否则为 to） */
  kind: WeatherKind;
  label: string;
  from: WeatherKind;
  to: WeatherKind;
  fromLabel: string;
  toLabel: string;
  blend: number;
  progress: number;
  secondsToNext: number;
  slotIndex: number;
  time: number;
  /** 主导侧雨势档位标签（无降雨为 null） */
  rainLevelLabel: string | null;
  rainLevelKey: RainLevelKey | null;
  fromRainSoundScale: number;
  toRainSoundScale: number;
  /** 当前瞬间闪电亮度 0..1（无雷暴时为 0） */
  flash: number;
  /** 当前正在闪烁的闪电窗口 id（用于雷声一次性触发），无则 null */
  strikeId: number | null;
  /** 闪电折线确定性种子 */
  boltSeed: number;
  override: WeatherKind | null;
}

function smoothstep(x: number): number {
  const v = Math.max(0, Math.min(1, x));
  return v * v * (3 - 2 * v);
}

function mapSeedOffset(mapId: string): number {
  let h = 2166136261;
  for (let i = 0; i < mapId.length; i++) {
    h ^= mapId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 100003;
}

/** 带记忆缓存的槽位选取：相邻槽位不重复同一天气种类 */
const slotChoiceCache = new Map<string, number>();

export function pickSlotEntryIndex(profile: WeatherMapProfile, slotIndex: number, seed = 2027): number {
  const entries = profile.entries;
  if (entries.length === 0) return 0;
  if (entries.length === 1) return 0;

  const cacheKey = `${profile.mapId}:${seed}:${slotIndex}`;
  const cached = slotChoiceCache.get(cacheKey);
  if (cached !== undefined) return cached;

  // 从 0 顺序计算并缓存沿途槽位，保证任意查询先后顺序得到完全相同的结果
  const maxIter = Math.min(slotIndex, 20000);
  let idx = 0;
  let prev = -1;
  const salt = mapSeedOffset(profile.mapId) ^ (seed | 0);
  const total = entries.reduce((sum, entry) => sum + Math.max(0, entry.weight), 0);
  for (let k = 0; k <= maxIter; k++) {
    let r = hash01(k * 7 + 13, salt) * (total || 1);
    idx = 0;
    for (let i = 0; i < entries.length; i++) {
      r -= Math.max(0, entries[i]?.weight ?? 0);
      if (r <= 0) {
        idx = i;
        break;
      }
    }
    if (idx === prev) idx = (idx + 1) % entries.length;
    prev = idx;
    if (k <= slotIndex) slotChoiceCache.set(`${profile.mapId}:${seed}:${k}`, idx);
  }
  void cacheKey;
  return idx;
}

/** 给定时刻的天气种类混合（供闪电活跃度判断复用） */
function weatherKindsAt(
  mapId: string,
  timeSeconds: number,
  seed: number,
  override: WeatherKind | null,
): { from: WeatherKind; to: WeatherKind; blend: number; progress: number; slotIndex: number; fromLabel: string; toLabel: string } {
  const profile = weatherProfileFor(mapId);
  const safeTime = Math.max(0, timeSeconds);
  const slotIndex = Math.floor(safeTime / WEATHER_SLOT_SECONDS);
  const slotLocal = safeTime - slotIndex * WEATHER_SLOT_SECONDS;
  const blendStart = WEATHER_SLOT_SECONDS - WEATHER_TRANSITION_SECONDS;

  if (override) {
    const found = profile.entries.find((entry) => entry.kind === override);
    const label = found?.label ?? defaultWeatherLabel(override);
    return { from: override, to: override, blend: 0, progress: slotLocal / WEATHER_SLOT_SECONDS, slotIndex, fromLabel: label, toLabel: label };
  }

  const fromIdx = pickSlotEntryIndex(profile, slotIndex, seed);
  const toIdx = pickSlotEntryIndex(profile, slotIndex + 1, seed);
  const fromEntry = profile.entries[fromIdx] ?? profile.entries[0]!;
  const toEntry = profile.entries[toIdx] ?? profile.entries[0]!;
  const rawBlend = slotLocal > blendStart ? (slotLocal - blendStart) / WEATHER_TRANSITION_SECONDS : 0;
  return {
    from: fromEntry.kind,
    to: toEntry.kind,
    blend: smoothstep(rawBlend),
    progress: slotLocal / WEATHER_SLOT_SECONDS,
    slotIndex,
    fromLabel: fromEntry.label,
    toLabel: toEntry.label,
  };
}

function defaultWeatherLabel(kind: WeatherKind): string {
  switch (kind) {
    case 'clear': return '天色清朗';
    case 'seaBreeze': return '海风晴岚';
    case 'mist': return '云雾弥漫';
    case 'rain': return '降雨';
    case 'thunderstorm': return '雷雨交加';
    case 'snow': return '飞雪';
    case 'sandstorm': return '风沙';
    case 'duststorm': return '沙暴';
    case 'starfall': return '星雨流星';
    case 'voidTide': return '虚空灵潮';
    case 'voidstorm': return '虚空雷涡';
  }
}

export function weatherLabelOf(mapId: string, kind: WeatherKind): string {
  const found = weatherProfileFor(mapId).entries.find((entry) => entry.kind === kind);
  return found?.label ?? defaultWeatherLabel(kind);
}

/** 闪电窗口内的击闪时刻与雷声延迟（确定性） */
export interface StrikeTiming {
  strikeId: number;
  strikeTime: number;
  /** 雷声在闪电之后多少秒到达（光速快、声速慢） */
  soundDelaySeconds: number;
}

export function strikeTimingForWindow(windowIndex: number, seed = 2027): StrikeTiming {
  const w = Math.max(0, Math.floor(windowIndex));
  const strikeTime = w * LIGHTNING_WINDOW_SECONDS + 0.4 + hash01(w * 3 + 5, seed ^ 0x51f3) * 4.2;
  const soundDelaySeconds = 0.55 + hash01(w * 5 + 9, seed ^ 0x2222) * 1.35;
  return { strikeId: w, strikeTime, soundDelaySeconds };
}

function thunderActivityAt(mapId: string, timeSeconds: number, seed: number, override: WeatherKind | null, inSubmap: boolean): number {
  if (inSubmap) return 0;
  const mix = weatherKindsAt(mapId, timeSeconds, seed, override);
  const a = WEATHER_SIGNALS[mix.from].thunder;
  const b = WEATHER_SIGNALS[mix.to].thunder;
  return a * (1 - mix.blend) + b * mix.blend;
}

function lightningEnvelope(age: number): number {
  if (age < 0 || age > 0.72) return 0;
  if (age < 0.06) return age / 0.06;
  if (age < 0.13) return 1 - ((age - 0.06) / 0.07) * 0.78;
  if (age < 0.2) return 0.22 + ((age - 0.13) / 0.07) * 0.68;
  return 0.9 * Math.max(0, 1 - (age - 0.2) / 0.52);
}

/** 读取当前时刻闪电闪烁状态（纯函数） */
function lightningStateAt(mapId: string, timeSeconds: number, seed: number, override: WeatherKind | null, inSubmap: boolean): { flash: number; strikeId: number | null; boltSeed: number } {
  const w = Math.max(0, Math.floor(timeSeconds / LIGHTNING_WINDOW_SECONDS));
  // 当前窗与前一窗都可能存在尚在衰减尾部的闪电（最大 strikeTime 偏移 4.6s + 0.72s < 7.5s，正常不会跨窗，双查更稳妥）
  for (const candidate of [w, w - 1]) {
    if (candidate < 0) continue;
    const timing = strikeTimingForWindow(candidate, seed);
    const age = timeSeconds - timing.strikeTime;
    if (age < 0 || age > 0.72) continue;
    const activity = thunderActivityAt(mapId, timing.strikeTime, seed, override, inSubmap);
    if (activity < 0.32) continue;
    return {
      flash: lightningEnvelope(age) * (0.65 + 0.35 * activity),
      strikeId: timing.strikeId,
      boltSeed: Math.floor(hash01(candidate * 11 + 3, seed ^ 0x77aa) * 1_000_000),
    };
  }
  return { flash: 0, strikeId: null, boltSeed: 0 };
}

export function weatherAt(
  mapId: string,
  timeSeconds: number,
  seed = 2027,
  override: WeatherKind | null = null,
  inSubmap = false,
): WeatherSnapshot {
  const safeTime = Number.isFinite(timeSeconds) ? Math.max(0, timeSeconds) : 0;
  if (inSubmap) {
    const base = weatherKindsAt(mapId, safeTime, seed, null);
    const zero: WeatherSnapshot = {
      mapId,
      enabled: false,
      inSubmap: true,
      kind: 'clear',
      label: '秘境静境',
      from: 'clear',
      to: 'clear',
      fromLabel: base.fromLabel,
      toLabel: base.toLabel,
      blend: 0,
      progress: 0,
      secondsToNext: WEATHER_SLOT_SECONDS,
      slotIndex: base.slotIndex,
      time: safeTime,
      rainLevelLabel: null,
      rainLevelKey: null,
      fromRainSoundScale: 1,
      toRainSoundScale: 1,
      ...ZERO_SIGNALS,
      flash: 0,
      strikeId: null,
      boltSeed: 0,
      override: null,
    };
    return zero;
  }

  const mix = weatherKindsAt(mapId, safeTime, seed, override);
  const presetSlot = override ? 0 : mix.slotIndex;
  const fromPreset = rainLevelForSlot(mapId, mix.from, presetSlot, seed);
  const toPreset = rainLevelForSlot(mapId, mix.to, presetSlot + 1, seed);
  const fromSig = WEATHER_SIGNALS[mix.from] ?? ZERO_SIGNALS;
  const toSig = WEATHER_SIGNALS[mix.to] ?? ZERO_SIGNALS;
  const t = mix.blend;
  const blendNum = (a: number, b: number): number => a + (b - a) * t;
  const fromRain = fromPreset ? fromPreset.rain : fromSig.rain;
  const toRain = toPreset ? toPreset.rain : toSig.rain;
  const fromWind = Math.min(1, fromSig.wind * (fromPreset?.windScale ?? 1));
  const toWind = Math.min(1, toSig.wind * (toPreset?.windScale ?? 1));
  const fromDisplay = fromPreset ? mix.fromLabel + " · " + fromPreset.label : mix.fromLabel;
  const toDisplay = toPreset ? mix.toLabel + " · " + toPreset.label : mix.toLabel;
  const dominantPreset = t < 0.5 ? fromPreset : toPreset;

  const nextBoundary = (mix.slotIndex + 1) * WEATHER_SLOT_SECONDS;
  const lightning = lightningStateAt(mapId, safeTime, seed, override, false);

  return {
    mapId,
    enabled: true,
    inSubmap: false,
    kind: t < 0.5 ? mix.from : mix.to,
    label: t < 0.5 ? fromDisplay : toDisplay,
    from: mix.from,
    to: mix.to,
    fromLabel: fromDisplay,
    toLabel: toDisplay,
    blend: t,
    progress: mix.progress,
    secondsToNext: Math.max(0, nextBoundary - safeTime),
    slotIndex: mix.slotIndex,
    time: safeTime,
    rainLevelLabel: dominantPreset?.label ?? null,
    rainLevelKey: dominantPreset?.key ?? null,
    fromRainSoundScale: fromPreset?.soundScale ?? 1,
    toRainSoundScale: toPreset?.soundScale ?? 1,
    rain: blendNum(fromRain, toRain),
    wind: blendNum(fromWind, toWind),
    snow: blendNum(fromSig.snow, toSig.snow),
    sand: blendNum(fromSig.sand, toSig.sand),
    mist: blendNum(fromSig.mist, toSig.mist),
    seaSpray: blendNum(fromSig.seaSpray, toSig.seaSpray),
    starDust: blendNum(fromSig.starDust, toSig.starDust),
    starfall: blendNum(fromSig.starfall, toSig.starfall),
    aurora: blendNum(fromSig.aurora, toSig.aurora),
    storm: blendNum(fromSig.storm, toSig.storm),
    thunder: blendNum(fromSig.thunder, toSig.thunder),
    flash: lightning.flash,
    strikeId: lightning.strikeId,
    boltSeed: lightning.boltSeed,
    override,
  };
}

/* ------------------------------------------------------------------ */
/* 天气音效档案与平滑混合（纯逻辑，供 audio-core / audio 使用）              */
/* ------------------------------------------------------------------ */

export interface WeatherSoundProfile {
  rainGain: number;
  windGain: number;
  windHz: number;
  windQ: number;
  rainHz: number;
  rainQ: number;
}

export const WEATHER_SOUND_PROFILES: Record<WeatherKind, WeatherSoundProfile> = {
  clear: { rainGain: 0, windGain: 0.06, windHz: 380, windQ: 0.8, rainHz: 1700, rainQ: 0.7 },
  seaBreeze: { rainGain: 0.04, windGain: 0.34, windHz: 620, windQ: 1.2, rainHz: 1500, rainQ: 0.8 },
  mist: { rainGain: 0, windGain: 0.1, windHz: 320, windQ: 1.0, rainHz: 1600, rainQ: 0.7 },
  rain: { rainGain: 0.68, windGain: 0.18, windHz: 460, windQ: 0.9, rainHz: 1850, rainQ: 0.75 },
  thunderstorm: { rainGain: 1, windGain: 0.44, windHz: 520, windQ: 1.7, rainHz: 2150, rainQ: 0.85 },
  snow: { rainGain: 0.08, windGain: 0.4, windHz: 360, windQ: 2.5, rainHz: 2200, rainQ: 0.8 },
  sandstorm: { rainGain: 0.14, windGain: 0.78, windHz: 780, windQ: 0.95, rainHz: 1200, rainQ: 0.7 },
  duststorm: { rainGain: 0.24, windGain: 1, windHz: 920, windQ: 1.15, rainHz: 980, rainQ: 0.75 },
  starfall: { rainGain: 0, windGain: 0.14, windHz: 250, windQ: 2.6, rainHz: 1600, rainQ: 0.7 },
  voidTide: { rainGain: 0, windGain: 0.28, windHz: 190, windQ: 3.4, rainHz: 1400, rainQ: 0.8 },
  voidstorm: { rainGain: 0, windGain: 0.56, windHz: 230, windQ: 2.9, rainHz: 1500, rainQ: 0.8 },
};

export function weatherSoundProfile(kind: WeatherKind): WeatherSoundProfile {
  return WEATHER_SOUND_PROFILES[kind];
}

export interface WeatherSoundMix extends WeatherSoundProfile {
  /** 雷暴声部强度（决定雷声大小，闪电本身由视觉触发） */
  thunder: number;
}

export function mixWeatherSound(
  from: WeatherKind,
  to: WeatherKind,
  blend: number,
  enabled: boolean,
  fromRainScale = 1,
  toRainScale = 1,
): WeatherSoundMix {
  if (!enabled) {
    return { rainGain: 0, windGain: 0, windHz: 360, windQ: 0.8, rainHz: 1700, rainQ: 0.7, thunder: 0 };
  }
  const a = WEATHER_SOUND_PROFILES[from];
  const b = WEATHER_SOUND_PROFILES[to];
  const t = Math.max(0, Math.min(1, blend));
  const mix = (x: number, y: number): number => x + (y - x) * t;
  const ta = WEATHER_SIGNALS[from].thunder;
  const tb = WEATHER_SIGNALS[to].thunder;
  return {
    rainGain: Math.min(1, mix(a.rainGain * fromRainScale, b.rainGain * toRainScale)),
    windGain: mix(a.windGain, b.windGain),
    windHz: mix(a.windHz, b.windHz),
    windQ: mix(a.windQ, b.windQ),
    rainHz: mix(a.rainHz, b.rainHz),
    rainQ: mix(a.rainQ, b.rainQ),
    thunder: mix(ta, tb),
  };
}

export function soundMixForSnapshot(snap: WeatherSnapshot): WeatherSoundMix {
  return mixWeatherSound(snap.from, snap.to, snap.blend, snap.enabled, snap.fromRainSoundScale, snap.toRainSoundScale);
}

/** 解析 URL 参数 `?weather=` 支持的英文名或中文别名；非法值返回 null */
export function parseWeatherOverride(raw: string | null | undefined): WeatherKind | null {
  if (!raw) return null;
  const key = raw.trim();
  const lower = key.toLowerCase();
  const all: readonly WeatherKind[] = [
    'clear', 'seaBreeze', 'mist', 'rain', 'thunderstorm', 'snow',
    'sandstorm', 'duststorm', 'starfall', 'voidTide', 'voidstorm',
  ];
  for (const kind of all) {
    if (kind.toLowerCase() === lower) return kind;
  }
  const aliases: Record<string, WeatherKind> = {
    晴: 'clear', 晴岚: 'seaBreeze', 海风: 'seaBreeze', 雾: 'mist', 海雾: 'mist',
    雨: 'rain', 下雨: 'rain', 阵雨: 'rain', 雷雨: 'thunderstorm', 打雷: 'thunderstorm', 雷暴: 'thunderstorm',
    雪: 'snow', 下雪: 'snow', 风沙: 'sandstorm', 沙暴: 'duststorm',
    流星: 'starfall', 灵潮: 'voidTide', 雷涡: 'voidstorm',
  };
  return aliases[key] ?? null;
}
