import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PASSPORT_STAMPS, createPassport } from '../src/world/passport';

test('passport includes the skate and UMass Rail Jam "Send It" stamps (13 total)', () => {
  assert.equal(PASSPORT_STAMPS.length, 13);
  assert.ok(PASSPORT_STAMPS.some(([id]) => id === 'skate'));
  const railJam = PASSPORT_STAMPS.find(([id]) => id === 'rail-jam');
  assert.deepEqual(railJam, ['rail-jam', 'Send It', 'Complete a run at the UMass Rail Jam']);
});

test('passport restores earned stamps and accepts only improving sub-minute lecture finishes', t => {
  const data = new Map<string, string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { get length() { return data.size; }, key: (i: number) => [...data.keys()][i], getItem: (key: string) => data.get(key), setItem: (key: string, value: string) => data.set(key, value) },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });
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
