import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { InstancedMesh, Matrix4, PerspectiveCamera, Scene, Vector3 } from 'three';
import { createSoundscape } from '../src/audio';
import { createController } from '../src/player/controller';
import { createAvatars } from '../src/presence/avatars';
import { BIKE_BIT, ICE_BIT, SEATED_BIT, SKIN_IDS, SWIM_BIT, validAppearance } from '../src/presence/protocol.js';
import type { BuildingFootprint, HeightmapMetadata, RoadsPathsData, ZonesData } from '../src/world/geodata';
import type { TerrainData } from '../src/world/load-terrain';
import { createPondWaterSampler, createTerrainSampler } from '../src/world/terrain-sampler';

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
const waterLevelAt = createPondWaterSampler(roadsPaths.pond, samples, meta);

function makePlayer(t: test.TestContext) {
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
  const player = createController(new EventTarget() as HTMLCanvasElement, camera, data, ground, audio);
  t.after(() => {
    player.dispose();
    audio.dispose();
  });
  return { player, keyboard };
}

function holdKey(keyboard: EventTarget, player: ReturnType<typeof createController>, code: string, frames: number) {
  keyboard.dispatchEvent(Object.assign(new Event('keydown'), { code }));
  for (let i = 0; i < frames; i++) player.update(1 / 60);
  keyboard.dispatchEvent(Object.assign(new Event('keyup'), { code }));
}

function lowestBoxY(model: PerspectiveCamera | { children: unknown[] }, waterY: number): number {
  const boxes = (model.children as InstancedMesh[])[3]!;
  const m = new Matrix4();
  const p = new Vector3();
  let minDist = Infinity;
  let closestY = Infinity;
  for (let i = 0; i < boxes.count; i++) {
    boxes.getMatrixAt(i, m);
    p.setFromMatrixPosition(m);
    const d = Math.hypot(p.x, p.z);
    if (p.z < -0.5 && d < 1.5 && p.y < closestY) {
      closestY = p.y;
      minDist = d;
    }
  }
  assert.ok(minDist < Infinity);
  return closestY + waterY;
}

test('players can walk into Campus Pond to swim and float at the surface without sinking deep', (t) => {
  const { player, keyboard } = makePlayer(t);
  const deepX = 15;
  const deepZ = -130;
  const waterY = waterLevelAt(deepX, deepZ)!;
  assert.ok(Number.isFinite(waterY) && waterY - ground(deepX, deepZ) > 2.5);

  // Walk from east bank into the pond until swimming triggers.
  player.teleport(42, -130, -Math.PI / 2); // heading -PI/2 moves toward -X (into pond)
  assert.equal(player.state.swimming, false);
  holdKey(keyboard, player, 'KeyW', 360);
  assert.equal(player.state.swimming, true);
  assert.ok(Math.abs(player.pos.y - (waterY - 0.90)) < 0.05, `expected float y=${(waterY - 0.90).toFixed(2)}, got ${player.pos.y.toFixed(2)}`);

  // Swimming into the 3 m deep center keeps the player floating at the surface.
  player.teleport(deepX, deepZ, 0);
  player.update(1 / 60);
  assert.equal(player.state.swimming, true);
  assert.ok(player.pos.y > ground(deepX, deepZ) + 1.5, 'player floats well above deep pond bed');
  assert.ok(Math.abs(player.pos.y - (waterY - 0.90)) < 0.02);

  // Treading water animates even when idle and emits water ripples.
  const phaseBefore = player.animationPhase;
  for (let i = 0; i < 30; i++) player.update(1 / 60);
  assert.ok(player.animationPhase > phaseBefore + 0.5, 'swimming phase advances while floating idle');
  assert.ok(player.trailMesh.count > 0, 'water ripples emit in pond');

  // Cannot mount a bike while swimming, and riding a bike into the pond auto-dismounts.
  keyboard.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyB' }));
  keyboard.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyB' }));
  assert.equal(player.state.mode, 'walk');

  player.teleport(44, -130, -Math.PI / 2);
  keyboard.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyB' }));
  keyboard.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyB' }));
  assert.equal(player.state.mode, 'bike');
  holdKey(keyboard, player, 'KeyW', 260);
  assert.equal(player.state.mode, 'walk', 'riding into pond auto-dismounts bike');
  assert.equal(player.state.swimming, true);

  // Swimming onto the Campus Pond island returns to dry land.
  player.teleport(18.4, 17.4, 0);
  player.update(1 / 60);
  assert.equal(player.state.swimming, false);
  assert.ok(Math.abs(player.pos.y - ground(18.4, 17.4)) < 0.02);
});

