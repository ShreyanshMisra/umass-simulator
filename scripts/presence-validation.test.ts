import assert from 'node:assert/strict';
import test from 'node:test';
import { createOriginAllowlist } from '../server/origins.js';
import { isValidPose, terrainHeight } from '../server/terrain.js';
import { OVERLOOKS } from '../src/world/overlooks.js';

test('presence accepts production and HTTP loopback origins and exact preview opt-ins', () => {
  const preview = 'https://umass-git-preview.vercel.app';
  assert.equal(createOriginAllowlist()(preview), false);
  const allowed = createOriginAllowlist(` ${preview}, , https://another-preview.vercel.app `);
  for (const origin of [
    'https://www.umasssimulator.com', 'https://umasssimulator.com',
    'http://localhost:5173', 'http://127.0.0.1:4173', 'http://localhost',
    preview, 'https://another-preview.vercel.app',
  ]) {
    assert.equal(allowed(origin), true, origin);
  }
  for (const origin of [
    'https://localhost:5173', 'http://localhost.evil.example:5173', 'http://127.0.0.2:5173',
    'http://localhost:65536', 'http://localhost:5173/', 'http://localhost:5173?x=1',
    'http://user@localhost:5173', 'https://www.umasssimulator.com.evil.example',
    'https://umasssimulator.com:444', 'https://unlisted-preview.vercel.app',
    `${preview}, https://umasssimulator.com`, 'null', '', undefined,
  ]) {
    assert.equal(allowed(origin), false, String(origin));
  }
});

test('presence accepts terrain-relative poses and drops out-of-bounds or airborne poses', () => {
  for (const [x, z] of [[0, 0], [390, -340], [-760, 1256]] as const) {
    const ground = terrainHeight(x, z);
    for (const offset of [-3, 0, 2.5, 8]) {
      assert.equal(isValidPose(x, ground + offset, z), true);
    }
    for (const offset of [-30, 30, 120]) {
      assert.equal(isValidPose(x, ground + offset, z), false);
    }
  }
  for (const [x, z] of [[-1500, 0], [1500, 0], [0, -1500], [0, 2000]] as const) {
    assert.equal(isValidPose(x, terrainHeight(x, z), z), false);
  }
  assert.equal(isValidPose(0, NaN, 0), false);
});

test('presence accepts both overlook arrivals and deck jumps within each footprint', () => {
  for (const deck of Object.values(OVERLOOKS)) {
    const y = terrainHeight(deck.x, deck.z) + deck.heightAboveTerrain;
    const rounded = Math.round(y * 10) / 10;
    assert.equal(isValidPose(deck.arrivalX, rounded, deck.arrivalZ), true, deck.name);
    assert.equal(isValidPose(deck.x + deck.radius, rounded + 3, deck.z), true, deck.name);
    assert.equal(isValidPose(deck.x, rounded + 10, deck.z), false, deck.name);
    assert.equal(isValidPose(deck.x - deck.radius - 1, rounded, deck.z), false, deck.name);
  }
});

test('presence allows Northeast DIY Mini-Ramp and Southwest Rail Jam vertical play bounds', () => {
  const diyG = terrainHeight(148.5, -692.5);
  assert.equal(isValidPose(148.5, diyG + 6.5, -692.5), true);
  assert.equal(isValidPose(148.5, diyG + 14.0, -692.5), false);

  const jamG = terrainHeight(-288.5, 638.0);
  assert.equal(isValidPose(-288.5, jamG + 15.0, 638.0), true);
  assert.equal(isValidPose(-288.5, jamG + 20.0, 638.0), false);
});
