import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Matrix4 } from 'three';
import { SpatialHash } from '../src/player/collision';
import { LandmarkPhysics } from '../src/player/landmark-physics';
import { buildingGeometry } from '../src/world/buildings';
import type { BuildingFootprint, RoadsPathsData, ZonesData } from '../src/world/geodata';
import { createTerrainSampler } from '../src/world/terrain-sampler';
import { centre, contains } from './geometry';
import { boundarySliver } from './open-structures';

const read = (name: string) => readFileSync('public/world/' + name);
const buildings: BuildingFootprint[] = JSON.parse(read('buildings.json').toString());
const zones: ZonesData = JSON.parse(read('zones.json').toString());
const { roads }: RoadsPathsData = JSON.parse(read('roads-paths.json').toString());
const bytes = read('heightmap.bin');
const { getTerrainHeight: ground } = createTerrainSampler(
  new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4),
  JSON.parse(read('heightmap.json').toString()),
);
const structures = buildings.filter((b) => b.structure);
const physics = new LandmarkPhysics({ ...zones, landmarks: [] });
const glass: number[] = [];
for (const b of structures) {
  const mesh = buildingGeometry(b, ground, glass);
  physics.addLandmark(b.id, new Matrix4(), mesh, undefined, true);
  mesh.dispose();
}

test('clipping removes thin edge fragments and preserves small interior buildings', () => {
  assert.ok(!buildings.some((b) => boundarySliver(b.polygon)));
  assert.ok(
    boundarySliver([
      [
        [1166.2, 5],
        [1166.2, 10],
        [1165.9, 6],
      ],
    ]),
  );
  assert.ok(
    !boundarySliver([
      [
        [10, 5],
        [10, 10],
        [9.7, 6],
      ],
    ]),
  );
});

test('all reviewed connectors and covered routes clear the player at ground level', () => {
  const checked = new Set<string>();
  const crossings = structures.filter((b) => ['passage', 'bridge', 'canopy'].includes(b.structure!.kind));
  const hash = new SpatialHash(buildings.flatMap((b) => b.structure?.solids ?? [b.polygon]));
  for (const b of crossings) {
    const xs = b.polygon[0]!.map((p) => p[0]),
      zs = b.polygon[0]!.map((p) => p[1]);
    const left = Math.min(...xs),
      right = Math.max(...xs),
      top = Math.min(...zs),
      bottom = Math.max(...zs);
    for (const { points, id } of roads)
      for (let i = 1; i < points.length; i++) {
        const [x, z] = points[i - 1]!,
          [ex, ez] = points[i]!;
        if (Math.max(x, ex) < left || Math.min(x, ex) > right || Math.max(z, ez) < top || Math.min(z, ez) > bottom)
          continue;
        const steps = Math.ceil(Math.hypot(ex - x, ez - z) * 2);
        for (let j = 0; j < steps; j++) {
          const px = x + ((ex - x) * j) / steps,
            pz = z + ((ez - z) * j) / steps;

          // Door-to-door paths end at the adjoining hall wall. Stop one player
          // radius short of the doorway rather than testing inside that wall.
          if ([points[0]!, points.at(-1)!].some(([ax, az]) => Math.hypot(ax - px, az - pz) < 0.5)) continue;
          if (!contains([px, pz], b.polygon)) continue;
          const y = ground(px, pz),
            label = b.id + ' on ' + id + ' at ' + px + ',' + pz;
          assert.ok(hash.canStand(px, pz, 0.45), label);
          assert.ok(physics.canStand(px, pz, y, 0.45), label);
          const limit = physics.jumpLimit(px, pz, y);
          assert.ok(Number.isFinite(limit) && limit > y + 0.5, label);
          checked.add(b.id);
        }
      }
  }
  assert.equal(checked.size, 14);
});

test('solar parking is populated under every roof and posts remain solid', () => {
  const solar = structures.filter((b) => b.structure!.kind === 'solar');
  assert.equal(solar.length, 45);
  for (const b of solar) {
    assert.ok(
      zones.parkedCars!.some(([x, z]) => contains([x, z], b.polygon)),
      b.id,
    );
    const posts = b.structure!.solids;
    assert.ok(posts.length >= 2);
    for (const post of posts) {
      const [x, z] = centre(post);
      assert.ok(!physics.canStand(x, z, ground(x, z), 0.4), b.id);
    }
  }
});

test('shelters are open and all posts fit inside their roof outlines', () => {
  assert.equal(glass.length, 18 * 6 * 3);
  const shelters = structures.filter((b) => ['pavilion', 'bus', 'dugout'].includes(b.structure!.kind));
  assert.equal(shelters.length, 21);
  for (const b of shelters) {
    for (const poly of b.structure!.solids) for (const p of poly[0]!) assert.ok(contains(p, b.polygon), b.id);
    const [x, z] = centre(b.polygon);
    const height = physics.jumpLimit(x, z, ground(x, z)) + 1.75 - ground(x, z);
    assert.ok(height >= 2.2 && height < 6, b.id + ' ' + height);
  }
});
