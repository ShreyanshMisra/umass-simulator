import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { projection, visitPlaces } from '../src/stats/visit-map';
import type { ZonesData } from '../src/world/geodata';

const zones: ZonesData = JSON.parse(readFileSync('public/world/zones.json', 'utf8'));

test('zone visits stay separate across nearby sites, districts and overlooks', () => {
  const places = visitPlaces(zones, {
    'du-bois': 16, 'du-bois-overlook': 12, 'downtown-strip': 11, antonios: 8, unknown: 200, southwest: -10,
  });
  assert.deepEqual(places.filter(p => p.visits).map(p => [p.id, p.sheet, p.visits]), [
    ['du-bois', 'campus', 16], ['du-bois-overlook', 'campus', 12],
    ['downtown-strip', 'downtown', 11], ['antonios', 'downtown', 8],
  ]);
  assert.equal(places.find(p => p.id === 'mcguirk-stadium')?.sheet, 'campus');
  assert.equal(places.find(p => p.id === 'amherst-rotary')?.sheet, 'downtown');
});

test('both map sheets include all zone centers at desktop and phone widths even with no visits', () => {
  const all = visitPlaces(zones, {});
  assert.equal(all.length, zones.discoveryZones.length + 2);
  for (const area of ['campus', 'downtown']) {
    const places = all.filter(p => p.sheet === area);
    for (const [width, height] of [[390, 346], [260, 318]] as const) {
      const view = projection(places, width, height);
      for (const place of places) {
        const [x, y] = view.pixel(place.point);
        assert.ok(x >= 29 && x <= width - 29 && y >= 29 && y <= height - 29, place.id);
        assert.equal(place.visits, 0);
      }
    }
  }
});

test('the standalone relay recognizes every visit-map zone', () => {
  const ids = JSON.parse(readFileSync('server/zone-ids.json', 'utf8'));
  assert.deepEqual(ids.sort(), zones.discoveryZones.map(zone => zone.id).sort());
});
