import type { HeightmapMetadata, Polygon } from '../src/world/geodata';
import { ringDistance } from '../src/world/terrain-sampler';

/** Suppress lidar water jitter before the runtime sampler carves the pond bed.
 * Preserve the measured bank and island, feathering over two grid intervals.
 */
export function flattenPond(samples: Float32Array, meta: HeightmapMetadata, polygon: Polygon) {
  const [shore, ...islands] = polygon;
  if (!shore?.length) throw new Error('Campus Pond shoreline is empty.');
  const xs = shore.map(p => p[0]), zs = shore.map(p => p[1]);
  const colMin = Math.max(0, Math.ceil((Math.min(...xs) - meta.xMin) / meta.stepX));
  const colMax = Math.min(meta.width - 1, Math.floor((Math.max(...xs) - meta.xMin) / meta.stepX));
  const rowMin = Math.max(0, Math.ceil((Math.min(...zs) - meta.zMin) / meta.stepZ));
  const rowMax = Math.min(meta.height - 1, Math.floor((Math.max(...zs) - meta.zMin) / meta.stepZ));
  const feather = 2 * Math.max(meta.stepX, meta.stepZ);
  const wet: { index: number; distance: number }[] = [];
  const interior: number[] = [];
  for (let row = rowMin; row <= rowMax; row++) {
    for (let col = colMin; col <= colMax; col++) {
      const x = meta.xMin + col * meta.stepX, z = meta.zMin + row * meta.stepZ;
      let distance = ringDistance(x, z, shore);
      for (const island of islands) distance = Math.min(distance, -ringDistance(x, z, island));
      if (distance <= 0) continue;
      const index = row * meta.width + col;
      wet.push({ index, distance });
      if (distance >= feather) interior.push(samples[index]!);
    }
  }
  if (!interior.length) return;
  interior.sort((a, b) => a - b);
  const level = interior[Math.floor(interior.length / 2)]!;
  for (const { index, distance } of wet) {
    const t = Math.min(1, distance / feather);
    const measured = samples[index]!;
    samples[index] = measured + (level - measured) * t * t * (3 - 2 * t);
  }
}
