import { createBasketball } from '../src/player/basketball';
import { BASKETBALL_RACK, COURT_HOOPS, COURT_ID } from '../src/world/landmarks/basketball-layout';
import { toWorld } from '../src/world/landmarks';
import { SKIN_IDS, skinIndex, validAppearance } from '../src/presence/protocol.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { InstancedMesh, PerspectiveCamera } from 'three';
import { createSoundscape } from '../src/audio';
import { createController } from '../src/player/controller';
import { createSportsInteractions } from '../src/player/sports';
import type { BuildingFootprint, HeightmapMetadata, RoadsPathsData, ZonesData } from '../src/world/geodata';
import type { TerrainData } from '../src/world/load-terrain';
import { createTerrainSampler } from '../src/world/terrain-sampler';

function asset<T>(name: string): T {
  return JSON.parse(readFileSync(new URL('../public/world/' + name + '.json', import.meta.url), 'utf8'));
}

const buildings = asset<BuildingFootprint[]>('buildings');
const zones = asset<ZonesData>('zones');
const roadsPaths = asset<RoadsPathsData>('roads-paths');
const meta = asset<HeightmapMetadata>('heightmap');
const bin = readFileSync(new URL('../public/world/heightmap.bin', import.meta.url));
const samples = Float32Array.from({ length: bin.length / 4 }, (_, i) => bin.readFloatLE(i * 4));
const sampler = createTerrainSampler(samples, meta, roadsPaths.pond);
const ground = sampler.getTerrainHeight;

function makeSetup(t: test.TestContext, surface = ground) {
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
    buildings,
    zones,
    roadsPaths,
    campus: { metadata: meta, samples },
  } as unknown as TerrainData;
  const audio = createSoundscape();
  const camera = new PerspectiveCamera(58, 1, 0.5, 1000);
  const canvas = new EventTarget() as HTMLCanvasElement;
  const player = createController(canvas, camera, data, surface, audio);
  const mcguirk = zones.landmarks.find(l => l.id === 'mcguirk-stadium');
  const court = zones.landmarks.find(l => l.id === COURT_ID);
  const sports = createSportsInteractions(player, canvas, surface, audio, () => false, mcguirk, undefined, undefined, undefined, court);
  return {
    player,
    sports,
    keyboard,
    cleanup() {
      sports.dispose();
      player.dispose();
      audio.dispose();
    },
  };
}

test('McGuirk football carts allow picking up, charging, throwing, catching, spiking, and celebrating', (t) => {
  const { player, sports, keyboard, cleanup } = makeSetup(t);
  try {
  const carts = sports.carts();
  assert.equal(carts.length, 2, 'two ball carts sit on McGuirk sidelines');

  // Stand beside first ball cart on McGuirk Field and grab a football via prompt.
  const cart = carts[0]!;
  player.teleport(cart.x, cart.z, 0);
  player.update(1 / 60);
  sports.update(1 / 60);
  assert.equal(player.state.onFootballField, true);
  assert.equal(player.state.character, 'football');

  const spheresBefore = (player.model.children[0] as InstancedMesh).count;
  const grabPrompt = sports.getPrompt(false);
  assert.equal(grabPrompt?.action, '[E] Grab Football');
  grabPrompt!.trigger();
  sports.update(1 / 60);
  player.update(1 / 60);
  assert.equal(player.state.hasFootball, true);
  assert.ok((player.model.children[0] as InstancedMesh).count > spheresBefore, 'football renders in player hand');

  // Hold [F] to charge throw, then release to launch a spiral pass.
  keyboard.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyF' }));
  for (let i = 0; i < 15; i++) {
    sports.update(1 / 60);
    player.update(1 / 60);
  }
  assert.equal(sports.charging, 'football');
  assert.ok(sports.chargeAmount > 0.2);
  keyboard.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyF' }));
  sports.update(1 / 60);
  player.update(1 / 60);

  assert.equal(player.state.hasFootball, false);
  const flying = sports.activeBalls();
  assert.equal(flying.length, 1);
  assert.ok(flying[0]!.vy > 5);

  // Advance until the pass descends, teleport near it to catch via [E], spike, and celebrate.
  let caught = false;
  for (let frame = 0; frame < 180; frame++) {
    sports.update(1 / 60);
    player.update(1 / 60);
    const ball = sports.activeBalls()[0];
    if (!ball) break;
    if (frame > 20 && ball.vy < 2.0 && !ball.resting) {
      player.teleport(ball.x, ball.z, 0);
      const catchPrompt = sports.getPrompt(false);
      if (catchPrompt?.action === '[E] Catch Football') {
        catchPrompt.trigger();
        caught = true;
        break;
      }
    }
  }
  assert.ok(caught, 'player catches descending football with [E]');

  // Advance through spike wind-up, ground slam, and celebration burst.
  for (let i = 0; i < 45; i++) {
    sports.update(1 / 60);
    player.update(1 / 60);
  }
  assert.equal(sports.celebration, 'TOUCHDOWN SPIKE!');
  assert.ok(player.trailMesh.count >= 25, 'spike triggers celebratory burst');
  } finally {
    cleanup();
  }
});

