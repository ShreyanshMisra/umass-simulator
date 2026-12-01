import type { HeightmapMetadata } from './geodata';

/** Bilinear sample of a row-major grid, clamped to its outermost sample centres. */
export function sampleGrid(samples: ArrayLike<number>, width: number, height: number, col: number, row: number): number {
  const u = Math.max(0, Math.min(width - 1, col));
  const v = Math.max(0, Math.min(height - 1, row));
  const x = Math.floor(u), z = Math.floor(v);
  const right = Math.min(width - 1, x + 1), below = Math.min(height - 1, z + 1);
  const fx = u - x, fz = v - z;
  const top = samples[z * width + x]! * (1 - fx) + samples[z * width + right]! * fx;
  const bottom = samples[below * width + x]! * (1 - fx) + samples[below * width + right]! * fx;
  return top * (1 - fz) + bottom * fz;
}

export function sampleHeight(samples: Float32Array, meta: HeightmapMetadata, x: number, z: number): number {
  return sampleGrid(samples, meta.width, meta.height, (x - meta.xMin) / meta.stepX, (z - meta.zMin) / meta.stepZ);
}
