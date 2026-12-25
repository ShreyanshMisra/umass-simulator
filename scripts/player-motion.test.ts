import assert from 'node:assert/strict';
import test from 'node:test';
import { InstancedMesh, PerspectiveCamera } from 'three';
import { createController } from '../src/player/controller';
import type { TerrainData } from '../src/world/load-terrain';
import { createSoundscape } from '../src/audio';

test('walking, jogging, double-tap sprinting, cycling cruise/sprint, hops, braking and camera toggles', (t) => {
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
  function travel(mode: 'walk' | 'jog' | 'double-tap' | 'bike' | 'bike-sprint', grade: number) {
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
      if (mode === 'bike' || mode === 'bike-sprint') key('keydown', 'KeyB');
      if (mode === 'jog' || mode === 'bike-sprint') key('keydown', 'ShiftLeft');
      const start = player.pos.clone();
      if (mode === 'double-tap') {
        key('keydown', 'KeyW');
        for (let i = 0; i < 4; i++) player.update(1 / 60);
        key('keyup', 'KeyW');
        for (let i = 0; i < 4; i++) player.update(1 / 60);
      }
      key('keydown', 'KeyW');
      for (let i = 0; i < 240; i++) player.update(1 / 60);
      assert.ok(Math.abs(player.pos.y - grade * player.pos.x) < 1e-6);
      const distance = Math.hypot(player.pos.x - start.x, player.pos.z - start.z);
      if (mode === 'bike') {
        assert.equal(player.state.mode, 'bike');
        assert.ok(camera.fov > 58);
        // Bunny-hop lifts the bike smoothly off the ground and lands back on grade.
        key('keydown', 'Space');
        player.update(1 / 60);
        assert.ok(player.pos.y > grade * player.pos.x + 0.02);
        for (let i = 0; i < 60; i++) player.update(1 / 60);
        assert.ok(Math.abs(player.pos.y - grade * player.pos.x) < 1e-6);
        key('keyup', 'KeyW');
        key('keydown', 'KeyS');
        let stopped = false;
        for (let i = 0; i < 120; i++) {
          player.update(1 / 60);
          if (Math.hypot(player.state.velocity.x, player.state.velocity.z) < 0.01) { stopped = true; break; }
        }
        assert.ok(stopped, 'braking stops forward motion');
        // Holding S after stopping backs the bike up very slowly to unstick.
        for (let i = 0; i < 60; i++) player.update(1 / 60);
        const revSpeed = Math.hypot(player.state.velocity.x, player.state.velocity.z);
        assert.ok(revSpeed > 0.5 && revSpeed <= 1.65, `expected slow reverse speed, got ${revSpeed}`);
        const fwdDot = player.state.velocity.x * Math.sin(player.state.heading)
          - player.state.velocity.z * Math.cos(player.state.heading);
        assert.ok(fwdDot < -0.5, 'reverse velocity points backward');
        assert.ok(player.model.children.some(child => child.receiveShadow), 'buildings and trees shade the player');
        key('keyup', 'KeyS');
        key('keydown', 'KeyV');
        player.update(1 / 60);
        assert.equal(player.model.visible, false);
        key('keydown', 'KeyB');
        assert.equal(player.state.mode, 'walk');
        player.update(1 / 60);
        const boxCountWalk = (player.model.children[3] as InstancedMesh).count;
        key('keydown', 'KeyB');
        player.update(1 / 60);
        const boxCountBike = (player.model.children[3] as InstancedMesh).count;
        assert.ok(boxCountBike - boxCountWalk >= 10, 'bike rack, fenders, pedals and basket must hide while walking');
      }
      if (mode === 'walk') {
        key('keydown', 'Space');
        player.update(1 / 60);
        assert.ok(player.pos.y > grade * player.pos.x + 0.02);
      }
      return distance;
    } finally {
      player.dispose();
      audio.dispose();
    }
  }
  const walkDist = travel('walk', 0);
  const jogDist = travel('jog', 0);
  const tapDist = travel('double-tap', 0);
  assert.ok(jogDist > 2 * walkDist);
  assert.ok(tapDist > 1.8 * walkDist);
  assert.ok(travel('bike-sprint', 0) > travel('bike', 0) * 1.25);
  assert.ok(travel('bike', 0.15) > travel('bike', 0));
  assert.ok(travel('bike', 0) > travel('bike', -0.15));
});