test('Cale Makar gets 1.5x speed on pond, shows 2 hockey goals, and scores with celebration', (t) => {
  const { player, sports, keyboard, cleanup } = makeSetup(t);
  try {
  const goals = sports.goals();
  assert.equal(goals.length, 2, 'two hockey goals are positioned on opposite sides of Campus Pond');

  // Measure normal land walk distance vs Makar 1.5x pond skating distance.
  player.setCharacter('makar');
  player.teleport(0, 10, Math.PI);
  for (let i = 0; i < 15; i++) player.update(1 / 60);
  const landStart = player.pos.z;
  keyboard.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyW' }));
  for (let i = 0; i < 60; i++) player.update(1 / 60);
  keyboard.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyW' }));
  const landDist = player.pos.z - landStart;

  // Step onto Campus Pond aimed east (+X, heading Math.PI / 2) toward the east goal (36, -115).
  const eastGoal = goals.find(g => g.x > 0)!;
  player.teleport(14, -115, Math.PI / 2);
  sports.update(1 / 60);
  player.update(1 / 60);
  assert.equal(player.state.onPondIce, true);
  assert.ok(player.state.stadiumPulse > 0, 'pond hockey activates momentum pulse');

  const pondStart = player.pos.x;
  keyboard.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyW' }));
  for (let i = 0; i < 60; i++) {
    sports.update(1 / 60);
    player.update(1 / 60);
  }
  keyboard.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyW' }));
  const pondDist = player.pos.x - pondStart;
  assert.ok(pondDist > landDist * 1.4, `expected ~1.5x pond skate speed: pond=${pondDist.toFixed(2)} vs land=${landDist.toFixed(2)}`);

  // Hockey goals mesh is visible when Makar is on the pond.
  const goalMesh = sports.group.children.find(c => c instanceof InstancedMesh && c.count === 2)!;
  assert.equal(goalMesh.visible, true);

  // Aim directly at eastGoal from 12m out, charge [F], and release slapshot into the net.
  player.teleport(eastGoal.x - 12, eastGoal.z, Math.PI / 2);
  sports.update(1 / 60);
  player.update(1 / 60);
  keyboard.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyF' }));
  for (let i = 0; i < 30; i++) {
    sports.update(1 / 60);
    player.update(1 / 60);
  }
  assert.equal(sports.charging, 'hockey');
  keyboard.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyF' }));
  sports.update(1 / 60);

  let scored = false;
  for (let i = 0; i < 60; i++) {
    sports.update(1 / 60);
    player.update(1 / 60);
    if (sports.activePucks().some(p => p.scored)) {
      scored = true;
      break;
    }
  }
  assert.ok(scored, 'well-aimed puck enters the hockey goal');
  assert.equal(sports.celebration, 'GOAL! CALE MAKAR #16');
  assert.ok(player.trailMesh.count >= 25, 'goal triggers celebratory burst');
  } finally {
    cleanup();
  }
});


test('Southwest basketball transforms, charges through sports input, and scores on each hoop', t => {
  const { player, sports, keyboard, cleanup } = makeSetup(t);
  const court = zones.landmarks.find(l => l.id === COURT_ID)!;
  player.setCharacter('cady');
  const [rx, rz] = toWorld(court, [...BASKETBALL_RACK]);
  const key = (type: 'keydown' | 'keyup', code: string) =>
    keyboard.dispatchEvent(Object.assign(new Event(type), { code }));
  const networkSkin = SKIN_IDS.indexOf('basketball');
  assert.ok(validAppearance(networkSkin << 1));
  assert.equal(SKIN_IDS[skinIndex(networkSkin << 1)], 'basketball');

  for (const [i, hoop] of COURT_HOOPS.entries()) {
    player.teleport(rx, rz, 0);
    assert.equal(player.state.character, 'basketball');
    assert.equal(sports.getPrompt(false)?.action, '[E] Grab Basketball');
    sports.getPrompt(false)!.trigger();
    assert.equal(sports.touchAction(), 'SHOOT');
    const distance = i % 2 ? 8 : 5;
    const [x, z] = toWorld(court, [0, hoop.rimZ - hoop.direction * distance]);
    const [hx, hz] = toWorld(court, [0, hoop.rimZ]);
    player.teleport(x, z, Math.atan2(hx - x, z - hz) + 0.06);
    key('keydown', 'KeyF');
    assert.equal(sports.charging, 'basketball');
    assert.equal(sports.chargeAmount, 0);
    const hold = ((distance - 0.35 - 2.8) / 18) * 0.85;
    sports.update(hold);
    key('keyup', 'KeyF');
    assert.equal(player.state.hasBasketball, false);
    for (let frame = 0; frame < 120; frame++) sports.update(1 / 60);
    assert.equal(sports.celebration, distance > 6.75 ? '+3' : '+2');
  }

  player.teleport(rx, rz, 0);
  sports.getPrompt(true)!.trigger();
  sports.startCharge();
  const [outsideX, outsideZ] = toWorld(court, [0, 34]);
  player.teleport(outsideX, outsideZ, 0);
  sports.update(1 / 60);
  assert.equal(sports.charging, undefined);
  assert.equal(player.state.hasBasketball, false);
  assert.equal(player.state.character, 'cady');
  cleanup();
});