test('Cale Makar ice skates on the Campus Pond with stick on ice, hockey puck, and temporary ice effect', (t) => {
  const { player, keyboard } = makePlayer(t);
  const waterY = waterLevelAt(15, -130)!;

  // Measure Makar on dry land first for stick/puck comparison.
  player.setCharacter('makar');
  player.teleport(0, 10, 0);
  player.update(1 / 60);
  assert.equal(player.state.onPondIce, false);
  const landCylCount = (player.model.children[1] as InstancedMesh).count;
  const landIceMesh = player.model.getObjectByName('Makar pond ice effect')!;
  assert.equal(landIceMesh.visible, false);

  // Move Makar onto the Campus Pond: skates on top of water surface.
  player.teleport(15, -130, 0);
  player.update(1 / 60);
  assert.equal(player.state.onPondIce, true);
  assert.equal(player.state.swimming, false);
  assert.ok(Math.abs(player.pos.y - waterY) < 0.01, `Makar skates on water level ${waterY.toFixed(2)}, got ${player.pos.y.toFixed(2)}`);

  // Ice effect around Makar is active and hockey puck adds 1 cylinder instance.
  assert.equal(landIceMesh.visible, true);
  const pondCylCount = (player.model.children[1] as InstancedMesh).count;
  assert.equal(pondCylCount, landCylCount + 1, 'hockey puck renders on pond ice');

  // Stick blade drops down onto the ice surface (local y < 0.14).
  const bladeWorldY = lowestBoxY(player.model, waterY);
  assert.ok(bladeWorldY - waterY < 0.14 && bladeWorldY - waterY > -0.05, `expected stick blade on ice, got offset ${(bladeWorldY - waterY).toFixed(3)}`);

  // Skating on pond emits temporary ice wake trail.
  holdKey(keyboard, player, 'KeyW', 30);
  assert.ok(player.trailMesh.count > 0);

  // Switching away from Makar while on the pond drops into swimming and hides the ice effect.
  player.setCharacter('sam');
  for (let i = 0; i < 60; i++) player.update(1 / 60);
  assert.equal(player.state.onPondIce, false);
  assert.equal(player.state.swimming, true);
  assert.equal(landIceMesh.visible, false);
});

test('presence protocol and remote avatars sync swimming and Makar pond ice visibility for all players', () => {
  for (let i = 0; i < SKIN_IDS.length; i++) {
    const base = (i << 1) | BIKE_BIT | SEATED_BIT;
    assert.equal(validAppearance(base | SWIM_BIT), true);
    assert.equal(validAppearance(base | ICE_BIT), true);
    assert.equal(validAppearance(base | 128), true); // bit 7 = high reaction bit
  }

  const scene = new Scene();
  const avatars = createAvatars(scene);
  try {
    avatars.begin();
    avatars.add({
      x: 15, y: 25.16, z: -130, heading: 0, phase: 1.2,
      bike: false, character: 'makar', seated: false, swim: false, pondIce: true,
    }, 1, false, 0.8);
    avatars.add({
      x: 20, y: 24.26, z: -125, heading: 0.4, phase: 2.1,
      bike: false, character: 'sam', seated: false, swim: true, pondIce: false,
    }, 2, false, 0.7);
    avatars.end();

    const remoteMakar = scene.getObjectByName('Remote player 1')!;
    const remoteSam = scene.getObjectByName('Remote player 2')!;
    assert.ok(remoteMakar, 'remote Makar uses detailed rig even in low-detail mode when on pond ice');
    assert.ok(remoteSam, 'remote swimmer uses detailed rig even in low-detail mode when swimming');
    assert.equal(remoteMakar.getObjectByName('Makar pond ice effect')!.visible, true);
    assert.equal(remoteSam.getObjectByName('Makar pond ice effect')!.visible, false);
  } finally {
    avatars.dispose();
  }
});

test('winter freezes Campus Pond for every character with glide, while Makar retains speed and wake', t => {
  const { player, keyboard } = makePlayer(t);
  const x = 15, z = -130;
  const surface = waterLevelAt(x, z)!;
  player.teleport(x, z, 0);
  assert.equal(player.state.swimming, true);
  player.setWinterSnow(true);
  player.update(0);
  assert.equal(player.state.swimming, false);
  assert.equal(player.state.onPondIce, true);
  assert.equal(player.pos.y, surface);

  for (const character of ['sam', 'minuteman', 'cady', 'makar'] as const) {
    player.setCharacter(character);
    player.teleport(x, z, 0);
    assert.equal(player.state.onPondIce, true, character);
    assert.equal(player.pos.y, surface);
  }
  const speed = () => Math.hypot(player.state.velocity.x, player.state.velocity.z);
  holdKey(keyboard, player, 'KeyW', 120);
  const makarSpeed = speed();
  assert.ok(player.trailMesh.count > 0);
  player.setCharacter('sam');
  player.teleport(x, z, 0);
  holdKey(keyboard, player, 'KeyW', 120);
  const walkSpeed = speed();
  assert.ok(Math.abs(makarSpeed / walkSpeed - 1.5) < 0.04);
  const stoppedAt = player.pos.z;
  for (let i = 0; i < 30; i++) player.update(1 / 60);
  assert.ok(stoppedAt - player.pos.z > 1, 'momentum carries ordinary characters after releasing movement');
  assert.equal(player.model.getObjectByName('Makar pond ice effect')?.visible, false);
  player.setWinterSnow(false);
  player.update(0);
  assert.equal(player.state.onPondIce, false);
  assert.equal(player.state.swimming, true);
});
