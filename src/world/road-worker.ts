import type { HeightmapMetadata, Polygon } from './geodata';
import { buildRoadGeometry, type Road } from './road-geometry';
import { createTerrainSampler } from './terrain-sampler';

export interface RoadJob { samples: Float32Array; meta: HeightmapMetadata; roads: Road[]; pond: Polygon[] }

self.onmessage = ({ data }: MessageEvent<RoadJob>) => {
  const built = buildRoadGeometry(data.roads, data.meta, createTerrainSampler(data.samples, data.meta, data.pond));
  self.postMessage(built, { transfer: built.flatMap(b => [b.positions.buffer, b.normals.buffer, b.colors.buffer, b.indices.buffer]) });
};
