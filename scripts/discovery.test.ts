import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SpatialHash } from '../src/player/collision';
import { createDiscoveryTracker } from '../src/world/discovery-tracker';
import type { BuildingFootprint, DiscoveryZone, RoadsPathsData, ZonesData } from '../src/world/geodata';

function asset<T>(name: string): T {
  return JSON.parse(readFileSync(new URL('../public/world/' + name + '.json', import.meta.url), 'utf8'));
}
const data = asset<ZonesData>('zones');
const roads = asset<RoadsPathsData>('roads-paths');

test('all districts, heroes, dining halls and the mall have walkable discovery points', () => {
  const outline = [...asset<BuildingFootprint[]>('buildings'), ...data.landmarkFootprints].map(b => b.polygon);
  const obstacles = new SpatialHash([...outline, ...roads.pond]);
  assert.equal(new Set(data.discoveryZones.map(z => z.id)).size, 56);
  for (const zone of data.discoveryZones) {
    const tracker = createDiscoveryTracker(data.discoveryZones);
    const ring = zone.polygon[0]!;
    const reachable = ring.some(([x, z], i) => {
      const [bx, bz] = ring[(i + 1) % ring.length]!;
      const length = Math.hypot(bx - x, bz - z);
      for (const offset of [-2, 2, -5, 5]) {
        const px = (x + bx) / 2 + offset * (bz - z) / length;
        const pz = (z + bz) / 2 - offset * (bx - x) / length;
        if (obstacles.canStand(px, pz, .55) && tracker.update(px, pz)?.id === zone.id) return true;
      }
      return false;
    });
    assert.ok(reachable, zone.name + ' must be discoverable outside all collision outlines');
  }
});

test('Garber has a rideable east gate, solid fence bays and a midfield arrival', () => {
  const field = data.landmarks.find(h => h.id === 'garber-field')!;
  const buildings = asset<BuildingFootprint[]>('buildings');
  const obstacles = new SpatialHash([...buildings, ...data.landmarkFootprints].map(b => b.polygon).concat(roads.pond));
  const stand = (x: number, z: number) => obstacles.canStand(
    field.x + x*Math.cos(field.rotY) + z*Math.sin(field.rotY),
    field.z - x*Math.sin(field.rotY) + z*Math.cos(field.rotY), 0.8);
  for (let x=36; x>=0; x--) assert.ok(stand(x,0), 'east midfield gate');
  assert.equal(stand(33,6), false);
  assert.equal(stand(-36,0), false);
  assert.equal(createDiscoveryTracker(data.discoveryZones).update(field.x, field.z)?.id, field.id);
});

test('McGuirk midfield and its south entrance are clear for a rider', () => {
  const stadium = data.landmarks.find(h => h.id === 'mcguirk-stadium')!;
  const buildings = asset<BuildingFootprint[]>('buildings');
  const obstacles = new SpatialHash([...buildings, ...data.landmarkFootprints].map(b => b.polygon).concat(roads.pond));
  // Enter beside the south goalpost and ride diagonally onto the 50-yard line.
  for (let z = 90; z >= 0; z--) {
    const x = z / 9;
    assert.ok(obstacles.canStand(stadium.x + x*Math.cos(stadium.rotY) + z*Math.sin(stadium.rotY),
      stadium.z - x*Math.sin(stadium.rotY) + z*Math.cos(stadium.rotY), 1));
  }
  assert.equal(createDiscoveryTracker(data.discoveryZones).update(stadium.x, stadium.z)?.id, stadium.id);
});

test('nearer frontage wins over the strip, stays quiet while occupied and preserves visited IDs', () => {
  const box = (id: string, kind: DiscoveryZone['kind'], x: number, w: number): DiscoveryZone =>
    ({ id, name: id, kind, polygon: [[[x, 0], [x + w, 0], [x + w, w], [x, w]]] });
  const tracker = createDiscoveryTracker([box('strip', 'downtown', 0, 100), box('a', 'venue', 10, 4), box('b', 'venue', 19, 4)]);
  assert.equal(tracker.update(16, 2)?.id, 'a');
  assert.deepEqual([...tracker.discovered], ['strip', 'a']);
  assert.equal(tracker.update(16.1, 2), undefined);
  assert.equal(tracker.update(18, 2)?.id, 'b');
  assert.equal(tracker.update(90, 90)?.id, 'strip');
  assert.equal(tracker.update(-100, -100), undefined);
  assert.equal(tracker.update(18, 2)?.id, 'b');
  assert.deepEqual([...tracker.discovered], ['strip', 'a', 'b']);
});

test('each downtown corridor and Town Common frontage discovers its group', () => {
  for (const id of ['downtown-corridor', 'amherst-town-common']) {
    const hero = data.landmarks.find(h => h.id === id)!;
    const zone = data.discoveryZones.find(z => z.id === id)!;
    for (const fid of hero.footprintIds) {
      const polygon = data.landmarkFootprints.find(f => f.id === fid)!.polygon;
      const tracker = createDiscoveryTracker(data.discoveryZones);
      assert.ok(polygon[0]!.some(([x, z]) => {
        tracker.update(x, z);
        return tracker.discovered.has(id);
      }), fid);
    }
    if (zone.travelPoint) assert.equal(createDiscoveryTracker(data.discoveryZones).update(...zone.travelPoint)?.id, id);
  }
});
