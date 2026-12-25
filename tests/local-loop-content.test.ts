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

const sect = loadWorld('sect');
const shijia = loadWorld('shijia');
const yinshi = loadWorld('yinshi');
const huangyuan = loadWorld('sanxiu');
const cangming = loadWorld('xiandao');
const xingxu = loadWorld('xingmo');

const ALL_WORLDS: { pathId: NonNullable<Parameters<typeof loadWorld>[0]>; world: World; faction: string }[] = [
  { pathId: 'sect', world: sect, faction: 'ls_sect' },
  { pathId: 'shijia', world: shijia, faction: 'sj_clan' },
  { pathId: 'yinshi', world: yinshi, faction: 'rj_bounty' },
  { pathId: 'sanxiu', world: huangyuan, faction: 'hy_road' },
  { pathId: 'xiandao', world: cangming, faction: 'cm_sea' },
  { pathId: 'xingmo', world: xingxu, faction: 'xx_credit' },
];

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

function lingshiRewardOf(def: (typeof sect.loops.commissions)[number]): number {
  return def.rewards.reduce(
    (sum, effect) =>
      effect.target === 'g.attrs.lingshi' && effect.op === 'add' && typeof effect.value === 'number'
        ? sum + effect.value
        : sum,
    0,
  );
}

describe('C-020 六图本地循环内容（Qoder 落盘验收）', () => {
  it('六图循环装配：灵山 1/5/3、世家 1/6/3、人间 2/7/3、荒原 1/5/3、沧溟 1/5/3、星墟 1/5/3（阵营 / 委托 / 地方事件）', () => {
    expect(sect.loops.factions.map((f) => f.id)).toEqual(['ls_sect']);
    expect(sect.loops.commissions).toHaveLength(5);
    expect(sect.loops.incidents).toHaveLength(3);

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

    expect(huangyuan.loops.factions.map((f) => f.id)).toEqual(['hy_road']);
    expect(huangyuan.loops.commissions).toHaveLength(5);
    expect(huangyuan.loops.incidents).toHaveLength(3);

    expect(cangming.loops.factions.map((f) => f.id)).toEqual(['cm_sea']);
    expect(cangming.loops.commissions).toHaveLength(5);
    expect(cangming.loops.incidents).toHaveLength(3);

    expect(xingxu.loops.factions.map((f) => f.id)).toEqual(['xx_credit']);
    expect(xingxu.loops.commissions).toHaveLength(5);
    expect(xingxu.loops.incidents).toHaveLength(3);

    for (const { world } of ALL_WORLDS) {
      for (const faction of world.loops.factions) {
        expect(faction.tiers.map((tier) => tier.value)).toEqual([0, 10, 25, 45]);
      }
      for (const commission of world.loops.commissions) {
        expect(commission.tasks.length).toBeGreaterThan(0);
        expect(commission.renown ?? 0).toBeGreaterThan(0);
        if (!commission.once) expect(commission.cooldownDays ?? 0).toBeGreaterThan(0);
      }
      for (const incident of world.loops.incidents) {
        expect(world.events.some((event) => event.id === incident.eventId)).toBe(true);
        expect(incident.action).toBeTruthy();
        expect(incident.node).toBeTruthy();
      }
    }
  });

  it('六图首条委托均可接取，并经 talk → 异点 reach 自动交付与冷却', () => {
    for (const { world, pathId } of ALL_WORLDS) {
      const def = world.loops.commissions[0];
      expect(def, pathId).toBeDefined();
      if (!def) continue;
      const talkTask = def.tasks.find((task) => task.type === 'talk');
      const reachTask = def.tasks.find((task) => task.type === 'reach');
      expect(talkTask, `${pathId} 首委托应有 talk 步骤`).toBeDefined();
      expect(reachTask, `${pathId} 首委托应有 reach 步骤`).toBeDefined();
      if (!talkTask || !reachTask) continue;
      expect(reachTask.node).not.toBe(def.node);

      const initial = {
        ...base(world, pathId, def.node ?? world.startNode, [reachTask.node ?? '']),
        day: 10,
        localRenown: { [def.faction]: 30 },
        npcs: talkTask.npc ? { [talkTask.npc]: met } : {},
      };
      expect(commissionView(initial, world, def).status, `${pathId}/${def.id}`).toBe('available');
      const accepted = acceptCommission(initial, world, def.id);
      expect(accepted.ok, `${pathId}/${def.id}`).toBe(true);
      if (!accepted.ok) continue;

      const talked = syncCommissions(accepted.state, world, { kind: 'talk', npc: talkTask.npc ?? '' });
      expect(talked.completed, `${pathId}/${def.id}`).toEqual([]);
      expect(talked.state.commissions[def.id]?.progress[talkTask.id], `${pathId}/${def.id}`).toBe(talkTask.count);

      const arrived = syncCommissions(talked.state, world, { kind: 'travel', node: reachTask.node ?? '' });
      expect(arrived.completed.map((item) => item.id), `${pathId}/${def.id}`).toEqual([def.id]);
      expect(arrived.state.commissions[def.id]).toMatchObject({
        status: 'cooldown',
        readyDay: 10 + (def.cooldownDays ?? 0),
        completedCount: 1,
      });
      expect(arrived.state.localRenown[def.faction]).toBe(30 + (def.renown ?? 0));
      expect(arrived.state.attrs.lingshi).toBe(initial.attrs.lingshi + lingshiRewardOf(def));
    }
  });

  it('六图首条地方事件：声望不足锁定，达门槛后在对应地点执行对应行动即可匹配', () => {
    for (const { world, pathId } of ALL_WORLDS) {
      const incident = world.loops.incidents[0];
      expect(incident, pathId).toBeDefined();
      if (!incident) continue;
      const minRenown = incident.minRenown ?? 0;
      expect(minRenown, pathId).toBeGreaterThan(0);
      const atSpot = base(world, pathId, incident.node ?? world.startNode, []);
      const low = { ...atSpot, localRenown: { [incident.faction]: minRenown - 1 } };
      expect(incidentView(low, world, incident), `${pathId}/${incident.id} 低声望`).toMatchObject({
        status: 'locked',
        block: 'renown',
      });
      const unlocked = { ...atSpot, localRenown: { [incident.faction]: minRenown } };
      expect(incidentView(unlocked, world, incident), `${pathId}/${incident.id} 达门槛`).toMatchObject({ status: 'ready' });
      expect(matchIncident(unlocked, world, incident.action ?? ''), `${pathId}/${incident.id}`).toBe(incident);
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
