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

function makeSetup(t: test.TestContext) {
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
  const player = createController(canvas, camera, data, ground, audio);
  const mcguirk = zones.landmarks.find(l => l.id === 'mcguirk-stadium');
  const sports = createSportsInteractions(player, canvas, ground, audio, () => false, mcguirk);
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
