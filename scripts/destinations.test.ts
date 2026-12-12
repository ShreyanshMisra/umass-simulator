import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import type { ZonesData } from '../src/world/geodata';
import { createDestinations, previousStop, unvisited, viewpointUrl } from '../src/world/destinations';

const zones: ZonesData = JSON.parse(await readFile(new URL('../public/world/zones.json', import.meta.url), 'utf8'));
const { places, resolve } = createDestinations(zones);

test('every map label round-trips through shared links', () => {
  assert.equal(new Set(places.map(p => p.id)).size, places.length);
  for (const place of places) {
    assert.equal(resolve(place.id), place);
    assert.ok(place.anchor.every(Number.isFinite));
  }
  for (const site of zones.landmarks) assert.ok(resolve(site.id), site.name);
  assert.deepEqual(resolve('amherst-town-common')?.anchor,
    zones.discoveryZones.find(z => z.id === 'amherst-town-common')!.travelPoint);
});

test('legacy aliases and direct links resolve to the same destination', () => {
  for (const [alias, id] of Object.entries({
    DuBois: 'du-bois', 'dubois-overlook': 'du-bois-overlook', mcguirk: 'mcguirk-stadium',
    garber: 'garber-field', spoke: 'the-spoke', chapel: 'old-chapel', pond: 'campus-pond',
    'skate-park': 'umass-skate-park', 'rail-jam': 'southwest-rail-jam',
  })) {
    assert.ok(resolve(id));
    assert.equal(resolve(alias), resolve(id));
  }
  for (const id of ['constructor', '__proto__', 'missing']) assert.equal(resolve(id), undefined);
});

test('unvisited filter covers both sheets and excludes viewpoints even at completion', () => {
  const all = unvisited(places, new Set());
  assert.ok(all.some(p => p.id === 'du-bois'));
  assert.ok(all.some(p => p.id === 'antonios'));
  assert.ok(all.every(p => p.kind !== 'viewpoint'));
  assert.deepEqual(unvisited(places, new Set(all.map(p => p.id))), []);
});

test('viewpoint links keep only the public destination and lighting', () => {
  const url = new URL('https://example.org/sub/?room=abc&debugCam=1&launch=1&cinema=1#private');
  assert.equal(viewpointUrl(url, 'du-bois', 'night'), 'https://example.org/sub/?loc=du-bois&tod=night');
});

test('return restores safe coordinates and uses named arrivals for blocked or moving departures', () => {
  const stop = resolve('du-bois-overlook')!;
  assert.equal(previousStop(stop, [1, 2], 0, true, true), stop);
  assert.equal(previousStop(stop, [1, 2], 0, false, false), stop);
  assert.deepEqual(previousStop(stop, [1, 2], 1, false, true), { ...stop, anchor: [1, 2], returnHeading: 1 });
});