test('basketballs rebound from the backboard and asphalt without scoring a miss', () => {
  const court = zones.landmarks.find(l => l.id === COURT_ID)!;
  let scores = 0;
  const basketball = createBasketball(court, () => 0, () => scores++);
  try {
    const hoop = COURT_HOOPS[1]!;
    const [x, z] = toWorld(court, [0, hoop.rimZ + 6]);
    const [hx, hz] = toWorld(court, [0, hoop.rimZ]);
    basketball.shoot(x, 0.08, z, Math.atan2(hx - x, z - hz), (6 - 0.35 - 2.8) / 18);
    let rebounded = false, bounced = false;
    for (let i = 0; i < 240; i++) {
      basketball.update(1 / 120, x, z, false);
      const shot = basketball.activeShots()[0];
      if (!shot) break;
      rebounded ||= shot.vz > 0;
      bounced ||= rebounded && shot.y < 0.4 && shot.vy > 0;
    }
    assert.ok(rebounded && bounced);
    assert.equal(scores, 0);
  } finally {
    basketball.dispose();
  }
});

test('basketball court walking speed is 1.5× normal on level ground', t => {
  const { player, keyboard, cleanup } = makeSetup(t, () => 0);
  const court = zones.landmarks.find(l => l.id === COURT_ID)!;
  function pace(localZ: number) {
    const [x, z] = toWorld(court, [0, localZ]);
    player.teleport(x, z, -court.rotY);
    keyboard.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyW' }));
    for (let i = 0; i < 60; i++) player.update(1 / 60);
    keyboard.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyW' }));
    return Math.hypot(player.state.velocity.x, player.state.velocity.z);
  }
  try {
    const walk = pace(40), courtWalk = pace(20);
    assert.ok(Math.abs(courtWalk / walk - 1.5) < 0.03);
  } finally {
    cleanup();
  }
});

test('McGuirk quarterback counts down, leads a moving receiver, and awards an end-zone catch', t => {
  const { player, sports, cleanup } = makeSetup(t);
  const anchor = zones.landmarks.find(l => l.id === 'mcguirk-stadium')!;
  const npc = sports.group.getObjectByName('McGuirk Quarterback #5')!;
  try {
    player.teleport(npc.position.x + 1, npc.position.z, 0);
    const prompt = sports.getPrompt(false);
    assert.equal(prompt?.action, '[E] Call for Pass');
    prompt!.trigger();
    assert.equal(sports.quarterbackCue, 5);
    const runSeconds = (seconds: number) => {
      for (let i = 0; i < seconds * 60; i++) sports.update(1 / 60);
    };
    for (const expected of [4, 3, 2, 1]) {
      runSeconds(1);
      assert.equal(sports.quarterbackCue, expected);
      assert.equal(sports.activeBalls().length, 0);
    }

    const [releaseX, releaseZ] = toWorld(anchor, [0, 30]);
    player.teleport(releaseX, releaseZ, 0);
    player.state.velocity.z = 9;
    runSeconds(1);
    assert.equal(sports.quarterbackCue, 'air');
    assert.equal(sports.activeBalls().length, 1);

    // Turn toward the corner after the throw. The pass still arrives at catch height.
    const [endX, endZ] = toWorld(anchor, [10, 50]);
    for (let frame = 1; frame <= 260 && sports.touchAction() !== 'CATCH'; frame++) {
      const progress = Math.min(1, frame / 138);
      player.teleport(releaseX + (endX - releaseX) * progress, releaseZ + (endZ - releaseZ) * progress, 0);
      sports.update(1 / 60);
    }
    assert.equal(sports.touchAction(), 'CATCH');
    assert.equal(sports.getPrompt(false)?.accent, 'catch');
    assert.ok(sports.catchNearby());
    assert.equal(player.state.hasFootball, true);
    assert.equal(sports.activeBalls().length, 0);
    assert.equal(sports.quarterbackCue, 'touchdown');

    player.teleport(npc.position.x + 1, npc.position.z, 0);
    sports.getPrompt(true)!.trigger();
    player.teleport(0, 0, 0);
    runSeconds(6);
    assert.equal(sports.activeBalls().length, 0);
    assert.equal(sports.quarterbackCue, undefined);
  } finally {
    cleanup();
  }
});
