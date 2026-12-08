import assert from 'node:assert/strict';
import test from 'node:test';
import { InstancedMesh, PerspectiveCamera, Scene } from 'three';
import { createSoundscape } from '../src/audio';
import { createController } from '../src/player/controller';
import {
  SKATE_MAX_SPEED,
  pickSkateFlipTrick,
  skateAcceleration,
  skateOlliePitch,
  skatePushProfile,
  skatePushPulse,
  skateRampLaunchVy,
} from '../src/player/skate-physics';
import { createAvatars } from '../src/presence/avatars';
import {
  BIKE_BIT,
  ICE_BIT,
  POSE_BYTES,
  REACTION_HI_BIT,
  SKIN_IDS,
  SKATE_BITS,
  validAppearance,
} from '../src/presence/protocol.js';
import type { TerrainData } from '../src/world/load-terrain';

test('skateAcceleration delivers rhythmic push, ~10-11 m/s flat cruise, low coast drag, and ~18 m/s downhill', () => {
  // Active push stroke (first 42% of cycle) holds flat-top stroke=1 through backward kick,
  // then rests in sideways glide pause (remaining 58%).
  const plant = skatePushProfile(0.08 * Math.PI * 2);
  const kickBack = skatePushProfile(0.32 * Math.PI * 2);
  const glidePause = skatePushProfile(0.70 * Math.PI * 2);
  assert.equal(plant.stroke, 1, 'flat-top stroke hits 1.0 by s = 0.19');
  assert.equal(kickBack.stroke, 1, 'flat-top stroke holds 1.0 through full backward extension');
  assert.ok(plant.sweep > 0.35, `kick starts by planting forward (+0.42 rad), got ${plant.sweep.toFixed(2)}`);
  assert.ok(kickBack.sweep < -1.0, `kick drives powerfully backward (-1.12 rad), got ${kickBack.sweep.toFixed(2)}`);
  assert.ok(kickBack.kneeBend >= -0.18 && kickBack.kneeBend <= -0.10, `knee opens cleanly on kickback (${kickBack.kneeBend.toFixed(2)})`);
  assert.equal(glidePause.stroke, 0);
  assert.ok(kickBack.pulse > glidePause.pulse);
  assert.ok(skatePushPulse(0.21 * Math.PI * 2) > skatePushPulse(0.75 * Math.PI * 2));

  // Simulate flat cruise for 9 seconds with the ~1.5s two-phase push cadence (push = 0.68).
  let v = 0;
  let phase = 0;
  const dt = 1 / 60;
  for (let i = 0; i < 540; i++) {
    phase += dt * 4.2;
    v = Math.min(SKATE_MAX_SPEED, Math.max(0, v + skateAcceleration(v, 0, 0.68, 0, phase) * dt));
  }
  assert.ok(v >= 9.6 && v <= 11.4, `expected ~10-11 m/s flat cruise, got ${v.toFixed(2)}`);

  // Coasting has low drag (retains over 65% of speed after 3 seconds on flat).
  let coastV = v;
  for (let i = 0; i < 180; i++) {
    coastV = Math.max(0, coastV + skateAcceleration(coastV, 0, 0, 0, 0) * dt);
  }
  assert.ok(coastV > v * 0.65, `expected low coast friction, retained ${coastV.toFixed(2)} of ${v.toFixed(2)}`);

  // Bombing Orchard Hill (-0.20 grade) approaches ~18 m/s.
  let hillV = 0;
  for (let i = 0; i < 600; i++) {
    phase += dt * 4.85;
    hillV = Math.min(SKATE_MAX_SPEED, Math.max(0, hillV + skateAcceleration(hillV, -0.20, 0.84, 0, phase) * dt));
  }
  assert.ok(hillV >= 16.5 && hillV <= 18.2, `expected ~17-18 m/s bombing downhill, got ${hillV.toFixed(2)}`);

  // Campus stairs (grade ~0.35-0.45) should not auto-launch, while steep ramp transitions (>=0.62) do.
  assert.equal(skateRampLaunchVy(8, 0.42, 0), 0);
  assert.ok(skateRampLaunchVy(8, 0.72, 0) > 3.8);
});

test('pickSkateFlipTrick selects all four flip tricks deterministically and skateOlliePitch pops nose up', () => {
  assert.equal(pickSkateFlipTrick(-0.4, 6), 'KICKFLIP');
  assert.equal(pickSkateFlipTrick(-0.4, 10.5), '360 FLIP');
  assert.equal(pickSkateFlipTrick(0.4, 8), 'HEELFLIP');
  assert.equal(pickSkateFlipTrick(0, 6), 'POP SHUVIT');
  assert.equal(pickSkateFlipTrick(0, 10.5), 'KICKFLIP');

  assert.ok(skateOlliePitch(4.8, 0.2) > 0.45);
  assert.ok(Math.abs(skateOlliePitch(0, 0.7)) < 0.05);
  assert.equal(skateOlliePitch(3, 0), 0);
});

