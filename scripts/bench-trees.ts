import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { distribution } from '../src/engine/frame-metrics';
import { parseTreeModels } from '../src/world/foliage/tree-models';
import { decodeTreeGeometry } from '../src/world/foliage/tree-geometry';

const bytes = readFileSync('src/world/foliage/campus-trees.bin');
const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
function sample() {
  const start = performance.now();
  const models = parseTreeModels(buffer);
  const meshes = [...Object.values(models.near), ...Object.values(models.distant)].map(decodeTreeGeometry);
  const elapsed = performance.now() - start;
  for (const mesh of meshes) mesh.dispose();
  return elapsed;
}
for (let i = 0; i < 3; i++) sample();
const times = Array.from({ length: 15 }, sample);
console.log({ bytes: bytes.length, gzip: gzipSync(bytes).length, parseAndBuildMs: distribution(times),
  processPeakRssKiB: process.resourceUsage().maxRSS });
