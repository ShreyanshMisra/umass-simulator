import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createTerrainSampler } from '../src/world/terrain-sampler';
import { buildingGeometry } from '../src/world/buildings';
import type { BuildingFootprint } from '../src/world/geodata';

const buildings: BuildingFootprint[] = JSON.parse(readFileSync('public/world/buildings.json', 'utf8'));

function edgeHeights(b: BuildingFootprint) {
  const g = buildingGeometry(b, () => 0);
  const p = g.getAttribute('position'), n = g.getAttribute('normal');
  const [x, z] = b.polygon[0]![0]!;
  const roof = new Set<number>(), wall = new Set<number>();
  for (let i = 0; i < p.count; i++) {
    if (Math.hypot(x - p.getX(i), z - p.getZ(i)) > 0.001) continue;
    (n.getY(i) > 0.9 ? roof : wall).add(Number(p.getY(i).toFixed(2)));
  }
  g.dispose();
  assert.equal(Math.max(...wall), Math.max(...roof));
  return wall;
}

test('UHS lower roof meets walls and an unsuitable footprint keeps its full roof', () => {
  const b = buildings.find(b => b.name === 'University Health Services')!;
  assert.ok(edgeHeights(b).has(4.6));
  assert.ok(edgeHeights({ ...b, polygon: [[[0,0],[50,0],[50,2],[2,2],[2,30],[0,30]]] }).has(b.height));
});

test('Bartlett facade ends before the cornice', () => {
  const b = buildings.find(b => b.name === 'Bartlett Hall')!;
  const g = buildingGeometry(b, () => 0);
  const p = g.getAttribute('position'), rows = g.getAttribute('atlasRow');
  const brick = [];
  for (let i = 0; i < p.count; i++) if (rows.getX(i) === 16) brick.push(p.getY(i));
  assert.ok(Math.abs(Math.max(...brick) - (b.height - 0.45)) < 0.001);
  assert.ok(edgeHeights(b).has(b.height));
  g.dispose();
});

test('both UHS roof levels clear the uphill terrain on the baked campus', () => {
  const bytes = readFileSync('public/world/heightmap.bin');
  const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  const { getTerrainHeight } = createTerrainSampler(samples, JSON.parse(readFileSync('public/world/heightmap.json', 'utf8')));
  const b = buildings.find(b => b.name === 'University Health Services')!;
  const g = buildingGeometry(b, getTerrainHeight);
  const p = g.getAttribute('position'), n = g.getAttribute('normal');
  const roofs = new Set<number>();
  for (let i = 0; i < p.count; i++) {
    if (n.getY(i) < 0.99) continue;
    roofs.add(p.getY(i));
    assert.ok(p.getY(i) - getTerrainHeight(p.getX(i), p.getZ(i)) > 2.5);
  }
  assert.ok(roofs.size >= 2);
  g.dispose();
});
