import assert from 'node:assert/strict';
import test from 'node:test';
import { InstancedMesh } from 'three';
import { createAvatar } from '../src/player/avatar';
import {
  COMBO_BANKED_DISPLAY,
  COMBO_LINK_WINDOW,
  TrickComboTracker,
} from '../src/player/trick-combo';
import {
  PARACHUTE_CRUISE_SPEED,
  PARACHUTE_DIVE_SPEED,
  PARACHUTE_FLARE_SPEED,
  PARACHUTE_FREEFALL_TIME,
  PARACHUTE_LAUNCH_OUTWARD,
  ParachuteGlide,
} from '../src/player/parachute';
import {
  BIKE_BIT,
  ICE_BIT,
  PARACHUTE_BITS,
  POSE_BYTES,
  REACTION_HI_BIT,
  SEATED_BIT,
  SKATE_BITS,
  SKIN_IDS,
  SNOW_BITS,
  SNOW_BOARD_BITS,
  SWIM_BIT,
  validAppearance,
} from '../src/presence/protocol.js';
import { OVERLOOKS } from '../src/world/overlooks.js';
import { isValidPose, terrainHeight } from '../server/terrain.js';

test('TrickComboTracker chains tricks, scales multipliers, ticks continuous grinds, and banks on expiry', () => {
  const bankedEvents: { mult: number; total: number; isNewBest: boolean }[] = [];
  const tracker = new TrickComboTracker(500, (mult, total, isNewBest) => {
    bankedEvents.push({ mult, total, isNewBest });
  });

  assert.equal(tracker.snapshot.status, 'idle');
  assert.equal(tracker.snapshot.active, false);

  // Ollie (100) + Kickflip (300) + 50-50 Grind (200) -> 600 * 3 = 1800
  assert.equal(tracker.recordTrick('OLLIE!'), true);
  assert.equal(tracker.snapshot.multiplier, 1);
  assert.equal(tracker.snapshot.total, 100);

  // Mid-air pauses link timer.
  tracker.step(4.0, { airborne: true, grinding: false });
  assert.equal(tracker.snapshot.status, 'building');
  assert.equal(tracker.snapshot.timerFrac, 1);

  assert.equal(tracker.recordTrick('KICKFLIP!'), true);
  assert.equal(tracker.snapshot.multiplier, 2);
  assert.equal(tracker.snapshot.total, 800);

  assert.equal(tracker.recordTrick('50-50 GRIND!'), true);
  assert.equal(tracker.snapshot.multiplier, 3);
  assert.deepEqual(tracker.snapshot.tricks, ['OLLIE', 'KICKFLIP', '50-50 GRIND']);
  assert.equal(tracker.snapshot.basePoints, 600);
  assert.equal(tracker.snapshot.total, 1800);

  // Continuous grind adds +160 pts/sec and pauses link expiry.
  tracker.step(1.0, { airborne: false, grinding: true });
  assert.equal(tracker.snapshot.basePoints, 760);
  assert.equal(tracker.snapshot.total, 2280);
  assert.equal(tracker.snapshot.timerFrac, 1);

  // On ground, link window ticks down cleanly over COMBO_LINK_WINDOW (2.6 s).
  tracker.step(1.3, { airborne: false, grinding: false });
  assert.equal(tracker.snapshot.status, 'building');
  assert.ok(Math.abs(tracker.snapshot.timerFrac - 0.5) < 0.02);

  // Finishing link expiry banks combo as a new personal best (> 500).
  tracker.step(COMBO_LINK_WINDOW, { airborne: false, grinding: false });
  assert.equal(tracker.snapshot.status, 'landed');
  assert.equal(tracker.snapshot.active, true);
  assert.equal(tracker.snapshot.total, 2280);
  assert.equal(tracker.snapshot.isNewBest, true);
  assert.equal(tracker.snapshot.bestCombo, 2280);
  assert.equal(bankedEvents.length, 1);
  assert.deepEqual(bankedEvents[0], { mult: 3, total: 2280, isNewBest: true });

  // After landed display timer expires, combo hides cleanly back to idle.
  tracker.step(COMBO_BANKED_DISPLAY + 0.1, { airborne: false, grinding: false });
  assert.equal(tracker.snapshot.status, 'idle');
  assert.equal(tracker.snapshot.active, false);

  // Rail Jam aerials + cancel() clears cleanly without phantom points.
  assert.equal(tracker.recordTrick('RODEO 540!'), true);
  assert.equal(tracker.snapshot.basePoints, 750);
  tracker.cancel();
  assert.equal(tracker.snapshot.status, 'idle');
  assert.equal(tracker.snapshot.bestCombo, 2280);
});

