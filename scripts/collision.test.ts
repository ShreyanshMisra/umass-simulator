import test from 'node:test';
import assert from 'node:assert/strict';
import { SpatialHash } from '../src/player/collision';
import type { Point } from '../src/world/geodata';

const box = (a: number, b: number): Point[] => [
  [a, a],
  [b, a],
  [b, b],
  [a, b],
];
const grid = new SpatialHash([[box(0, 30), box(8, 15)]]);
test('a swept rider slides along the wall without tunneling across buckets', () => {
  const [x, z] = grid.move(-50, 5, 100, 12, 0.45);
  assert.ok(x < -0.449 && x > -0.46);
  assert.ok(Math.abs(z - 17) < 0.01);
  assert.ok(grid.canStand(x, z, 0.45));
});
test('courtyards and pond islands remain traversable within buffered shores', () => {
  assert.equal(grid.canStand(10, 10, 0.45), true);
  assert.equal(grid.canStand(1, 1, 0.45), false);
  const [x, z] = grid.move(10, 10, 25, 0, 0.45);
  assert.ok(x < 14.551 && x > 14.54);
  assert.equal(z, 10);
});
test('a near miss can pass a corner, a head-on diagonal cannot cut it', () => {
  assert.deepEqual(grid.move(-2, -1, 5, 0, 0.45), [3, -1]);
  const [x, z] = grid.move(-2, -2, 5, 5, 0.45);
  assert.ok(x < 0 && z < 0 && Math.hypot(x, z) >= 0.45);
});

test('sliding along an angled wall removes the inward component and keeps the tangent', () => {
  const diagonal = new SpatialHash([[[[0, 0], [30, 30], [20, 40], [-10, 10]]]]);
  const hit = diagonal.hit(12, 6, 2, 10, 1);
  assert.ok(Math.abs(hit.nx - Math.SQRT1_2) < 1e-9);
  assert.ok(Math.abs(hit.nz + Math.SQRT1_2) < 1e-9);
  const [x, z] = diagonal.move(12, 6, 2, 10, 1);
  assert.ok(Math.abs((x - z) * Math.SQRT1_2 - 1) < 0.002);
  assert.ok(Math.abs(x + z - 30) < 0.004);
  assert.ok(diagonal.canStand(x, z, 1));
});

test('two perpendicular walls stop the residual slide at the inside corner', () => {
  const room = new SpatialHash([], box(0, 30));
  const [x, z] = room.move(5, 8, -12, -10, 1);
  assert.ok(x >= 1 && x < 1.004);
  assert.ok(z >= 1 && z < 1.004);
});
