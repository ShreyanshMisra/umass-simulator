import { captureKey, parseAuditFlags, currentPair, pairFile, type AuditManifestEntry } from './audit-shared';
import assert from 'node:assert/strict';
import test from 'node:test';
import { bounds, origin, project, toLonLat } from './geography';
import { computeHeadingDeg, computePitchDeg, streetViewHorizontalFovDeg } from './audit-shared';

test('toLonLat is the exact inverse of project across campus and boundary coordinates', () => {
  const samples: [lon: number, lat: number][] = [
    [origin.lon, origin.lat],
    [bounds.west, bounds.north],
    [bounds.east, bounds.south],
    [-72.528412, 42.389876], // Du Bois area
    [-72.533105, 42.382145], // Southwest area
    [-72.519823, 42.375412], // Downtown Amherst
    [-72.522111, 42.397654], // Sylvan / North
  ];
  for (const [lon, lat] of samples) {
    const [x, z] = project(lon, lat);
    const [invLon, invLat] = toLonLat(x, z);
    assert.ok(Math.abs(invLon - lon) < 1e-12, `lon round-trip error for ${lon}: ${invLon}`);
    assert.ok(Math.abs(invLat - lat) < 1e-12, `lat round-trip error for ${lat}: ${invLat}`);
  }

  // Also test world -> lon/lat -> world round-trip
  for (const [x, z] of [
    [0, 0],
    [-126, -139],
    [577, 1378],
    [-765, 1256],
    [646, -407],
  ] as const) {
    const [lon, lat] = toLonLat(x, z);
    const [rx, rz] = project(lon, lat);
    assert.ok(Math.abs(rx - x) < 1e-9, `x round-trip error for ${x}: ${rx}`);
    assert.ok(Math.abs(rz - z) < 1e-9, `z round-trip error for ${z}: ${rz}`);
  }
});

test('computeHeadingDeg maps North=0, East=90, South=180, West=270', () => {
  // +X is East, +Z is South, -Z is North, -X is West
  assert.ok(Math.abs(computeHeadingDeg(0, 0, 0, -50) - 0) < 1e-9);
  assert.ok(Math.abs(computeHeadingDeg(0, 0, 50, 0) - 90) < 1e-9);
  assert.ok(Math.abs(computeHeadingDeg(0, 0, 0, 50) - 180) < 1e-9);
  assert.ok(Math.abs(computeHeadingDeg(0, 0, -50, 0) - 270) < 1e-9);

  // Diagonal quadrants
  assert.ok(Math.abs(computeHeadingDeg(10, 20, 20, 10) - 45) < 1e-9); // NE
  assert.ok(Math.abs(computeHeadingDeg(10, 20, 20, 30) - 135) < 1e-9); // SE
  assert.ok(Math.abs(computeHeadingDeg(10, 20, 0, 30) - 225) < 1e-9); // SW
  assert.ok(Math.abs(computeHeadingDeg(10, 20, 0, 10) - 315) < 1e-9); // NW
});

test('computePitchDeg and streetViewHorizontalFovDeg match camera geometry', () => {
  assert.ok(Math.abs(computePitchDeg(0, 2.2, 0, 0, 2.2, -50) - 0) < 1e-9);
  assert.ok(Math.abs(computePitchDeg(0, 0, 0, 0, 30, -30) - 45) < 1e-9);
  assert.ok(Math.abs(computePitchDeg(0, 30, 0, 0, 0, -30) + 45) < 1e-9);
  assert.equal(streetViewHorizontalFovDeg(58, 16 / 9), 89);
});

test('audit filters accept both syntaxes and reject unintended full runs', () => {
  assert.deepEqual(parseAuditFlags(['--only', 'student-union', '--district', 'academic-core']),
    parseAuditFlags(['--only=student-union', '--district=academic-core']));
  for (const args of [['--only'], ['--only='], ['--district='], ['--onyl=a'], ['--only', '--force'], ['--only=a', '--only=b']]) {
    assert.throws(() => parseAuditFlags(args));
  }
});

test('audit pairs depend on capture parameters and exclude game-only entries', async () => {
  const entry: AuditManifestEntry = {
    id: 'test', name: 'Test', district: 'downtown', type: 'generic', buildingIds: [],
    archetypeOrModule: 'test', heightM: 10, cam: [1,2,3], look: [4,5,6],
    headingDeg: 10, pitchDeg: 5, status: 'streetview', streetViewFile: 'test.jpg',
  };
  assert.notEqual(captureKey(['pano', 90]), captureKey(['pano', 80]));
  assert.notEqual(pairFile(entry), pairFile({ ...entry, headingDeg: 40 }));
  assert.notEqual(pairFile(entry), pairFile({ ...entry, streetViewFile: 'changed.jpg' }));
  assert.equal(await currentPair({ ...entry, status: 'game-only' }), undefined);
});
