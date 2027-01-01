import { GameStateSchema, type GameState } from './state';
import { SCHEMA_VERSION } from './version';

export const SAVE_MAGIC = 'sanqian-changsheng-save';
export const SAVE_KEY = 'sanqian-changsheng/save';

export type Migration = (payload: unknown) => unknown;

export type LoadFailure =
  | 'empty'
  | 'malformed'
  | 'not-a-save'
  | 'checksum-mismatch'
  | 'unsupported-version'
  | 'invalid-payload';

export type LoadResult =
  | { ok: true; state: GameState }
  | { ok: false; reason: LoadFailure; detail?: string };

export interface DecodeOptions {
  targetVersion?: number;
  migrations?: Readonly<Record<number, Migration>>;
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface ExportedSave {
  text: string;
  fileName: string;
  savedAt: number;
}

/** 导出文件名：sanqian-<仙途>-<UTC 日期>-<时分>.json */
export function formatSaveFileName(pathId: string, savedAt: number): string {
  const date = new Date(savedAt);
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp = `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}-${pad(
    date.getUTCHours(),
  )}${pad(date.getUTCMinutes())}`;
  return `sanqian-${pathId}-${stamp}.json`;
}

/** 导出当前进度为可复制 / 可下载的存档文本（含校验和信封） */
export function exportSave(state: GameState, now: number): ExportedSave {
  return {
    text: encodeSave(state, now),
    fileName: formatSaveFileName(state.pathId, now),
    savedAt: now,
  };
}

/** 导入存档文本：去掉 BOM 与首尾空白后走完整解码 / 校验 / 迁移；失败不触碰任何现有存储 */
export function importSave(raw: string): LoadResult {
  if (typeof raw !== 'string') return { ok: false, reason: 'malformed' };
  const text = raw.replace(/^\uFEFF/, '').trim();
  if (!text) return { ok: false, reason: 'empty' };
  return decodeSave(text);
}

/** 迁移函数表，键为「从哪一版迁移到下一版」。 */
export const MIGRATIONS: Readonly<Record<number, Migration>> = {
  1: (payload) => {
    const record = payload as Record<string, unknown>;
    return {
      ...record,
      xiuwei: record.xiuwei ?? 0,
      eventLog: record.eventLog ?? {},
      pendingEvent: record.pendingEvent ?? null,
    };
  },
  2: (payload) => {
    const record = payload as Record<string, unknown>;
    return { ...record, quests: record.quests ?? {} };
  },
  3: (payload) => {
    const record = payload as Record<string, unknown>;
    const pending = record.pendingEvent;
    return {
      ...record,
      npcs: record.npcs ?? {},
      pendingEvent:
        pending && typeof pending === 'object'
          ? { ...(pending as object), npcName: (pending as { npcName?: string }).npcName ?? null }
          : null,
    };
  },
  4: (payload) => {
    const record = payload as Record<string, unknown>;
    return { ...record, timeCarry: record.timeCarry ?? 0 };
  },
  5: (payload) => {
    const record = payload as Record<string, unknown>;
    const pending = record.pendingEvent;
    return {
      ...record,
      pendingEvent:
        pending && typeof pending === 'object'
          ? { ...(pending as object), eventChance: (pending as { eventChance?: number }).eventChance ?? 0.06 }
          : null,
    };
  },
  6: (payload) => {
    const record = payload as Record<string, unknown>;
    const pending = record.pendingEvent;
    return {
      ...record,
      pendingEvent:
        pending && typeof pending === 'object'
          ? { ...(pending as object), minGap: (pending as { minGap?: number }).minGap ?? 15 }
          : null,
    };
  },
  7: (payload) => {
    const record = payload as Record<string, unknown>;
    return {
      ...record,
      inventory: record.inventory ?? [],
      equipment: record.equipment ?? { weapon: null },
      arts: record.arts ?? {},
      plots: record.plots ?? [
        { cropId: null, readyDay: 0 },
        { cropId: null, readyDay: 0 },
        { cropId: null, readyDay: 0 },
      ],
      nextUid: record.nextUid ?? 1,
    };
  },
  8: (payload) => {
    const record = payload as Record<string, unknown>;
    return {
      ...record,
      origin: record.origin ?? 1,
      life: record.life ?? 1,
      pastLives: record.pastLives ?? [],
      codex: record.codex ?? { items: {}, nodes: [], events: [] },
    };
  },
  9: (payload) => {
    const record = payload as Record<string, unknown>;
    return { ...record, persistentAction: record.persistentAction ?? null };
  },
  10: (payload) => {
    const record = payload as Record<string, unknown>;
    return { ...record, marks: record.marks ?? [] };
  },
  11: (payload) => {
    const record = payload as Record<string, unknown>;
    return { ...record, techniques: record.techniques ?? [] };
  },
  12: (payload) => {
    const record = payload as Record<string, unknown>;
    return {
      ...record,
      dandu: record.dandu ?? 0,
      pillStreak: record.pillStreak ?? { defId: null, count: 0 },
    };
  },
  13: (payload) => {
    const record = payload as Record<string, unknown>;
    return { ...record, submapId: record.submapId ?? null, submapReturn: record.submapReturn ?? null };
  },
  14: (payload) => {
    const record = payload as Record<string, unknown>;
    return { ...record, daotuSwitchRealm: record.daotuSwitchRealm ?? -1 };
  },
  15: (payload) => {
    const record = payload as Record<string, unknown>;
    const pending = record.pendingEvent;
    return {
      ...record,
      pendingEvent:
        pending && typeof pending === 'object'
          ? { ...(pending as object), conflict: (pending as { conflict?: unknown }).conflict ?? null }
          : null,
    };
  },
  16: (payload) => {
    const record = payload as Record<string, unknown>;
    return { ...record, formations: record.formations ?? {} };
  },
  17: (payload) => {
    const record = payload as Record<string, unknown>;
    return { ...record, puppets: record.puppets ?? {} };
  },
  18: (payload) => {
    const record = payload as Record<string, unknown>;
    return { ...record, bonded: record.bonded ?? null };
  },
  19: (payload) => {
    const record = payload as Record<string, unknown>;
    const equipment = (record.equipment ?? {}) as Record<string, unknown>;
    const pending = record.pendingEvent;
    return {
      ...record,
      equipment: {
        weapon: equipment.weapon ?? null,
        artifact: equipment.artifact ?? null,
      },
      pendingEvent:
        pending && typeof pending === 'object'
          ? (() => {
              const conflict = (pending as { conflict?: unknown }).conflict;
              if (!conflict || typeof conflict !== 'object') return pending;
              const typed = conflict as Record<string, unknown>;
              return {
                ...(pending as object),
                conflict: { ...typed, cooldowns: typed.cooldowns ?? {} },
              };
            })()
          : pending,
    };
  },
  20: (payload) => {
    const record = payload as Record<string, unknown>;
    return {
      ...record,
      legacy: record.legacy ?? 0,
      legacyRanks: record.legacyRanks ?? {},
      achievements: record.achievements ?? {},
    };
  },
  21: (payload) => {
    const record = payload as Record<string, unknown>;
    return {
      ...record,
      localRenown: record.localRenown ?? {},
      commissions: record.commissions ?? {},
      localIncidents: record.localIncidents ?? {},
    };
  },
  22: (payload) => {
    const record = payload as Record<string, unknown>;
    return {
      ...record,
      tipsSeen: record.tipsSeen ?? [],
    };
  },
  23: (payload) => {
    const record = payload as Record<string, unknown>;
    return {
      ...record,
      clues: record.clues ?? [],
      expedition: record.expedition ?? null,
      strategy: record.strategy ?? { enabled: false, rules: [] },
    };
  },
};

/** FNV-1a 32 位校验和，用于拦截存档被截断或手工改动 */
export function checksumOf(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * 载荷以字符串形式存入信封，校验和直接对该字符串计算。
 * 若改为对解析后的对象重新序列化再算校验和，数字与键序的格式化差异会让校验误报。
 */
export function encodeSave(state: GameState, savedAt: number): string {
  const payload = JSON.stringify({ ...state, savedAt });
  return JSON.stringify({
    magic: SAVE_MAGIC,
    version: SCHEMA_VERSION,
    checksum: checksumOf(payload),
    payload,
  });
}

export function decodeSave(text: string, options: DecodeOptions = {}): LoadResult {
  const targetVersion = options.targetVersion ?? SCHEMA_VERSION;
  const migrations = options.migrations ?? MIGRATIONS;

  if (text.trim() === '') return { ok: false, reason: 'empty' };

  let envelope: unknown;
  try {
    envelope = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'malformed' };
  }

  if (typeof envelope !== 'object' || envelope === null || Array.isArray(envelope)) {
    return { ok: false, reason: 'not-a-save' };
  }

  const record = envelope as Record<string, unknown>;
  if (record.magic !== SAVE_MAGIC) return { ok: false, reason: 'not-a-save' };

  const { version, checksum, payload } = record;
  if (typeof version !== 'number' || typeof checksum !== 'string' || typeof payload !== 'string') {
    return { ok: false, reason: 'malformed' };
  }

  if (checksumOf(payload) !== checksum) return { ok: false, reason: 'checksum-mismatch' };

  if (!Number.isInteger(version) || version < 1 || version > targetVersion) {
    return {
      ok: false,
      reason: 'unsupported-version',
      detail: `存档版本 ${version}，当前支持到 ${targetVersion}`,
    };
  }

  let data: unknown;
  try {
    data = JSON.parse(payload);
  } catch {
    return { ok: false, reason: 'malformed' };
  }

  let current = version;
  while (current < targetVersion) {
    const migrate = migrations[current];
    if (!migrate) {
      return {
        ok: false,
        reason: 'unsupported-version',
        detail: `缺少 ${current} → ${current + 1} 的迁移`,
      };
    }
    data = migrate(data);
    current += 1;
  }

  if (typeof data === 'object' && data !== null && !Array.isArray(data)) {
    data = { ...(data as Record<string, unknown>), version: targetVersion };
  }

  const parsed = GameStateSchema.safeParse(data);
  if (!parsed.success) {
    return {
      ok: false,
      reason: 'invalid-payload',
      detail: parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '),
    };
  }

  return { ok: true, state: parsed.data };
}

export function writeSave(store: KeyValueStore, state: GameState, savedAt: number): void {
  store.setItem(SAVE_KEY, encodeSave(state, savedAt));
}

export function readSave(store: KeyValueStore): LoadResult {
  const text = store.getItem(SAVE_KEY);
  if (text === null) return { ok: false, reason: 'empty' };
  return decodeSave(text);
}
