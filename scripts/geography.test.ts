import assert from 'node:assert/strict';
import test from 'node:test';
import { bounds, origin, project, xMin } from './geography';
import { centre, clipLine, clipPolygon, contains, rotation } from './geometry';
import { sampleGrid } from '../src/world/elevation';

test('Campus Pond origin and east/south metre axes', () => {
  assert.deepEqual(origin, { lat: 42.3886, lon: -72.5267 });
  assert.deepEqual(project(origin.lon, origin.lat), [0, 0]);
  assert.equal(bounds.west, -72.5415);
  assert.ok(Math.abs(xMin + 1215.49) < 0.01);
  const [x, z] = project(origin.lon + 0.001, origin.lat + 0.001);
  assert.ok(Math.abs(x - 82.13) < 0.1);
  assert.ok(Math.abs(z + 111.195) < 0.01);
});

test('bilinear sampling of a non-square grid, including edges and fractional positions', () => {
  const values = [0, 2, 4, 8, 10, 12];
  assert.equal(sampleGrid(values, 3, 2, 1.25, 0.5), 6.5);
  assert.equal(sampleGrid(values, 3, 2, 4, -2), 4);
  assert.equal(sampleGrid(values, 3, 2, 2, 1), 12);
  assert.equal(sampleGrid(values, 3, 2, -3, 0.5), 4);
});

test('a road leaving and re-entering the map has disconnected clipped paths', () => {
  const runs = clipLine([[-72.53, 42.39], [-72.55, 42.39], [-72.55, 42.38], [-72.53, 42.38]]);
  assert.equal(runs.length, 2);
  assert.equal(runs[0]![1]![0], runs[1]![0]![0]);
  assert.ok(runs[0]![1]![1] < runs[1]![0]![1]);
});

test('clipping a footprint at the west edge preserves its interior courtyard', () => {
  const [polygon] = clipPolygon([
    [[-72.545, 42.39], [-72.53, 42.39], [-72.53, 42.38], [-72.545, 42.38]],
    [[-72.535, 42.388], [-72.534, 42.388], [-72.534, 42.386], [-72.535, 42.386]],
  ]);
  assert.equal(polygon?.length, 2);
  assert.ok(contains(project(-72.531, 42.385), polygon!));
  assert.ok(!contains(project(-72.5345, 42.387), polygon!));
  assert.ok(!contains(project(-72.543, 42.385), polygon!));
});

test('landmark pose uses area centroid and Three.js Y rotation in radians', () => {
  const polygon = clipPolygon([[[-72.531, 42.391], [-72.530, 42.391], [-72.530, 42.389], [-72.531, 42.389]]])[0]!;
  const expected = project(-72.5305, 42.39);
  const actual = centre(polygon);
  assert.ok(Math.hypot(actual[0] - expected[0], actual[1] - expected[1]) < 0.15);
  assert.ok(Math.abs(rotation(polygon) - Math.PI / 2) < 1e-6);
});