test('controller swaps Bike/Skateboard via [K], mounts via [B], ollies & flip-tricks on 2nd Space tap, and shows trick callout', (t) => {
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
  const key = (type: string, code: string) =>
    keyboard.dispatchEvent(Object.assign(new Event(type), { code }));

  try {
    assert.equal(player.state.ridePreference, 'bike');
    key('keydown', 'KeyK');
    assert.equal(player.state.ridePreference, 'skate');
    assert.equal(player.state.mode, 'walk');

    key('keydown', 'KeyB');
    assert.equal(player.state.mode, 'skate');
    player.update(1 / 60);
    const skateBoxCount = (player.model.children[3] as InstancedMesh).count;

    // Dismount hides skateboard geometry.
    key('keydown', 'KeyB');
    assert.equal(player.state.mode, 'walk');
    player.update(1 / 60);
    const walkBoxCount = (player.model.children[3] as InstancedMesh).count;
    assert.ok(skateBoxCount - walkBoxCount >= 8, 'skateboard parts render only in skate mode');

    // Mount, push forward, ollie, then 2nd Space tap mid-air for flip trick -> callout on landing.
    key('keydown', 'KeyB');
    key('keydown', 'KeyW');
    for (let i = 0; i < 60; i++) player.update(1 / 60);
    key('keydown', 'Space'); // 1st tap: ollie
    key('keyup', 'Space');
    for (let i = 0; i < 8; i++) player.update(1 / 60);
    assert.ok(player.pos.y > 0.25, 'ollie lifts skater off ground');

    key('keydown', 'Space'); // 2nd tap: flip trick
    key('keyup', 'Space');
    for (let i = 0; i < 70; i++) player.update(1 / 60);
    assert.ok(Math.abs(player.pos.y) < 1e-6, 'skater lands cleanly');
    assert.ok(player.lastTrickCallout, 'landing after flip trick triggers callout');
    assert.match(player.lastTrickCallout.text, /(KICKFLIP|HEELFLIP|POP SHUVIT|360 FLIP)!$/);

    // Block skating during bike race time trial.
    player.setBikeRaceActive(true);
    assert.equal(player.state.mode, 'walk');
    key('keydown', 'KeyK');
    assert.equal(player.state.ridePreference, 'skate');
    key('keydown', 'KeyB'); // keyboard B is locked during bike race
    assert.equal(player.state.mode, 'walk');
    player.toggleBike(); // race starter mounts bike regardless of skate preference
    assert.equal(player.state.mode, 'bike');
    player.setBikeRaceActive(false);
  } finally {
    player.dispose();
    audio.dispose();
  }
});

test('9-byte protocol keeps POSE_BYTES=9 and encodes skateboarding via SKATE_BITS = BIKE_BIT | ICE_BIT', () => {
  assert.equal(POSE_BYTES, 9);
  assert.equal(SKATE_BITS, BIKE_BIT | ICE_BIT);
  for (let i = 0; i < SKIN_IDS.length; i++) {
    const flags = (i << 1) | SKATE_BITS | REACTION_HI_BIT;
    assert.equal(validAppearance(flags), true);
  }

  const scene = new Scene();
  const avatars = createAvatars(scene);
  try {
    avatars.begin();
    avatars.add({
      x: 5, y: 10, z: 5, heading: 0.2, phase: 1.5,
      bike: false, skate: true, character: 'sam', seated: false, swim: false, pondIce: false,
    }, 1, true, 0.7);
    avatars.end();
    const remote = scene.getObjectByName('Remote player 1')!;
    assert.ok(remote, 'remote skateboarder renders full avatar rig in detailed mode');
    const remoteBoxes = (remote.children[3] as InstancedMesh).count;

    avatars.begin();
    avatars.add({
      x: 5, y: 10, z: 5, heading: 0.2, phase: 1.5,
      bike: false, skate: false, character: 'sam', seated: false, swim: false, pondIce: false,
    }, 1, true, 0.7);
    avatars.end();
    const walkBoxes = (remote.children[3] as InstancedMesh).count;
    assert.ok(remoteBoxes - walkBoxes >= 8, 'remote skater shows skateboard mesh');
  } finally {
    avatars.dispose();
  }
});

test('skateRampLaunchVy launches cleanly at curved ramp lips and skips flat or slow rolling', () => {
  assert.equal(skateRampLaunchVy(3.0, 0.55, 0.0), 0);
  assert.equal(skateRampLaunchVy(8.0, 0.12, 0.0), 0);
  assert.equal(skateRampLaunchVy(8.0, 0.55, 0.52), 0);
  const lipVy = skateRampLaunchVy(8.5, 0.65, 0.02);
  assert.ok(lipVy >= 4.2 && lipVy <= 7.2, `expected crisp lip launch velocity, got ${lipVy}`);
});
