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
  assert.equal(new Set(data.discoveryZones.map(z => z.id)).size, 26);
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
