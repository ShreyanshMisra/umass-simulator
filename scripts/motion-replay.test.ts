import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { createController } from '../src/player/controller';
import { createSoundscape } from '../src/audio';
import type { TerrainData } from '../src/world/load-terrain';

test('input replay at 30/60/120 Hz covers walk, jump, skate, dismount, bus exit and travel', t => {
  const keyboard = new EventTarget();
  for (const [key, value] of Object.entries({ window: keyboard, HTMLInputElement: class {}, HTMLButtonElement: class {} })) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => { Reflect.deleteProperty(globalThis, key); });
  }
  const world = { buildings: [], zones: { landmarkFootprints: [] }, roadsPaths: { pond: [] },
    campus: { metadata: { xMin: -1000, zMin: -1000, width: 201, height: 201, stepX: 10, stepZ: 10 } },
  } as unknown as TerrainData;
  function run(hz: number) {
    const audio = createSoundscape();
    let hops = 0;
    const player = createController(new EventTarget() as HTMLCanvasElement, new PerspectiveCamera(), world,
      () => 0, audio, undefined, undefined, () => hops++);
    const key = (code: string, type = 'keydown') => keyboard.dispatchEvent(Object.assign(new Event(type), { code }));
    function advance(seconds: number) {
      for (let i = 0; i < hz * seconds; i++) player.update(1 / hz);
    }
    try {
      player.teleport(50, 50, 0);
      key('KeyW');
      advance(1);
      key('Space');
      key('Space', 'keyup');
      advance(1);
      assert.equal(player.pos.y, 0);
      assert.equal(hops, 1);
      const walk = player.pos.z;
      player.setRidePreference('skate');
      key('KeyB');
      assert.equal(player.state.mode, 'skate');
      advance(2);
      const skate = player.pos.z;
      key('KeyB');
      key('KeyW', 'keyup');
      assert.equal(player.state.mode, 'walk');
      player.boardBus(new Vector3(8, 0, 20), 0);
      assert.ok(player.state.ridingBus);
      player.teleport(30, 80, Math.PI);
      advance(1);
      assert.equal(player.state.ridingBus, false);
      assert.deepEqual(player.state.position, { x: 30, y: 0, z: 80 });
      assert.equal(hops, 1);
      return { walk, skate };
    } finally {
      player.dispose();
      audio.dispose();
    }
  }
  const samples = [30, 60, 120].map(run);
  t.diagnostic(JSON.stringify(samples));
  for (const key of ['walk', 'skate'] as const) {
    const values = samples.map(sample => sample[key]);
    assert.ok(Math.max(...values) - Math.min(...values) < 0.25, key);
  }
});
