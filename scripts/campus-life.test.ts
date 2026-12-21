import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Vector3 } from 'three';
import { createMinuteLimiter } from '../server/limiter.js';
import { hourStrike, placeMix } from '../src/audio/places';
import { amherstTimeOfDay, sunHeight } from '../src/engine/amherst-time';
import { createQualityScaler } from '../src/engine/quality';
import type { RoadsPathsData } from '../src/world/geodata';
import { createStudents, walkGraph } from '../src/world/students';

const { roads }: RoadsPathsData = JSON.parse(readFileSync(new URL('../public/world/roads-paths.json', import.meta.url), 'utf8'));

function seeded(seed = 7) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

test('students keep to the paths near the player and thin out at night', () => {
  assert.ok(walkGraph(roads).length > 500);
  const students = createStudents(roads, () => 0, () => true, seeded());
  const player = new Vector3(-60, 0, -20), camera = new Vector3(-60, 3, -14);
  for (let i = 0; i < 600; i++) students.update(1 / 30, player, camera);
  const day = students.count;
  assert.ok(day >= 8 && day <= 28, `${day} students by day`);
  assert.equal(students.mesh.count, day);
  for (const { x, z } of students.walkers) assert.ok(Math.hypot(x - player.x, z - player.z) < 130);
  students.setTimeOfDay('night');
  students.reset();
  for (let i = 0; i < 600; i++) students.update(1 / 30, player, camera);
  assert.ok(students.count < day / 2, `${students.count} at night against ${day}`);
  students.dispose();
});

test('Amherst time follows the sun over campus', () => {
  // Solar noon in Amherst: 71.0 degrees in June, 24.2 in December.
  assert.ok(Math.abs(sunHeight(new Date('2026-06-21T16:52:00Z')) - 71) < 0.7);
  assert.ok(Math.abs(sunHeight(new Date('2026-12-21T16:48:00Z')) - 24.2) < 0.7);
  assert.equal(amherstTimeOfDay(new Date('2026-10-10T17:00:00Z')), 'golden');
  assert.equal(amherstTimeOfDay(new Date('2026-10-10T22:10:00Z')), 'sunset');
  assert.equal(amherstTimeOfDay(new Date('2026-10-11T03:00:00Z')), 'night');
});

test('the bells count the hour in Amherst and stay quiet in between', () => {
  const at = (time: string) => new Date(`2026-10-10T${time}Z`);
  assert.equal(hourStrike(at('18:59:59.900'), at('19:00:00.010')), 3);
  assert.equal(hourStrike(at('15:59:59.900'), at('16:00:00.010')), 12);
  assert.equal(hourStrike(at('19:10:00'), at('19:10:00.016')), undefined);
  assert.equal(hourStrike(at('18:10:00'), at('19:10:00')), undefined, 'a sleeping tab does not ring late');
});

test('places sound like themselves only where and when they should', () => {
  assert.ok(placeMix(130, -517, 'golden').dining > 0.9);
  assert.equal(placeMix(0, 0, 'golden').dining, 0);
  assert.equal(placeMix(-300, 640, 'golden').southwest, 0);
  assert.ok(placeMix(-300, 640, 'night').southwest > 0.9);
  assert.ok(placeMix(-126, -139, 'golden').hush > 0.9);
  assert.ok(placeMix(-104, -43, 'golden').bells > placeMix(300, 300, 'golden').bells);
});

test('Auto quality does not mistake a 30 Hz display for a slow device', () => {
  const quality = createQualityScaler(() => {}, 'auto');
  for (let i = 0; i < 24; i++) quality.recordIdle(33.4);
  for (let i = 0; i < 450; i++) quality.recordFrame(33.4);
  assert.equal(quality.resScale, 1);
  for (let i = 0; i < 45; i++) quality.recordFrame(50);
  assert.ok(quality.resScale < 1, 'a really slow frame still counts');
});

test('the minute limiter is per address and clears each minute', () => {
  let now = 0;
  const allow = createMinuteLimiter(2, () => now);
  assert.deepEqual([allow('a'), allow('a'), allow('a'), allow('b')], [true, true, false, true]);
  now = 60_000;
  assert.equal(allow('a'), true);
});
