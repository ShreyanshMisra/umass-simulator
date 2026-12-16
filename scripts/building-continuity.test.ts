import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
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
  for (let i = 0; i < p.count; i++) if (rows.getX(i) === 0) brick.push(p.getY(i));
  assert.ok(Math.abs(Math.max(...brick) - (b.height - 0.45)) < 0.001);
  assert.ok(edgeHeights(b).has(b.height));
  g.dispose();
});
