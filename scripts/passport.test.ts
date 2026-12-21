import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createDestinations } from '../src/world/destinations';
import type { BuildingFootprint, ZonesData } from '../src/world/geodata';
import { PASSPORT_STAMPS, STAMP_PLACES, createPassport } from '../src/world/passport';
import { DORMS, createUCard } from '../src/world/ucard';

const read = <T,>(name: string): T => JSON.parse(readFileSync(new URL(`../public/world/${name}.json`, import.meta.url), 'utf8'));

test('passport includes the skate and UMass Rail Jam "Send It" stamps (16 total)', () => {
  assert.equal(PASSPORT_STAMPS.length, 16);
  assert.ok(PASSPORT_STAMPS.some(([id]) => id === 'skate'));
  const railJam = PASSPORT_STAMPS.find(([id]) => id === 'rail-jam');
  assert.deepEqual(railJam, ['rail-jam', 'Send It', 'Complete a run at the UMass Rail Jam']);
});

test('passport restores earned stamps and accepts only improving sub-minute lecture finishes', t => {
  const data = new Map<string, string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { get length() { return data.size; }, key: (i: number) => [...data.keys()][i], getItem: (key: string) => data.get(key), removeItem: (key: string) => data.delete(key), setItem: (key: string, value: string) => data.set(key, value) },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });
  data.set('umass-things-to-do', '["keg-stand","pizza"]');
  assert.ok(createPassport(() => {}).has('keg-stand'), 'the old checklist carries over');
  assert.ok(!data.has('umass-things-to-do'));
  data.clear();
  const earned: string[] = [];
  const passport = createPassport(title => earned.push(title));
  passport.award('football');
  passport.award('football');
  for (const invalid of [0, NaN, 60_000, Infinity]) passport.recordLectureFinish(invalid);
  assert.equal(passport.count, 1);
  passport.recordLectureFinish(59_999);
  passport.recordLectureFinish(54_321);
  passport.recordLectureFinish(56_000);
  assert.deepEqual(earned, ['Minuteman QB', 'Late for Lecture']);
  const restoredAnnouncements: string[] = [];
  const reloaded = createPassport(title => restoredAnnouncements.push(title));
  assert.deepEqual(restoredAnnouncements, []);
  assert.equal(reloaded.count, 2);
  assert.ok(reloaded.has('football'));
  assert.ok(reloaded.has('lecture'));
  assert.equal(reloaded.lectureBestMs, 54_321);
  reloaded.award('crest');
  passport.award('pizza');
  reloaded.recordLectureFinish(47_000);
  passport.recordLectureFinish(50_000);
  passport.refresh();
  assert.ok(passport.has('crest'));
  assert.equal(passport.lectureBestMs, 47_000);
  reloaded.refresh();
  assert.ok(reloaded.has('pizza'));
});

test('every stamp place and every dorm is somewhere you can go', () => {
  const zones = read<ZonesData>('zones'), buildings = read<BuildingFootprint[]>('buildings');
  const { resolve } = createDestinations(zones);
  for (const id of Object.values(STAMP_PLACES)) assert.ok(resolve(id), id);
  const halls = DORMS.flatMap(area => area.halls);
  assert.equal(new Set(halls.map(hall => hall.id)).size, halls.length);
  for (const { name, site } of halls) assert.ok(resolve(site) ?? buildings.find(b => b.name === site), name);
});

test('the UCard line shows only what was filled in, and a dorm is optional as a start', () => {
  const card = createUCard();
  assert.equal(card.line, '');
  card.setYear(2008);
  assert.equal(card.line, 'Class of 2008');
  card.setDorm('pierpont');
  assert.equal(card.line, 'Class of 2008 · Pierpont');
  assert.equal(card.startHere, true);
  card.setStartHere(false);
  card.setDorm('moore');
  assert.equal(card.startHere, false, 'switching dorms keeps the choice');
  card.setDorm('');
  assert.equal(card.line, 'Class of 2008');
});
