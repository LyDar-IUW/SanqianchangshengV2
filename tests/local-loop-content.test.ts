import { describe, expect, it } from 'vitest';
import { loadWorld } from '../src/content';
import { presentEvent } from '../src/core/event';
import {
  acceptCommission,
  commissionView,
  incidentView,
  matchIncident,
  syncCommissions,
} from '../src/core/local-loop';
import { createInitialState, type GameState } from '../src/core/state';
import type { World } from '../src/core/world';

const shijia = loadWorld('shijia');
const yinshi = loadWorld('yinshi');
const sect = loadWorld('sect');

function base(world: World, pathId: string, startNode: string, knownNodes: string[]): GameState {
  return createInitialState({
    seed: 3113,
    pathId,
    daotuId: 'lianqi',
    startNode,
    knownNodes,
    now: 0,
  });
}

const met = { relation: 10, lastSeenDay: 0, alive: true, deathDay: null };

describe('C-020 两图本地循环内容（Qoder 落盘验收）', () => {
  it('世家 1 阵营 / 6 委托 / 3 地方事件；人间 2 阵营 / 7 委托 / 3 地方事件；其余四图无循环内容', () => {
    expect(shijia.loops.factions.map((f) => f.id)).toEqual(['sj_clan']);
    expect(shijia.loops.commissions).toHaveLength(6);
    expect(shijia.loops.incidents.map((i) => i.id)).toEqual([
      'li_sj_clan_ritual',
      'li_sj_garden_rotation',
      'li_sj_clan_vault_audit',
    ]);
    expect(yinshi.loops.factions.map((f) => f.id)).toEqual(['rj_bounty', 'rj_guild']);
    expect(yinshi.loops.commissions).toHaveLength(7);
    expect(yinshi.loops.incidents).toHaveLength(3);
    for (const id of ['sect', 'sanxiu', 'xiandao', 'xingmo']) {
      const other = loadWorld(id as Parameters<typeof loadWorld>[0]);
      expect(other.loops.factions).toHaveLength(0);
      expect(other.loops.commissions).toHaveLength(0);
      expect(other.loops.incidents).toHaveLength(0);
    }
  });

  it('世家「族务·库房点收」：藏库接取 → 交谈老周 → 抵达货栈自动交付并加陈氏族望', () => {
    const state = {
      ...base(shijia, 'shijia', 'node_sj_vault', ['node_sj_estate', 'node_sj_villa', 'node_sj_huozhan']),
      day: 20,
      localRenown: { sj_clan: 5 },
      npcs: { npc_sj_steward: met },
    };
    const def = shijia.loops.commissions.find((c) => c.id === 'cm_sj_vault_count');
    expect(def).toBeDefined();
    if (!def) return;

    expect(commissionView(state, shijia, def).status).toBe('available');
    const accepted = acceptCommission(state, shijia, def.id);
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;

    const talked = syncCommissions(accepted.state, shijia, { kind: 'talk', npc: 'npc_sj_steward' });
    expect(talked.completed).toEqual([]);
    expect(talked.state.commissions[def.id]?.progress).toMatchObject({ t_talk: 1, t_reach: 0 });

    const arrived = syncCommissions(talked.state, shijia, { kind: 'travel', node: 'node_sj_huozhan' });
    expect(arrived.completed.map((c) => c.id)).toEqual(['cm_sj_vault_count']);
    expect(arrived.state.commissions[def.id]).toMatchObject({
      status: 'cooldown',
      readyDay: 25,
      completedCount: 1,
    });
    expect(arrived.state.localRenown.sj_clan).toBe(8);
    expect(arrived.state.attrs.lingshi).toBe(34);
  });

  it('人间双阵营委托前置：悬赏县城可接；商路护货需先结识老艄公并到渡口', () => {
    const state = {
      ...base(yinshi, 'yinshi', 'node_rj_county', ['node_rj_post', 'node_rj_ferry', 'node_rj_market']),
      day: 40,
      localRenown: { rj_bounty: 10, rj_guild: 25 },
      npcs: { npc_rj_magistrate: met, npc_rj_apothecary: met },
    };
    const errand = yinshi.loops.commissions.find((c) => c.id === 'cm_rj_county_errand');
    const guildFerry = yinshi.loops.commissions.find((c) => c.id === 'cm_rj_guild_ferry');
    expect(errand && commissionView(state, yinshi, errand).status).toBe('available');
    expect(guildFerry && commissionView(state, yinshi, guildFerry)).toMatchObject({ status: 'locked', block: 'npc' });

    const atFerry = { ...state, location: 'node_rj_ferry', npcs: { ...state.npcs, npc_rj_boatman: met } };
    expect(guildFerry && commissionView(atFerry, yinshi, guildFerry).status).toBe('available');
  });

  it('人间地方事件按行动 / 地点 / 声望匹配：县城游历、集市交易、药圃耕作', () => {
    const state = {
      ...base(yinshi, 'yinshi', 'node_rj_county', ['node_rj_market', 'node_rj_yaopu']),
      day: 40,
      localRenown: { rj_bounty: 10, rj_guild: 25 },
    };
    expect(matchIncident(state, yinshi, 'visit')?.id).toBe('li_rj_county_notice');
    expect(matchIncident(state, yinshi, 'trade')).toBeNull();
    expect(matchIncident({ ...state, location: 'node_rj_market' }, yinshi, 'trade')?.id).toBe('li_rj_market_bargain');
    expect(incidentView({ ...state, location: 'node_rj_yaopu' }, yinshi, yinshi.loops.incidents[2]!)).toMatchObject({
      status: 'locked',
      block: 'renown',
    });
  });

  it('世家地方事件选项条件 renown.sj_clan >= 45 控制「代读祭文」出现', () => {
    const ritual = shijia.events.find((event) => event.id === 'ev_sj_clan_ritual');
    expect(ritual).toBeDefined();
    if (!ritual) return;
    const baseState = base(shijia, 'shijia', 'node_sj_estate', []);
    const low = presentEvent(
      { ...baseState, localRenown: { sj_clan: 25 } },
      ritual,
      '云麓祖宅',
      '陈族老',
      null,
      shijia,
    );
    const high = presentEvent(
      { ...baseState, localRenown: { sj_clan: 45 } },
      ritual,
      '云麓祖宅',
      '陈族老',
      null,
      shijia,
    );
    expect(low.choices.some((choice) => choice.label.includes('代读祭文'))).toBe(false);
    expect(high.choices.some((choice) => choice.label.includes('代读祭文'))).toBe(true);
    expect(low.choices.some((choice) => choice.label.includes('自添祭礼'))).toBe(true);
  });
});
