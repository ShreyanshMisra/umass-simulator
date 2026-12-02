import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { forestSites } from '../src/world/foliage/placement';
import type { Point, Polygon } from '../src/world/geodata';

type MapData = Parameters<typeof forestSites>[0];
function asset<T>(name: string): T {
  return JSON.parse(readFileSync(new URL('../public/world/' + name + '.json', import.meta.url), 'utf8'));
}
const campus: MapData['campus'] = { metadata: asset('heightmap') };

test('the baked campus reproducibly fills all 3,600 tree slots', () => {
  const data: MapData = {
    campus,
    buildings: asset('buildings'),
    canopyTrees: asset<{ trees: NonNullable<MapData['canopyTrees']> }>('tree-canopy').trees,
    zones: asset('zones'),
    roadsPaths: asset('roads-paths'),
  };
  const sites = forestSites(data);
  assert.equal(sites.length, 3600);
  assert.deepEqual(sites, forestSites(data));
  assert.ok(sites.some(site => site.canopyHeight > 4));
  const mapped = new Set(data.zones.mappedTrees?.map((p) => p.join(',')));
  assert.ok(sites.some(({ x, z }) => mapped.has([x, z].join(','))));
});

test('landmarks, buildings, roads, water, open fields and fire rings override mapped trees', () => {
  const box = (p: number): Polygon => [
    [
      [p, 0],
      [p + 25, 0],
      [p + 25, 25],
      [p, 25],
    ],
  ];
  const probes: Point[] = [
    [10, 10],
    [50, 10],
    [90, 10],
    [130, 10],
    [180, 10],
    [220, 10],
    [260, 10],
  ];
  const data: MapData = {
    campus: {
      metadata: { ...campus.metadata, xMin: 0, zMin: 0, stepX: 1, stepZ: 1, width: 301, height: 60 },
    },
    canopyTrees: [[12, 12, 20], [262, 12, 18.5], [296, 31, 10]],
    buildings: [{ id: 'hall', archetype: 'generic_campus', height: 12, polygon: box(0) }],
    zones: {
      discoveryZones: [],
      zones: [],
      landmarks: [],
      landmarkFootprints: [{ id: 'hero', height: 30, polygon: box(40) }],
      treeClearings: [box(80)],
      mappedTrees: probes,
    },
    roadsPaths: {
      pond: [box(120)],
      roads: [
        {
          id: 'road',
          kind: 'primary',
          points: [
            [180, 0],
            [180, 50],
          ],
        },
      ],
    },
  };
  const sites = forestSites(data, [[220, 10]]);
  for (const [x, z] of probes.slice(0, -1)) assert.ok(!sites.some((s) => s.x === x && s.z === z));
  assert.ok(sites.some((s) => s.x === 260 && s.z === 10 && s.canopyHeight === 18.5));
  assert.ok(sites.some(s => s.x === 296 && s.z === 31 && s.canopyHeight === 10));
  assert.ok(sites.every((s) => Math.abs(s.x - 180) >= 7 || s.z > 50));
  assert.ok(sites.every((s) => Math.hypot(s.x - 220, s.z - 10) >= 7));
});
