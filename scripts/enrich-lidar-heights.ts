import { extractSurvey } from './roof-survey';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RoadsPathsData } from '../src/world/geodata';
import { BANKS } from '../src/world/pond-fires';
import { roadWidth } from '../src/world/terrain-roads';
import { cache, world, writeAtomic } from './files';
import { bounds } from './geography';

const lidarCache = join(cache, 'lidar');
const { roads }: RoadsPathsData = JSON.parse(await readFile(join(world, 'roads-paths.json'), 'utf8'));
const manifest = join(lidarCache, 'exclusions.json');
await writeAtomic(manifest, JSON.stringify({
  fires: BANKS,
  roadWidths: Object.fromEntries(roads.map(road => [road.kind, roadWidth(road.kind)])),
}));

const script = fileURLToPath(new URL('./lidar_heights.py', import.meta.url));
const bbox = [bounds.west, bounds.south, bounds.east, bounds.north].join(',');
const run = spawnSync('uv', ['run', '--script', script, '--', world, lidarCache, bbox], {
  stdio: 'inherit', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
});
if (run.error) throw new Error('The offline LiDAR bake requires uv on PATH.', { cause: run.error });
if (run.status !== 0) process.exit(run.status ?? 1);

const measured = JSON.parse(await readFile(join(world, 'buildings.json'), 'utf8'));
await writeAtomic(fileURLToPath(new URL('./roof-measurements.json', import.meta.url)),
  JSON.stringify(extractSurvey(measured), null, 2) + '\n');
