import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { Vector3 } from 'three';
import type { ZonesData } from '../src/world/geodata';
import { buildLandmark, createSite, LANDMARK_MODULES, LANDMARK_TRIANGLE_BUDGETS, terrainCutouts, toLocal, toWorld } from '../src/world/landmarks';
import { DECAL_SHEET, DECALS, LandmarkKit, ringArea, SURFACES } from '../src/world/landmarks/kit';
import { subtractConvex } from '../src/world/terrain';
import { landmarkRegions } from '../src/world/landmarks/regions';
import { openAirSites } from './open-air-sites';
import { world } from './files';

const zones: ZonesData = JSON.parse(await readFile(join(world, 'zones.json'), 'utf8'));
const tilted = (x: number, z: number) => 0.02 * x - 0.015 * z;

test('each baked landmark has exactly one regional builder', () => {
  const ids = zones.landmarks.map(site => site.id).sort();
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(Object.values(landmarkRegions).flat().sort(), ids);
  assert.deepEqual(Object.keys(LANDMARK_MODULES).sort(), ids);
});

test('authored open-air sites match their shipped anchors and clearings', () => {
  const custom = (id: string) => id.startsWith('custom/');
  assert.deepEqual(openAirSites.map(s => s.anchor), zones.landmarks.filter(a => custom(a.sourceId)));
  assert.deepEqual(openAirSites.map(s => s.footprint), zones.landmarkFootprints.filter(f => custom(f.id)));
});

test('reserved footprints carry stand-in heights, including the separately mapped library tower', () => {
  const byId = new Map(zones.landmarkFootprints.map(f => [f.id, f]));
  assert.ok(zones.landmarkFootprints.every(f => f.height > 0));
  const dubois = zones.landmarks.find(a => a.id === 'du-bois')!;
  assert.ok(dubois.footprintIds.includes(dubois.sourceId));
  assert.ok(byId.get(dubois.sourceId)!.height > 80);
  assert.ok(dubois.footprintIds.some(id => id !== dubois.sourceId && byId.get(id)!.height < 6));
});

test('local and world landmark frames round-trip and align +X with rotY', () => {
  for (const anchor of zones.landmarks) {
    const [x, z] = toWorld(anchor, toLocal(anchor, [anchor.x + 12.5, anchor.z - 7.25]));
    assert.ok(Math.abs(x - anchor.x - 12.5) < 1e-9 && Math.abs(z - anchor.z + 7.25) < 1e-9);
    const [ex, ez] = toWorld(anchor, [1, 0]);
    const world = new Vector3(1, 0, 0).applyAxisAngle(new Vector3(0, 1, 0), anchor.rotY);
    assert.ok(Math.abs(ex - anchor.x - world.x) < 1e-9 && Math.abs(ez - anchor.z - world.z) < 1e-9);
  }
});

test('kit prisms face their walls out of the solid and their caps up', () => {
  const kit = new LandmarkKit();
  const square = [[0, 0], [10, 0], [10, 10], [0, 10]] as [number, number][];
  const hole = [[3, 3], [3, 7], [7, 7], [7, 3]] as [number, number][];
  kit.prism([square, hole], 0, 4, { surface: 'concrete' }, { top: { surface: 'pavers' } });
  const { positions, normals } = kit.surfaces;
  let capArea = 0;
  for (let i = 0; i < positions.length; i += 9) {
    const c = [0, 1, 2].map(k => (positions[i + k]! + positions[i + 3 + k]! + positions[i + 6 + k]!) / 3);
    const [nx, ny, nz] = [normals[i]!, normals[i + 1]!, normals[i + 2]!];
    const a = new Vector3(positions[i], positions[i + 1], positions[i + 2]);
    const e1 = new Vector3(positions[i + 3], positions[i + 4], positions[i + 5]).sub(a);
    const e2 = new Vector3(positions[i + 6], positions[i + 7], positions[i + 8]).sub(a);
    const geometric = new Vector3().crossVectors(e1, e2);
    assert.ok(geometric.dot(new Vector3(nx, ny, nz)) > 0, 'winding matches the stored normal');
    if (ny > 0.99) { capArea += geometric.length() / 2; continue; }
    const inHole = c[0]! > 3 && c[0]! < 7 && c[2]! > 3 && c[2]! < 7;
    const onHoleWall = Math.abs(c[0]! - 3) < 1e-6 || Math.abs(c[0]! - 7) < 1e-6 || Math.abs(c[2]! - 3) < 1e-6 || Math.abs(c[2]! - 7) < 1e-6;
    const out = new Vector3(c[0]! - 5, 0, c[2]! - 5).normalize();
    const dot = out.dot(new Vector3(nx, 0, nz));
    assert.ok(onHoleWall || !inHole);
    assert.ok(onHoleWall ? dot < 0 : dot > 0, `wall at ${c} faces ${onHoleWall ? 'into the courtyard' : 'outward'}`);
  }
  assert.ok(Math.abs(capArea - 84) < 1e-6);
  assert.ok(ringArea(square) > 0);
});

