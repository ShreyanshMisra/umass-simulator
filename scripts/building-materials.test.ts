import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { classify } from './buildings';
import { world } from './files';
import { buildingGeometry } from '../src/world/buildings';
import type { BuildingFootprint, ZonesData } from '../src/world/geodata';

const buildings: BuildingFootprint[] = JSON.parse(await readFile(join(world, 'buildings.json'), 'utf8'));
const { zones, landmarks }: ZonesData = JSON.parse(await readFile(join(world, 'zones.json'), 'utf8'));

function byName(pattern: RegExp): BuildingFootprint {
  const match = buildings.find(b => b.name && pattern.test(b.name));
  assert.ok(match, `Missing building matching ${pattern}`);
  return match;
}

function uniqueRows(b: BuildingFootprint): Set<number> {
  const g = buildingGeometry(b, () => 0);
  const rows = g.getAttribute('atlasRow');
  const out = new Set<number>();
  for (let i = 0; i < rows.count; i++) out.add(rows.getX(i));
  g.dispose();
  return out;
}

test('Southwest Towers use Southwest brick (row 1) with flat roofs, while Lederle uses white precast (row 2)', () => {
  for (const name of [/^Washington Hall$/, /^John Adams Hall$/, /^John Quincy Adams Hall$/, /^Kennedy Hall$/, /^Coolidge Hall$/]) {
    const tower = byName(name);
    assert.equal(tower.archetype, 'southwest_tower', tower.name);
    assert.equal(tower.facadeRow, 1, tower.name);
    assert.equal(tower.roofStyle, 'flat', tower.name);
    const rows = uniqueRows(tower);
    assert.ok(rows.has(1), `${tower.name} should emit atlas row 1`);
    assert.ok(rows.has(7), `${tower.name} should emit mechanical penthouse trim`);
  }

  for (const id of ['way/122196717', 'way/122196718', 'way/122196721']) {
    const b = buildings.find(item => item.id === id);
    assert.ok(b, `Missing Lederle/Conte building ${id}`);
    assert.equal(b.facadeRow, 2, `${b.name} (${id})`);
    const rows = uniqueRows(b);
    assert.ok(rows.has(2), `${b.name} should emit atlas row 2`);
    assert.ok(!rows.has(0), `${b.name} must not fall back to red brick row 0`);
  }
});

test('CHC, Sylvan, Southwest low-rises, Central/Orchard Hill, and Northeast map deterministically', () => {
  for (const name of [/^Sycamore Hall$/, /^Oak Hall$/, /^Elm Hall$/, /^Maple Hall$/, /^Linden$/, /^Birch Hall$/]) {
    const b = byName(name);
    assert.equal(b.archetype, 'chc_modern', b.name);
    assert.equal(b.facadeRow, 8, b.name);
    assert.equal(b.roofStyle, 'flat', b.name);
  }
  const roots = classify({
    id: 'synthetic-roots',
    tags: { name: 'Roots Cafe', building: 'yes' },
    polygon: [[[0, 0], [10, 0], [10, 10], [0, 10]]],
  }, zones);
  assert.equal(roots.archetype, 'chc_modern');
  assert.equal(roots.facadeRow, 8);

  for (const name of [/^Cashin Hall$/, /^McNamara Hall$/, /^Brown Hall$/]) {
    const b = byName(name);
    assert.equal(b.archetype, 'sylvan_concrete', b.name);
    assert.equal(b.facadeRow, 9, b.name);
  }

  for (const name of [
    /^Cance Hall$/, /^Moore Hall$/, /^Pierpont Hall$/, /^Thoreau Hall$/, /^Melville Hall$/,
    /^James Hall$/, /^Crampton Hall$/, /^Prince Hall$/, /^Patterson Hall$/, /^MacKimmie Hall$/, /^Emerson Hall$/,
  ]) {
    const b = byName(name);
    assert.equal(b.archetype, 'southwest_lowrise', b.name);
    assert.equal(b.facadeRow, 13, b.name);
  }

  for (const name of [
    /^Gorman Hall$/, /^Wheeler Hall$/, /^Baker Hall$/, /^Chadbourne Hall$/, /^Greenough Hall$/,
    /^Brett Hall$/, /^Brooks Hall$/, /^Butterfield Hall$/, /^Van Meter Hall$/,
    /^Grayson Hall$/, /^Field Hall$/, /^Noah Webster House$/, /^Emily E\. Dickinson House$/,
    /^Hamlin Hall$/, /^Knowlton Hall$/, /^Crabtree Hall$/, /^Leach Hall$/, /^Dwight Hall$/,
    /^Mary Lyon Hall$/, /^Lewis Hall$/, /^Johnson Hall$/, /^Thatcher Hall$/,
  ]) {
    const b = byName(name);
    assert.equal(b.facadeRow, 0, b.name);
    assert.equal(b.roofStyle, 'pitched_slate', b.name);
    assert.ok(uniqueRows(b).has(15), `${b.name} should emit slate roof row 15`);
  }
});

test('Academic Core buildings map to curated precast, brick, modern glass, and copper rows', () => {
  const expectations: [RegExp, number][] = [
    [/^Morrill IV North$/, 2],
    [/^Whitmore Administration Building$/, 10],
    [/^Tobin Hall$/, 10],
    [/^Machmer Hall$/, 10],
    [/^Goessmann Laboratory$/, 0],
    [/^Marcus Hall$/, 0],
    [/^Marston Hall$/, 0],
    [/^Hasbrouck Laboratory$/, 0],
    [/^Fernald Hall$/, 0],
    [/^French Hall$/, 0],
    [/^Integrated Sciences Building$/, 8],
    [/^Worcester Commons$/, 8],
    [/^Recreation Center$/, 8],
    [/^Life Science Laboratories$/, 11],
    [/^Isenberg School of Management$/, 12],
  ];
  for (const id of ['herter-hall', 'design-building']) {
    assert.ok(landmarks.some(anchor => anchor.id === id), id + ' has a dedicated facade');
  }
  for (const [pattern, expectedRow] of expectations) {
    const b = byName(pattern);
    assert.equal(b.facadeRow, expectedRow, `${b.name} expected row ${expectedRow}, got ${b.facadeRow}`);
  }
});
