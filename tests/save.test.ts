import { describe, expect, it } from 'vitest';
import {
  SAVE_KEY,
  SAVE_MAGIC,
  checksumOf,
  decodeSave,
  encodeSave,
  readSave,
  writeSave,
  type KeyValueStore,
} from '../src/core/save';
import { createInitialState } from '../src/core/state';
import { SCHEMA_VERSION } from '../src/core/version';

function newState() {
  return createInitialState({
    seed: 20261211,
    pathId: 'sect',
    daotuId: 'lianqi',
    startNode: 'node_gate',
    knownNodes: ['node_market'],
    now: 1000,
  });
}

function envelopeOf(version: number, payload: unknown): string {
  const text = JSON.stringify(payload);
  return JSON.stringify({ magic: SAVE_MAGIC, version, checksum: checksumOf(text), payload: text });
}

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

describe('存档', () => {
  it('编码解码往返一致', () => {
    const state = newState();
    const result = decodeSave(encodeSave(state, 2000));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.state).toEqual({ ...state, savedAt: 2000 });
  });

  it('通过存储读写往返一致', () => {
    const store = memoryStore();
    const state = newState();
    writeSave(store, state, 3000);
    expect(store.data.has(SAVE_KEY)).toBe(true);

    const result = readSave(store);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.state).toEqual({ ...state, savedAt: 3000 });
  });

  it('空存档返回 empty', () => {
    expect(decodeSave('')).toEqual({ ok: false, reason: 'empty' });
    expect(decodeSave('   ')).toEqual({ ok: false, reason: 'empty' });
    expect(readSave(memoryStore())).toEqual({ ok: false, reason: 'empty' });
  });

  it('非法 JSON 返回 malformed', () => {
    expect(decodeSave('这不是 JSON')).toEqual({ ok: false, reason: 'malformed' });
  });

  it('非存档结构返回 not-a-save', () => {
    expect(decodeSave(JSON.stringify({ magic: 'other' }))).toEqual({ ok: false, reason: 'not-a-save' });
    expect(decodeSave(JSON.stringify([1, 2, 3]))).toEqual({ ok: false, reason: 'not-a-save' });
  });

  it('信封字段缺失返回 malformed', () => {
    expect(decodeSave(JSON.stringify({ magic: SAVE_MAGIC }))).toEqual({ ok: false, reason: 'malformed' });
  });

  it('载荷被篡改时校验和不匹配', () => {
    const text = encodeSave(newState(), 2000);
    const envelope = JSON.parse(text) as { payload: string };
    envelope.payload = envelope.payload.replace('"day":0', '"day":999');
    expect(decodeSave(JSON.stringify(envelope))).toEqual({ ok: false, reason: 'checksum-mismatch' });
  });

  it('未来版本返回 unsupported-version', () => {
    const result = decodeSave(envelopeOf(99, newState()));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('unsupported-version');
  });

  it('结构不合法返回 invalid-payload', () => {
    const result = decodeSave(envelopeOf(1, { hello: 'world' }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('invalid-payload');
      expect(result.detail).toBeTruthy();
    }
  });

  it('迁移链按版本顺序执行', () => {
    const state = newState();
    const result = decodeSave(envelopeOf(1, state), {
      targetVersion: 2,
      migrations: {
        1: (payload) => ({ ...(payload as object), version: 2, flags: { migrated: 1 } }),
      },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state.version).toBe(2);
      expect(result.state.flags.migrated).toBe(1);
    }
  });

  it('缺少迁移函数时返回 unsupported-version', () => {
    const result = decodeSave(envelopeOf(1, newState()), { targetVersion: 2, migrations: {} });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('unsupported-version');
      expect(result.detail).toContain('缺少 1 → 2');
    }
  });

  it('第一版存档经内置迁移补齐新字段', () => {
    const legacy = { ...newState() } as Record<string, unknown>;
    delete legacy.xiuwei;
    delete legacy.eventLog;
    delete legacy.pendingEvent;

    const result = decodeSave(envelopeOf(1, legacy));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.xiuwei).toBe(0);
    expect(result.state.eventLog).toEqual({});
    expect(result.state.pendingEvent).toBeNull();
  });

  it('每个历史版本都能迁移到当前版本', () => {
    for (let version = 1; version <= SCHEMA_VERSION; version++) {
      const result = decodeSave(envelopeOf(version, newState()));
      expect(result.ok, `版本 ${version} 应可迁移`).toBe(true);
      if (!result.ok) continue;
      expect(result.state.version).toBe(SCHEMA_VERSION);
    }
  });

  it('版本 15 的待决事件迁移补齐 conflict 字段', () => {
    const legacy = newState();
    legacy.pendingEvent = {
      eventId: 'ev_pending',
      remainingDays: 1,
      pools: ['test'],
      cultivation: 0,
      eventChance: 0,
      minGap: 0,
      npcName: null,
    };
    const result = decodeSave(envelopeOf(15, legacy));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.pendingEvent?.conflict).toBeNull();
  });

  it('版本 16 迁移补齐 formations 字段', () => {
    const legacy = newState() as unknown as Record<string, unknown>;
    delete legacy.formations;
    const result = decodeSave(envelopeOf(16, legacy));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.formations).toEqual({});
  });

  it('版本 17 迁移补齐 puppets 字段', () => {
    const legacy = newState() as unknown as Record<string, unknown>;
    delete legacy.puppets;
    const result = decodeSave(envelopeOf(17, legacy));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.puppets).toEqual({});
  });

  it('版本 18 迁移补齐 bonded 字段', () => {
    const legacy = newState() as unknown as Record<string, unknown>;
    delete legacy.bonded;
    const result = decodeSave(envelopeOf(18, legacy));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.bonded).toBeNull();
  });

  it('存档往返保留本命法器记录（v19）', () => {
    const state = newState();
    const bonded = { ...state, bonded: { uid: 'i1', nurture: 12 } };
    const result = decodeSave(encodeSave(bonded, 4000));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.bonded).toEqual({ uid: 'i1', nurture: 12 });
  });

  it('版本 19 迁移补齐法宝槽与冲突冷却字段', () => {
    const legacy = newState() as unknown as Record<string, unknown>;
    legacy.equipment = { weapon: 'i2' };
    legacy.pendingEvent = {
      eventId: 'ev_pending',
      remainingDays: 1,
      pools: ['test'],
      cultivation: 0,
      eventChance: 0,
      minGap: 0,
      npcName: null,
      conflict: { round: 2, enemyHp: 3, intentIndex: 1, used: [0] },
    };
    const result = decodeSave(envelopeOf(19, legacy));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.equipment).toEqual({ weapon: 'i2', artifact: null });
    expect(result.state.pendingEvent?.conflict).toMatchObject({
      round: 2,
      enemyHp: 3,
      intentIndex: 1,
      used: [0],
      cooldowns: {},
    });
  });

  it('版本 21 迁移补齐本地沙盒循环字段（v22）', () => {
    const legacy = newState() as unknown as Record<string, unknown>;
    delete legacy.localRenown;
    delete legacy.commissions;
    delete legacy.localIncidents;
    const result = decodeSave(envelopeOf(21, legacy));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.localRenown).toEqual({});
    expect(result.state.commissions).toEqual({});
    expect(result.state.localIncidents).toEqual({});
  });

  it('存档往返保留地方声望、委托记录与地方事件触发日（v22）', () => {
    const state = newState();
    const enriched = {
      ...state,
      localRenown: { sj_clan: 18 },
      commissions: {
        cm_sj_test: {
          status: 'cooldown' as const,
          progress: {},
          acceptedDay: 12,
          readyDay: 20,
          completedCount: 2,
        },
        cm_sj_active: {
          status: 'active' as const,
          progress: { t_talk: 1 },
          acceptedDay: 15,
          completedCount: 0,
        },
      },
      localIncidents: { li_sj_test: 33 },
    };
    const result = decodeSave(encodeSave(enriched, 6000));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.localRenown).toEqual({ sj_clan: 18 });
    expect(result.state.commissions).toEqual(enriched.commissions);
    expect(result.state.localIncidents).toEqual({ li_sj_test: 33 });
  });

  it('版本 22 迁移补齐 tipsSeen（v23）', () => {
    const legacy = newState() as unknown as Record<string, unknown>;
    delete legacy.tipsSeen;
    const result = decodeSave(envelopeOf(22, legacy));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.tipsSeen).toEqual([]);
  });

  it('存档往返保留已读首次提示（v23）', () => {
    const state = newState();
    const result = decodeSave(encodeSave({ ...state, tipsSeen: ['tip_a', 'tip_b'] }, 6000));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.tipsSeen).toEqual(['tip_a', 'tip_b']);
  });

  it('版本 20 迁移补齐轮回 meta 字段', () => {
    const legacy = newState() as unknown as Record<string, unknown>;
    delete legacy.legacy;
    delete legacy.legacyRanks;
    delete legacy.achievements;
    const result = decodeSave(envelopeOf(20, legacy));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.legacy).toBe(0);
    expect(result.state.legacyRanks).toEqual({});
    expect(result.state.achievements).toEqual({});
  });

  it('存档往返保留道韵、传承阶数与目标解锁记录（v21）', () => {
    const state = newState();
    const enriched = {
      ...state,
      legacy: 9,
      legacyRanks: { legacy_linggen: 2 },
      achievements: { goal_realm_zhuji: 360, goal_codex_items: 500 },
    };
    const result = decodeSave(encodeSave(enriched, 6000));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.legacy).toBe(9);
    expect(result.state.legacyRanks).toEqual({ legacy_linggen: 2 });
    expect(result.state.achievements).toEqual({ goal_realm_zhuji: 360, goal_codex_items: 500 });
  });

  it('存档往返保留法宝槽与冲突冷却记录（v20）', () => {
    const state = newState();
    const enriched = {
      ...state,
      equipment: { weapon: 'i1', artifact: 'i2' },
      pendingEvent: {
        eventId: 'ev_pending',
        remainingDays: 0,
        pools: [],
        cultivation: 0,
        eventChance: 0,
        minGap: 0,
        npcName: null,
        conflict: {
          round: 3,
          enemyHp: 4,
          intentIndex: 1,
          used: [0],
          cooldowns: { 'tech:tech_sword_heart': 4, 'item:item_calm_talisman': 5 },
        },
      },
    };
    const result = decodeSave(encodeSave(enriched, 5000));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.equipment).toEqual({ weapon: 'i1', artifact: 'i2' });
    expect(result.state.pendingEvent?.conflict?.cooldowns).toEqual({
      'tech:tech_sword_heart': 4,
      'item:item_calm_talisman': 5,
    });
  });

  it('版本 23 迁移补齐 clues / expedition / strategy 三字段（v24）', () => {
    const legacy = newState() as unknown as Record<string, unknown>;
    delete legacy.clues;
    delete legacy.expedition;
    delete legacy.strategy;
    const result = decodeSave(envelopeOf(23, legacy));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.clues).toEqual([]);
    expect(result.state.expedition).toBeNull();
    expect(result.state.strategy).toEqual({ enabled: false, rules: [] });
    expect(result.state.version).toBe(24);
  });

  it('存档往返保留线索、远航秘境进行态与自律策略（v24）', () => {
    const state = {
      ...newState(),
      clues: ['clue_cm_mist_reef'],
      expedition: {
        id: 'exp_cm_abyss',
        entryNode: 'node_cm_harbor',
        layer: 2,
        maxLayers: 3,
        affixId: 'yinSha' as const,
        nodes: [
          { key: 'n0', pool: 'cm_exp_l2a', done: true },
          { key: 'n1', pool: 'cm_exp_l2b', done: false },
        ],
        stash: [{ defId: 'item_qi_pill', count: 2 }],
      },
      strategy: {
        enabled: true,
        rules: [
          {
            id: 'sr_1',
            enabled: true,
            when: { metric: 'dandu' as const, op: 'gte' as const, value: 50 },
            action: { type: 'useItem' as const, defId: 'item_calm_pill' },
          },
          {
            id: 'sr_2',
            enabled: false,
            when: { metric: 'xianliRatio' as const, op: 'lte' as const, value: 0.3 },
            action: { type: 'setPersistent' as const, actionId: 'seclude' },
          },
        ],
      },
    };
    const result = decodeSave(encodeSave(state, 7000));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.clues).toEqual(state.clues);
    expect(result.state.expedition).toEqual(state.expedition);
    expect(result.state.strategy).toEqual(state.strategy);
  });

  it('strategy.rules 超过 8 条时校验拒绝（v24）', () => {
    const state = newState();
    const rules = Array.from({ length: 9 }, (_, index) => ({
      id: `sr_${index}`,
      enabled: true,
      when: { metric: 'dandu' as const, op: 'gte' as const, value: 50 },
      action: { type: 'useItem' as const, defId: 'item_calm_pill' },
    }));
    expect(decodeSave(encodeSave({ ...state, strategy: { enabled: true, rules } }, 7000)).ok).toBe(false);
  });
});
