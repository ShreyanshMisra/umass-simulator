import { sampleGrid, sampleHeight } from './elevation';
import type { HeightmapMetadata, Point, Polygon } from './geodata';

/** A negative distance is outside this ring. The sign is independent of winding. */
export function ringDistance(x: number, z: number, ring: Point[]): number {
  let inside = false;
  let nearestSq = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j]!, [bx, bz] = ring[i]!;
    const dx = bx - ax, dz = bz - az;
    if ((az > z) !== (bz > z) && x < ax + (z - az) * dx / dz) inside = !inside;
    const lengthSq = dx * dx + dz * dz;
    const t = lengthSq ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSq)) : 0;
    nearestSq = Math.min(nearestSq, (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2);
  }
  return (inside ? 1 : -1) * Math.sqrt(nearestSq);
}

function recessPond(heights: Float32Array, meta: HeightmapMetadata, polygon: Polygon): void {
  const [shore, ...islands] = polygon;
  if (!shore?.length) return;
  let xMin = Infinity, xMax = -Infinity, zMin = Infinity, zMax = -Infinity;
  for (const [x, z] of shore) {
    xMin = Math.min(xMin, x); xMax = Math.max(xMax, x);
    zMin = Math.min(zMin, z); zMax = Math.max(zMax, z);
  }
  const colMin = Math.max(0, Math.ceil((xMin - meta.xMin) / meta.stepX));
  const colMax = Math.min(meta.width - 1, Math.floor((xMax - meta.xMin) / meta.stepX));
  const rowMin = Math.max(0, Math.ceil((zMin - meta.zMin) / meta.stepZ));
  const rowMax = Math.min(meta.height - 1, Math.floor((zMax - meta.zMin) / meta.stepZ));
  for (let row = rowMin; row <= rowMax; row++) {
    const z = meta.zMin + row * meta.stepZ;
    for (let col = colMin; col <= colMax; col++) {
      const x = meta.xMin + col * meta.stepX;
      let distance = ringDistance(x, z, shore);
      for (const island of islands) distance = Math.min(distance, -ringDistance(x, z, island));
      if (distance > 0) {
        const t = Math.min(1, distance / 16);
        const index = row * meta.width + col;
        heights[index] = heights[index]! - 3 * t * t * (3 - 2 * t);
      }
    }
  }
}

/** Local metres, +Y up. Grid nodes drive both rendering and continuous physics queries. */
export function computePondLevel(shore: Point[], samples: Float32Array, meta: HeightmapMetadata): number {
  const heights = shore.map(([x, z]) => sampleHeight(samples, meta, x, z));
  heights.sort((a, b) => a - b);
  return heights[Math.floor(heights.length * 0.08)]!;
}

export function createPondWaterSampler(
  pond: Polygon[],
  samples?: Float32Array,
  metadata?: HeightmapMetadata,
) {
  const pools: {
    outer: Point[];
    holes: Point[][];
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    level: number;
  }[] = [];
  for (const [outer, ...holes] of pond) {
    if (!outer?.length) continue;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of outer) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const level = samples && metadata ? computePondLevel(outer, samples, metadata) : 0;
    pools.push({ outer, holes, minX, maxX, minZ, maxZ, level });
  }
  return function waterLevelAt(x: number, z: number): number | undefined {
    for (const pool of pools) {
      if (x < pool.minX || x > pool.maxX || z < pool.minZ || z > pool.maxZ) continue;
      let d = ringDistance(x, z, pool.outer);
      for (const hole of pool.holes) d = Math.min(d, -ringDistance(x, z, hole));
      if (d > 0) return pool.level;
    }
    return undefined;
  };
}

/** Local metres, +Y up. Grid nodes drive both rendering and continuous physics queries. */
export function createTerrainSampler(samples: Float32Array, meta: HeightmapMetadata, pond: Polygon[] = []) {
  const { width, height, xMin, zMin, stepX, stepZ } = meta;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2 ||
      samples.length !== width * height || !(stepX > 0 && stepZ > 0)) {
    throw new Error('Invalid terrain grid dimensions or spacing');
  }
  const elevations = pond.length ? samples.slice() : samples;
  for (const polygon of pond) recessPond(elevations, meta, polygon);

  // Central differences inland, one-sided differences at the map boundary.
  const slopesX = new Float32Array(samples.length), slopesZ = new Float32Array(samples.length);
  for (let row = 0; row < height; row++) {
    const north = Math.max(0, row - 1), south = Math.min(height - 1, row + 1);
    for (let col = 0; col < width; col++) {
      const west = Math.max(0, col - 1), east = Math.min(width - 1, col + 1);
      const i = row * width + col;
      slopesX[i] = (elevations[row * width + east]! - elevations[row * width + west]!) / ((east - west) * stepX);
      slopesZ[i] = (elevations[south * width + col]! - elevations[north * width + col]!) / ((south - north) * stepZ);
    }
  }
  return {
    elevations,
    /** Ground slopes at each grid node, for building meshes without resampling. */
    slopesX, slopesZ,
    getTerrainHeight(x: number, z: number) { return sampleHeight(elevations, meta, x, z); },
    getTerrainNormal(x: number, z: number) {
      const col = (x - xMin) / stepX, row = (z - zMin) / stepZ;
      const nx = -sampleGrid(slopesX, width, height, col, row);
      const nz = -sampleGrid(slopesZ, width, height, col, row);
      const length = Math.hypot(nx, 1, nz);
      return { x: nx / length, y: 1 / length, z: nz / length };
    },
  };
}

export type TerrainSampler = ReturnType<typeof createTerrainSampler>;