test('ParachuteGlide launches clear of Du Bois 26F, opens chute after 0.45 s freefall, steers, dives/flares, and lands', () => {
  const glide = new ParachuteGlide();
  const db = OVERLOOKS['du-bois-overlook'];
  const startGround = terrainHeight(db.x, db.z);
  const startY = startGround + db.heightAboveTerrain;
  const heading = 2.24;

  const init = glide.start(db.arrivalX, startY, db.arrivalZ, heading, {
    cx: db.x,
    cz: db.z,
    minRadius: db.radius + 8.0,
  });
  assert.equal(PARACHUTE_FREEFALL_TIME, 0.45);
  assert.equal(init.active, true);
  assert.equal(init.phase, 'freefall');
  assert.equal(init.canopyOpen, 0);
  assert.ok(Math.hypot(init.x - db.arrivalX, init.z - db.arrivalZ) >= PARACHUTE_LAUNCH_OUTWARD - 0.01);
  assert.ok(Math.hypot(init.x - db.x, init.z - db.z) >= db.radius + 7.99);

  // Freefall during first 0.45 s.
  let step = init;
  for (let i = 0; i < 6; i++) {
    step = glide.step(0.06, { forward: 0, side: 0 }, (x, _y, z) => terrainHeight(x, z));
  }
  assert.equal(step.phase, 'freefall');
  assert.equal(step.canopyOpen, 0);
  assert.ok(step.vy < -2, `expected downward freefall acceleration, got vy=${step.vy.toFixed(2)}`);

  // Chute snaps open past 0.45 s and glides near 12 m/s, -2.8 m/s.
  for (let i = 0; i < 30; i++) {
    step = glide.step(0.05, { forward: 0, side: 0 }, (x, _y, z) => terrainHeight(x, z));
  }
  assert.equal(step.phase, 'gliding');
  assert.equal(step.canopyOpen, 1);
  assert.ok(Math.abs(step.speed - PARACHUTE_CRUISE_SPEED) < 0.8, `cruise speed near 12 m/s, got ${step.speed.toFixed(2)}`);

  // Dive speeds up and banks when turning right.
  const headingBeforeTurn = step.heading;
  for (let i = 0; i < 20; i++) {
    step = glide.step(0.05, { forward: 1, side: 1 }, (x, _y, z) => terrainHeight(x, z));
  }
  assert.ok(step.speed > PARACHUTE_CRUISE_SPEED + 2 && step.speed <= PARACHUTE_DIVE_SPEED + 0.1);
  assert.ok(step.heading > headingBeforeTurn + 0.8);
  assert.ok(step.bank > 0.25);

  // Flare slows descent and horizontal speed.
  for (let i = 0; i < 25; i++) {
    step = glide.step(0.05, { forward: -1, side: 0 }, (x, _y, z) => terrainHeight(x, z));
  }
  assert.ok(step.speed < PARACHUTE_CRUISE_SPEED - 2 && step.speed >= PARACHUTE_FLARE_SPEED - 0.1);

  // Glide all the way to touchdown across campus.
  let landed = false;
  for (let i = 0; i < 1200; i++) {
    step = glide.step(0.05, { forward: 0, side: 0 }, (x, _y, z) => terrainHeight(x, z));
    if (step.landedJustNow) {
      landed = true;
      break;
    }
  }
  assert.equal(landed, true, 'parachute reaches clean touchdown');
  assert.equal(step.active, false);
  assert.equal(step.heightAboveGround, 0);
  assert.ok(step.distanceM > 220, `expected long campus glide distance, got ${step.distanceM.toFixed(1)} m`);

  // Canopy geometry renders when parachuting=true on the avatar.
  const avatar = createAvatar();
  try {
    avatar.animate({
      character: 'sam',
      riding: false,
      parachuting: false,
      phase: 0,
      steer: 0,
      lean: 0,
      strideAmp: 0,
      sprinting: false,
      airHeight: 0,
      airPitch: 0,
      landDip: 0,
    });
    const walkBoxes = (avatar.model.children[3] as InstancedMesh).count;
    avatar.animate({
      character: 'sam',
      riding: false,
      parachuting: true,
      parachuteOpen: 1,
      parachuteBank: 0.2,
      phase: 0,
      steer: 0.5,
      lean: 0.2,
      strideAmp: 0,
      sprinting: false,
      airHeight: 35,
      airPitch: 0,
      landDip: 0,
    });
    const chuteBoxes = (avatar.model.children[3] as InstancedMesh).count;
    assert.ok(chuteBoxes - walkBoxes >= 10, 'parachute canopy adds maroon/cream ram-air wing geometry');
  } finally {
    avatar.dispose();
  }
});

