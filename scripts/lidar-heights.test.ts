import { applySurvey, extractSurvey } from './roof-survey';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import type { BuildingFootprint } from '../src/world/geodata';
import { world } from './files';
import { xMax, xMin, zMax, zMin } from './geography';

test('baked roof heights preserve the estimate and the measurement source', async () => {
  const buildings: BuildingFootprint[] = JSON.parse(await readFile(join(world, 'buildings.json'), 'utf8'));
  const towers = buildings.filter(b => b.archetype === 'southwest_tower');
  assert.equal(towers.length, 5);
  for (const tower of towers) {
    assert.equal(tower.heightSource, 'usgs-lidar-p90', tower.name);
    assert.ok(tower.height >= 50 && tower.height < 85, tower.name);
  }
  for (const building of buildings) {
    if (building.heightSource === 'usgs-lidar-p90') {
      assert.ok(building.preLidarHeight && building.preLidarHeight > 0, building.id);
      assert.ok(building.height >= 2 && building.height <= 100, building.id);
    } else {
      assert.equal(building.heightSource, 'osm-or-archetype', building.id);
      assert.equal(building.preLidarHeight, undefined, building.id);
    }
  }
});

test('the surveyed vegetation spans the campus and downtown in local metres', async () => {
  const { source, trees }: { source: string; trees: number[][] } =
    JSON.parse(await readFile(join(world, 'tree-canopy.json'), 'utf8'));
  assert.match(source, /USGS 3DEP MA_Western_B24/);
  const occupied = new Set<number>();
  for (const tree of trees) {
    assert.equal(tree.length, 3);
    const [x, z, h] = tree as [number, number, number];
    assert.ok(x >= xMin && x <= xMax && z >= zMin && z <= zMax && h > 4 && h <= 50);
    const column = Math.min(2, Math.floor(3 * (x - xMin) / (xMax - xMin)));
    const row = Math.min(2, Math.floor(3 * (z - zMin) / (zMax - zMin)));
    occupied.add(row * 3 + column);
  }
  assert.equal(occupied.size, 9);
});

test('roof survey restores measured heights only for unchanged footprints', async () => {
  const buildings: BuildingFootprint[] = JSON.parse(await readFile(join(world, 'buildings.json'), 'utf8'));
  const survey = JSON.parse(await readFile(new URL('./roof-measurements.json', import.meta.url), 'utf8'));
  const measured = extractSurvey(buildings);
  for (const [id, entry] of Object.entries(measured)) assert.deepEqual(survey[id], entry, id);
  const roof = buildings.find(b => b.preLidarHeight)!;
  const estimate = roof.preLidarHeight!;
  const base = { ...roof, height: estimate };
  delete base.preLidarHeight;
  delete base.heightSource;
  const changed = { ...base, polygon: [] };
  const renamed = { ...base, id: 'new' };
  applySurvey([base, changed, renamed], survey);
  assert.deepEqual(base, roof);
  for (const fallback of [changed, renamed]) {
    assert.equal(fallback.height, estimate);
    assert.equal(fallback.heightSource, 'osm-or-archetype');
    assert.equal(fallback.preLidarHeight, undefined);
  }
});
