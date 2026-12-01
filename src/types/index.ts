import type {
  BuildingFootprint,
  HeightmapMetadata,
  RoadsPathsData,
  ZonesData,
} from '../world/geodata';

export type { LandmarkAnchor, ZoneDef } from '../world/geodata';
export type { PlayerState } from '../player';

/** Fully local, pre-baked world data; no browser geospatial API requests. */
export interface WorldData {
  heightmap: Float32Array;
  metadata: HeightmapMetadata;
  buildings: BuildingFootprint[];
  roadsPaths: RoadsPathsData;
  zones: ZonesData;
}
