import { buildMap, type MapGraph } from '../core/map';
import mapFile from './map/lingshan.json';
import { MapFileSchema } from './schema';

export interface World {
  realmId: string;
  realmName: string;
  startNode: string;
  map: MapGraph;
}

export function loadWorld(): World {
  const parsed = MapFileSchema.parse(mapFile);
  return {
    realmId: parsed.id,
    realmName: parsed.name,
    startNode: parsed.startNode,
    map: buildMap(parsed.nodes),
  };
}
