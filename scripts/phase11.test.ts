import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { createSoundscape } from '../src/audio';
import { HORIZON_FOG_UNIFORMS } from '../src/engine/horizon-fog';
import { createController } from '../src/player/controller';
import type { TerrainData } from '../src/world/load-terrain';

test('Phase 11 overlook deck holds elevated altitude and constrains deck perimeter', (t) => {
  const keyboard = new EventTarget();
  Object.defineProperty(globalThis, 'window', { value: keyboard, configurable: true });
  Object.defineProperty(globalThis, 'HTMLInputElement', { value: class {}, configurable: true });
  Object.defineProperty(globalThis, 'HTMLButtonElement', { value: class {}, configurable: true });
  t.after(() => {
    for (const key of ['window', 'HTMLInputElement', 'HTMLButtonElement']) {
      Reflect.deleteProperty(globalThis, key);
    }
  });

  const data = {
    buildings: [],
    zones: { landmarkFootprints: [] },
    roadsPaths: { pond: [] },
    campus: { metadata: { xMin: -1000, zMin: -1000, width: 201, height: 201, stepX: 10, stepZ: 10 } },
  } as unknown as TerrainData;

  const audio = createSoundscape();
  const camera = new PerspectiveCamera(58, 1, 0.5, 1000);
  const player = createController(new EventTarget() as HTMLCanvasElement, camera, data, () => 0, audio);
  try {
    player.teleport(-116.5, -130, 2.2, 0.1, {
      id: 'du-bois-overlook',
      name: 'Du Bois 26F Overlook',
      x: -126.4,
      z: -138.7,
      radius: 14.5,
      deckY: 89,
    });
    assert.ok(player.overlook);
    assert.equal(player.pos.y, 89);

    // Walking on the 26F roof terrace stays at deckY and clamps within the perimeter radius.
    keyboard.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyW' }));
    for (let i = 0; i < 180; i++) player.update(1 / 60);
    keyboard.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyW' }));
    assert.equal(player.pos.y, 89);
    const dist = Math.hypot(player.pos.x - (-126.4), player.pos.z - (-138.7));
    assert.ok(dist <= 14.51, `expected clamped deck perimeter <=14.5m, got ${dist}`);

    // Teleporting back to campus clears the overlook platform.
    player.teleport(0, 0, 0);
    assert.equal(player.overlook, undefined);
    assert.equal(player.pos.y, 0);
  } finally {
    player.dispose();
    audio.dispose();
  }
});

test('Horizon fog exposes toggleable McGuirk and Garber floodlight uniform channels', () => {
  const prev = HORIZON_FOG_UNIFORMS.uStadiumLights.value.clone();
  try {
    HORIZON_FOG_UNIFORMS.uStadiumLights.value.set(1, 0);
    assert.equal(HORIZON_FOG_UNIFORMS.uStadiumLights.value.x, 1);
    assert.equal(HORIZON_FOG_UNIFORMS.uStadiumLights.value.y, 0);
  } finally {
    HORIZON_FOG_UNIFORMS.uStadiumLights.value.copy(prev);
  }
  const vec = new Vector3();
  assert.equal(vec.length(), 0);
});
