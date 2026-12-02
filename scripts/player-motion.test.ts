import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera } from 'three';
import { createController } from '../src/player/controller';
import type { TerrainData } from '../src/world/load-terrain';
import { createSoundscape } from '../src/audio';

test('walking, jogging, cycling on grades, braking and camera toggles', (t) => {
  const keyboard = new EventTarget();
  Object.defineProperty(globalThis, 'window', { value: keyboard, configurable: true });
  Object.defineProperty(globalThis, 'HTMLInputElement', { value: class {}, configurable: true });
  Object.defineProperty(globalThis, 'HTMLButtonElement', { value: class {}, configurable: true });
  t.after(() => {
    for (const key of ['window', 'HTMLInputElement', 'HTMLButtonElement'])
      Reflect.deleteProperty(globalThis, key);
  });
  const data = {
    buildings: [],
    zones: { landmarkFootprints: [] },
    roadsPaths: { pond: [] },
    campus: { metadata: { xMin: -1000, zMin: -1000, width: 201, height: 201, stepX: 10, stepZ: 10 } },
  } as unknown as TerrainData;
  function travel(mode: 'walk' | 'jog' | 'bike', grade: number) {
    const audio = createSoundscape(),
      camera = new PerspectiveCamera(58, 1, 0.5, 1000);
    const player = createController(
      new EventTarget() as HTMLCanvasElement,
      camera,
      data,
      (x) => grade * x,
      audio,
    );
    const key = (type: string, code: string) =>
      keyboard.dispatchEvent(Object.assign(new Event(type), { code }));
    try {
      if (mode === 'bike') key('keydown', 'KeyB');
      if (mode === 'jog') key('keydown', 'ShiftLeft');
      const start = player.pos.clone();
      key('keydown', 'KeyW');
      for (let i = 0; i < 240; i++) player.update(1 / 60);
      assert.equal(player.pos.y, grade * player.pos.x);
      const distance = Math.hypot(player.pos.x - start.x, player.pos.z - start.z);
      if (mode === 'bike') {
        assert.equal(player.state.mode, 'bike');
        assert.ok(camera.fov > 58);
        key('keyup', 'KeyW');
        key('keydown', 'Space');
        for (let i = 0; i < 180; i++) player.update(1 / 60);
        assert.ok(Math.hypot(player.state.velocity.x, player.state.velocity.z) < 0.01);
        key('keydown', 'KeyV');
        player.update(1 / 60);
        assert.equal(player.model.visible, false);
        key('keydown', 'KeyB');
        assert.equal(player.state.mode, 'walk');
      }
      return distance;
    } finally {
      player.dispose();
      audio.dispose();
    }
  }
  assert.ok(travel('jog', 0) > 2 * travel('walk', 0));
  assert.ok(travel('bike', 0.15) > travel('bike', 0));
  assert.ok(travel('bike', 0) > travel('bike', -0.15));
});
