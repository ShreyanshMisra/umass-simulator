import { BufferAttribute, BufferGeometry, Mesh, MeshLambertMaterial } from 'three';
import { patchHorizonFog, type SurfaceOptions } from '../engine/horizon-fog';
import type { HeightmapMetadata } from './geodata';
import { buildRoadGeometry, type Road, type RoadGeometry, type Surface } from './road-geometry';
import type { TerrainSampler } from './terrain-sampler';

export { findRoadCrossings, MARKED_AVENUES, roadWidth, SURFACE_BIAS, type CrosswalkSite, type Road, type RoadGeometry, type Surface } from './road-geometry';

/** Asphalt is coarse and dark-grained, concrete is trowelled smooth, brick has a fired sheen. */
const PAVING = {
  asphalt: { rough: 0.86, grain: 1 }, concrete: { rough: 0.8, grain: 0.62 },
  brick: { rough: 0.74, grain: 0.8 }, dirt: { rough: 0.97, grain: 1 },
} as const satisfies Record<Surface, SurfaceOptions>;

export function createRoadMeshes(roads: Road[], meta: HeightmapMetadata, sampler: TerrainSampler) {
  return roadMeshes(buildRoadGeometry(roads, meta, sampler));
}

export function roadMeshes(built: RoadGeometry[]) {
  return built.map(({ surface, positions, normals, colors, indices }) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new BufferAttribute(normals, 3));
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.setIndex(new BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();
    // Deterministic priorities keep crossings between unlike surfaces stable.
    const priority = { asphalt: 4, brick: 3, concrete: 2, dirt: 1 }[surface];
    const material = patchHorizonFog(new MeshLambertMaterial({
      vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -priority,
    }), { ...PAVING[surface], receiver: true });
    const mesh = new Mesh(geometry, material);
    mesh.name = 'Paths - ' + surface;
    mesh.receiveShadow = true;
    mesh.renderOrder = priority;
    return mesh;
  });
}