test('protocol.js PARACHUTE_BITS encodes cleanly without colliding with swim, pondIce, skate, or snowRig', () => {
  assert.equal(POSE_BYTES, 9);
  assert.equal(PARACHUTE_BITS, SWIM_BIT | ICE_BIT);
  assert.equal(PARACHUTE_BITS & BIKE_BIT, 0);
  assert.equal(PARACHUTE_BITS & SEATED_BIT, 0);

  for (let i = 0; i < SKIN_IDS.length; i++) {
    const flags = (i << 1) | PARACHUTE_BITS | REACTION_HI_BIT;
    assert.equal(validAppearance(flags), true, `validAppearance accepts skin ${SKIN_IDS[i]} with PARACHUTE_BITS`);
    const snow = (flags & SNOW_BITS) === SNOW_BITS;
    const skate = !snow && (flags & SKATE_BITS) === SKATE_BITS;
    const parachuting = !snow && !(flags & BIKE_BIT) && (flags & PARACHUTE_BITS) === PARACHUTE_BITS;
    const swim = !snow && !parachuting && Boolean(flags & SWIM_BIT);
    const pondIce = !snow && !parachuting && Boolean(flags & ICE_BIT) && !skate;
    assert.equal(snow, false);
    assert.equal(skate, false);
    assert.equal(parachuting, true);
    assert.equal(swim, false);
    assert.equal(pondIce, false);
  }
  assert.notEqual(PARACHUTE_BITS, SNOW_BOARD_BITS);
});

test('server/terrain.js isValidPose accepts full Du Bois 26F parachute glide cone and rejects fly hacks', () => {
  const db = OVERLOOKS['du-bois-overlook'];
  const startY = terrainHeight(db.x, db.z) + db.heightAboveTerrain;
  const glide = new ParachuteGlide();
  glide.start(db.arrivalX, startY, db.arrivalZ, 2.24, {
    cx: db.x,
    cz: db.z,
    minRadius: db.radius + 8.0,
  });

  // Simulate full Du Bois 26F -> Campus Pond -> Southwest/Haigis trajectory and verify every step.
  let steps = 0;
  for (let i = 0; i < 1200; i++) {
    const step = glide.step(0.05, { forward: 0, side: 0 }, (x, _y, z) => terrainHeight(x, z));
    steps++;
    assert.equal(
      isValidPose(step.x, step.y, step.z),
      true,
      `parachute step ${i} at (${step.x.toFixed(1)}, ${step.y.toFixed(1)}, ${step.z.toFixed(1)}) should pass anti-fly check`,
    );
    if (step.landedJustNow) break;
  }
  assert.ok(steps > 100);

  // Reject flying far above the Du Bois glide cone ceiling or outside 560 m radius.
  const pondGround = terrainHeight(0, -45);
  assert.equal(isValidPose(0, pondGround + 95, -45), false, 'fly hack above Du Bois glide cone ceiling is rejected');
  const orchardGround = terrainHeight(554, -246);
  assert.equal(isValidPose(554, orchardGround + 60, -246), false, 'fly hack outside 560 m Du Bois cone is rejected');
});