test('convex terrain cut-outs remove exactly the hole area', () => {
  const tri = [[0, 0], [20, 0], [0, 20]] as [number, number][];
  const hole = [[2, 2], [6, 2], [6, 6], [2, 6]] as [number, number][];
  const area = (p: [number, number][]) => Math.abs(ringArea(p));
  const pieces = subtractConvex(tri, hole);
  assert.ok(Math.abs(pieces.reduce((s, p) => s + area(p), 0) - (200 - 16)) < 1e-9);
  assert.deepEqual(subtractConvex(tri, [[30, 30], [40, 30], [40, 40]]).length, 1);
  assert.equal(subtractConvex([[3, 3], [5, 3], [5, 5]], hole).length, 0);
  const cutouts = terrainCutouts(zones);
  assert.equal(cutouts.length, 1);
  assert.ok(Math.abs(ringArea(cutouts[0]!)) > 600);
});

test('landmark atlas surfaces and decals pack cleanly without collisions', () => {
  const tiles = Object.values(SURFACES).map(s => s.tile);
  assert.equal(new Set(tiles).size, tiles.length, 'surface tile indices must be unique');
  assert.ok(tiles.every(t => t >= 0 && t < 32), 'surface tiles fit inside 8x4 sheet');

  const rects = Object.entries(DECALS);
  for (const [name, [x, y, w, h]] of rects) {
    assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0, `${name} positive dimensions`);
    assert.ok(x + w <= DECAL_SHEET && y + h <= DECAL_SHEET, `${name} fits inside ${DECAL_SHEET}x${DECAL_SHEET}`);
  }
  for (let i = 0; i < rects.length; i++) {
    const [aName, [ax, ay, aw, ah]] = rects[i]!;
    for (let j = i + 1; j < rects.length; j++) {
      const [bName, [bx, by, bw, bh]] = rects[j]!;
      const overlap = ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
      assert.ok(!overlap, `decal slots ${aName} and ${bName} must not overlap`);
    }
  }
});

for (const [id, load] of Object.entries(LANDMARK_MODULES)) {
  test(`${id} builds within its triangle budget, seated on its site and inside its reserved area`, async () => {
    const anchor = zones.landmarks.find(a => a.id === id);
    assert.ok(anchor, `${id} has an anchor`);
    const site = createSite(zones, anchor, tilted);
    const kit = buildLandmark((await load()).default, site);
    assert.ok(kit.triangles > 50 && kit.triangles < (LANDMARK_TRIANGLE_BUDGETS[id] ?? 4000), `${id}: ${kit.triangles} triangles`);
    const { surfaces, decals } = kit.geometries();
    for (const g of [surfaces, decals]) {
      if (!g) continue;
      const position = g.getAttribute('position').array;
      assert.ok(Array.from(position).every(Number.isFinite));
      assert.ok(Array.from(g.getAttribute('normal').array).every(Number.isFinite));
    }
    // Every model reaches the ground and stays near its mapped footprint.
    const box = surfaces!.boundingBox!;
    const rings = Object.values(site.footprints).flatMap(f => f.polygon);
    const xs = rings.flat().map(p => p[0]), zs = rings.flat().map(p => p[1]);
    assert.ok(box.min.y <= Math.min(0, -0.5));
    assert.ok(box.min.x > Math.min(...xs) - 12 && box.max.x < Math.max(...xs) + 12, `${id} x extent`);
    assert.ok(box.min.z > Math.min(...zs) - 12 && box.max.z < Math.max(...zs) + (id === 'mcguirk-stadium' ? 18 : 12), `${id} z extent`);
    surfaces!.dispose(); decals?.dispose();
  });
}
