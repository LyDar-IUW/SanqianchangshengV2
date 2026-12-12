import { describe, expect, it } from 'vitest';
import { PATHS, loadWorld } from '../src/content';
import { xianliMax, faliMax } from '../src/core/balance';
import { shortestPath } from '../src/core/map';
import { createInitialState } from '../src/core/state';

/**
 * M2 的门槛：六条仙途都必须能载入并开局。
 * 这些用例把「地图、事件、任务、人物是否齐备」固定成可执行的断言，
 * 避免只靠人工点点看。
 */
describe('六条仙途', () => {
  it('声明了六条仙途，且地图各不相同', () => {
    expect(PATHS.length).toBe(6);
    const maps = new Set(PATHS.map((path) => path.map));
    expect(maps.size).toBe(PATHS.length);
  });

  for (const path of PATHS) {
    describe(path.name, () => {
      const world = loadWorld(path.id);

      it('能载入世界，且地图与仙途对应', () => {
        expect(world.pathId).toBe(path.id);
        expect(world.realmName.length).toBeGreaterThan(0);
      });

      /** 样板扩容后灵山主图按蓝图可到 18 个地点；上限放宽到 25，仍能拦住"一图塞几十个节点" */
      it('首版地点数在 8–25 之间', () => {
        expect(Object.keys(world.map.nodes).length).toBeGreaterThanOrEqual(8);
        expect(Object.keys(world.map.nodes).length).toBeLessThanOrEqual(25);
      });

      it('起始地点存在，且所有地点从起点可达', () => {
        expect(world.map.nodes[world.startNode]).toBeDefined();
        for (const node of Object.values(world.map.nodes)) {
          expect(shortestPath(world.map, world.startNode, node.id)).not.toBeNull();
        }
      });

      it('起始地点至少提供一个可见行动', () => {
        const actions = world.map.nodes[world.startNode]?.actions ?? [];
        expect(actions.length).toBeGreaterThan(0);
        for (const actionId of actions) expect(world.actions[actionId]).toBeDefined();
      });

      it('开局按仙途给出初始资源', () => {
        const state = createInitialState({
          seed: 20261211,
          pathId: world.pathId,
          daotuId: 'lianqi',
          startNode: world.startNode,
          knownNodes: [],
          initial: world.initial,
          now: 0,
        });

        expect(state.pathId).toBe(path.id);
        expect(state.location).toBe(world.startNode);
        expect(state.attrs.lingshi).toBe(path.lingshi);
        expect(state.attrs.xianli).toBeCloseTo(xianliMax(0) * path.xianli, 5);
        expect(state.attrs.fali).toBeCloseTo(faliMax(0) * path.fali, 5);
      });
    });
  }
});
