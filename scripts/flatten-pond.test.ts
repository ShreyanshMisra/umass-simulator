import assert from 'node:assert/strict';
import test from 'node:test';
import type { HeightmapMetadata, Polygon } from '../src/world/geodata';
import { flattenPond } from './flatten-pond';

test('baked pond water follows its interior median with a feather around land and islands', () => {
  const width = 17;
  const meta: HeightmapMetadata = { width, height: width, stepX: 1, stepZ: 1, xMin: 0, zMin: 0,
    bounds: { north: 1, south: 0, east: 1, west: 0 }, origin: { lat: 0, lon: 0 },
    format: 'float32-le-north-to-south', baseElevationM: 0, source: 'synthetic' };
  const polygon: Polygon = [[[1, 1], [15, 1], [15, 15], [1, 15]], [[7, 7], [9, 7], [9, 9], [7, 9]]];
  const samples = new Float32Array(width * width).fill(65);
  const at = (x: number, z: number) => x + z * width;
  for (const x of [0, 1, 2, 3, 6, 7, 8]) samples[at(x, 8)] = 75;
  flattenPond(samples, meta, polygon);
  assert.deepEqual([0, 1, 2, 3, 6, 7, 8].map(x => samples[at(x, 8)]), [75, 75, 70, 65, 70, 75, 75]);
});
