import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import test from 'node:test';
import type { BuildingFootprint, HeightmapMetadata, Point, RoadsPathsData, ZonesData } from '../src/world/geodata';
import { sampleHeight } from '../src/world/elevation';
import { world } from './files';
import { bounds, origin, project, xMax, xMin, zMax, zMin } from './geography';
import { contains } from './geometry';

async function json<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(join(world, file), 'utf8'));
}
const buildings = await json<BuildingFootprint[]>('buildings.json');
const { roads, pond } = await json<RoadsPathsData>('roads-paths.json');
const { zones, landmarks, landmarkFootprints, athleticFields } = await json<ZonesData>('zones.json');

test('1 m lidar source covers the exact campus bounds on the 512-node grid and preserves relief', async () => {
  const meta = await json<HeightmapMetadata>('heightmap.json');
  const buffer = await readFile(join(world, 'heightmap.bin'));
  assert.deepEqual(meta.bounds, bounds);
  assert.deepEqual(meta.origin, origin);
  assert.equal(buffer.length, meta.width * meta.height * 4);
  assert.equal(meta.width, 512);
  assert.equal(meta.height, 512);
  assert.equal(meta.lidar?.nativeResolutionM, 1);
  assert.match(meta.lidar!.sourceGeoTiff, /\/Elevation\/1m\/Projects\//);
  assert.match(meta.lidar!.verticalDatum, /NAVD 88/);
  const scenery = await json<HeightmapMetadata>('surroundings.json');
  assert.equal(scenery.baseElevationM, meta.baseElevationM);
  assert.ok(Math.abs(meta.xMin + meta.stepX * (meta.width - 1) - xMax) < 1e-7);
  assert.ok(Math.abs(meta.zMin + meta.stepZ * (meta.height - 1) - zMax) < 1e-7);
  const grid = Float32Array.from({ length: buffer.length / 4 }, (_, i) => buffer.readFloatLE(i * 4));
  assert.ok(grid.every(n => Number.isFinite(n) && n >= 0));
  assert.ok(grid.includes(0));
  const elevation = (lon: number, lat: number) => sampleHeight(grid, meta, ...project(lon, lat)) + meta.baseElevationM;
  const pondM = elevation(-72.5264, 42.3897);
  assert.ok(pondM > 60 && pondM < 72);
  assert.ok(elevation(-72.51883, 42.39227) - pondM > 35); // Orchard Hill, Grayson Hall
  assert.ok(elevation(-72.51835, 42.38985) - elevation(-72.5226, 42.38931) > 20); // Central slope
});

test('roads, pond island, woods, residential areas and nine building archetypes survived baking', () => {
  for (const name of ['North Pleasant Street', 'Massachusetts Avenue', 'Commonwealth Avenue', 'Orchard Hill Drive'])
    assert.ok(roads.some(r => r.name === name), name);
  assert.ok(roads.some(r => r.kind === 'footway'));
  assert.ok(pond.some(p => p.length > 1 && contains(project(-72.5264, 42.3897), p)));
  assert.ok(zones.some(z => z.kind === 'woodland'));
  assert.equal(new Set(zones.filter(z => z.kind === 'residential').map(z => z.name)).size, 7);
  assert.equal(new Set(buildings.map(b => b.archetype)).size, 9);
  assert.ok(buildings.some(b => b.name === 'Coolidge Hall' && b.archetype === 'southwest_tower' && b.height > 40));
});

test('the expanded west strip contains complete stadium buildings and four mapped playing surfaces', () => {
  const oldEdge = project(-72.5365, origin.lat)[0];
  for (const name of ['way/145173738', 'way/145173739', 'way/307329662']) {
    const footprint = landmarkFootprints.find(b => b.id === name);
    assert.ok(footprint, name);
    const left = Math.min(...footprint.polygon[0]!.map(p => p[0]));
    assert.ok(left > xMin + 300, name);
    if (name === 'way/145173738') assert.ok(left < oldEdge - 25);
  }
  assert.ok(roads.some(r => r.name === 'Stadium Drive' && r.points.some(p => p[0] < oldEdge - 200)));
  assert.ok(athleticFields?.mcguirk && contains(project(-72.53602, 42.37730), athleticFields.mcguirk));
  assert.ok(athleticFields?.garber && contains(project(-72.52930, 42.38656), athleticFields.garber));
  assert.ok(athleticFields?.lorden && contains(project(-72.53505, 42.39073), athleticFields.lorden));
  const infield = athleticFields?.track?.[1];
  assert.ok(infield && contains(project(-72.53718, 42.38257), [infield]));
});

test('all landmark anchors reference reserved footprints and retain distinct generic building IDs', () => {
  assert.equal(new Set(landmarks.map(a => a.id)).size, 51);
  const reserved = new Set(landmarkFootprints.map(b => b.id));
  assert.ok(buildings.every(b => !reserved.has(b.id) && b.height > 0));
  assert.equal(new Set(buildings.map(b => b.id)).size, buildings.length);
  for (const anchor of landmarks) {
    assert.ok(anchor.footprintIds.length && anchor.footprintIds.every(id => reserved.has(id)), anchor.name);
    assert.ok([anchor.x, anchor.z, anchor.rotY].every(Number.isFinite));
    assert.ok(anchor.rotY >= -Math.PI && anchor.rotY <= Math.PI);
  }
});

test('all serialized geometry fits the map and world assets fit the Phase 3.5 delivery budgets', async () => {
  const check = ([x, z]: Point) => assert.ok(x >= xMin - 0.051 && x <= xMax + 0.051 &&
    z >= zMin - 0.051 && z <= zMax + 0.051);
  for (const road of roads) { assert.ok(road.points.length >= 2); road.points.forEach(check); }
  for (const polygon of [...buildings, ...landmarkFootprints, ...zones].map(b => b.polygon).concat(pond)) {
    for (const ring of polygon) { assert.ok(ring.length >= 3); ring.forEach(check); }
  }
  // The 512² Float32 terrain alone takes 1 MiB. Keep the wire budget for
  // the whole bundle and a separate raw limit for static hosts without gzip.
  // ground_ortho.ktx2 replaces ground_ortho.webp on ASTC GPUs, after the first
  // frame, so it is budgeted on its own instead of in the boot bundle.
  const files = await readdir(world, { withFileTypes: true });
  const assets = await Promise.all(files.filter(entry => entry.isFile() && entry.name !== 'ground_ortho.ktx2')
    .map(entry => readFile(join(world, entry.name))));
  const rawBytes = assets.reduce((sum, asset) => sum + asset.byteLength, 0);
  const gzipBytes = assets.reduce((sum, asset) => sum + Math.min(asset.byteLength, gzipSync(asset).byteLength), 0);
  assert.ok(rawBytes < 3_000_000, `${rawBytes} raw bytes`);
  assert.ok(gzipBytes < 2_000_000, `${gzipBytes} encoded bytes`);
  const ktx2Bytes = (await readFile(join(world, 'ground_ortho.ktx2'))).byteLength;
  assert.ok(ktx2Bytes < 1_500_000, `${ktx2Bytes} ground_ortho.ktx2 bytes`);
});
