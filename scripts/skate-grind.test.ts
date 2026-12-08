import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Matrix4, PerspectiveCamera } from 'three';
import { createSoundscape } from '../src/audio';
import { createController } from '../src/player/controller';
import { LandmarkPhysics } from '../src/player/landmark-physics';
import {
  MIN_GRIND_SPEED,
  findChainedRail,
  findGrindSnap,
  stepGrind,
} from '../src/player/skate-grind';
import type { BuildingFootprint, HeightmapMetadata, RoadsPathsData, ZonesData } from '../src/world/geodata';
import { LandmarkKit, type RailSegment } from '../src/world/landmarks/kit';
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

test('findGrindSnap, stepGrind, and findChainedRail lock velocity, boost downhill, and chain curves', () => {
  const rails: RailSegment[] = [
    { a: [0, 1.5, 0], b: [0, 0.5, -10], kind: 'rail', label: 'Downhill Rail' },
    { a: [0, 0.5, -10], b: [3, 0.5, -14], kind: 'rail', label: 'Next Curve' },
  ];

  // Outside horizontal tolerance -> no snap.
  assert.equal(findGrindSnap({ x: 1.1, y: 1.0, z: -5 }, { x: 0, z: -3 }, 0, rails), undefined);
  // Outside vertical tolerance -> no snap.
  assert.equal(findGrindSnap({ x: 0.2, y: 2.0, z: -5 }, { x: 0, z: -3 }, 0, rails), undefined);

  // Within tolerance: snaps, enforces MIN_GRIND_SPEED, picks grind trick.
  const grind = findGrindSnap({ x: 0.3, y: 1.1, z: -4 }, { x: 0, z: -2 }, 0, rails);
  assert.ok(grind);
  assert.equal(grind.speed, MIN_GRIND_SPEED);
  assert.equal(grind.trick, '50-50 GRIND!');

  // Downhill step boosts speed.
  const startSpeed = grind.speed;
  const res = stepGrind(grind, 0.4);
  assert.ok(grind.speed > startSpeed, 'downhill grind accelerates');
  assert.ok(res.y < 1.5 && res.y > 0.5);

  // Diagonal approach triggers BOARDSLIDE!
  const slide = findGrindSnap({ x: 0.2, y: 1.0, z: -5 }, { x: 6, z: -1 }, 0, rails);
  assert.equal(slide?.trick, 'BOARDSLIDE!');

  // Chaining onto contiguous segment works seamlessly.
  const chained = findChainedRail(grind, rails);
  assert.ok(chained);
  assert.equal(chained.rail.label, 'Next Curve');
});

test('kit.rail transforms local rail coordinates cleanly into world space', () => {
  const kit = new LandmarkKit();
  kit.at(10, 2, -5, Math.PI / 2, () => {
    kit.rail([0, 0.5, 0], [4, 0.5, 0], 'ledge', 'Test Ledge');
  });
  assert.equal(kit.rails.length, 1);
  const r = kit.rails[0]!;
  assert.ok(Math.abs(r.a[0] - 10) < 1e-6 && Math.abs(r.a[1] - 2.5) < 1e-6 && Math.abs(r.a[2] + 5) < 1e-6);
  assert.ok(Math.abs(r.b[0] - 10) < 1e-6 && Math.abs(r.b[1] - 2.5) < 1e-6 && Math.abs(r.b[2] + 9) < 1e-6);
});

test('controller auto-grinds registered rails/wallrides, emits sparks, pops off cleanly, and rolls stairs smoothly', async (t) => {
  const physics = new LandmarkPhysics(zones);
  const originX = 12.0;
  const originZ = -62.0;
  const base = ground(originX, originZ);
  const kit = new LandmarkKit();
  const STONE = { surface: 'granite', color: 0xd8d2c6 } as const;

  // Build an entry ramp + elevated plaza deck descending a 5-step stair + flat ledge + wallride flank.
  kit.poly([[-6, -0.05, -8.8], [-6, 1.0, -6.0], [6, 1.0, -6.0], [6, -0.05, -8.8]], STONE, [0, 1, 0]);
  kit.box([-6, -1.5, -6], [6, 1.0, 2], STONE);
  for (let s = 0; s < 5; s++) {
    kit.box([-4, -1.5, 2 + s * 0.45], [4, 1.0 - (s + 1) * 0.2, 2.45 + s * 0.45], STONE);
  }
  kit.rail([-8, 0.48, -10], [8, 0.48, -10], 'ledge', 'Plaza Ledge');
  kit.rail([-8, 0.85, -16], [8, 0.85, -16], 'wallride', 'Plaza Wall');

  const { surfaces, decals } = kit.geometries();
  physics.addLandmark('synthetic-skate-spot', new Matrix4().makeTranslation(originX, base, originZ), surfaces, decals);
  for (const r of kit.rails) {
    physics.addRail({
      a: [originX + r.a[0], base + r.a[1], originZ + r.a[2]],
      b: [originX + r.b[0], base + r.b[1], originZ + r.b[2]],
      kind: r.kind,
      ...(r.label ? { label: r.label } : {}),
    });
  }
  surfaces?.dispose();
  decals?.dispose();

  const keyboard = new EventTarget();
  Object.defineProperty(globalThis, 'window', { value: keyboard, configurable: true });
  Object.defineProperty(globalThis, 'HTMLInputElement', { value: class {}, configurable: true });
  Object.defineProperty(globalThis, 'HTMLButtonElement', { value: class {}, configurable: true });
  t.after(() => {
    for (const k of ['window', 'HTMLInputElement', 'HTMLButtonElement']) {
      Reflect.deleteProperty(globalThis, k);
    }
  });

  const data = {
    buildings,
    zones,
    roadsPaths,
    campus: { metadata: meta },
  } as unknown as TerrainData;
  const audio = createSoundscape();
  const camera = new PerspectiveCamera(58, 1, 0.5, 1000);
  const player = createController(new EventTarget() as HTMLCanvasElement, camera, data, ground, audio, () => false, physics);
  const key = (type: string, code: string) =>
    keyboard.dispatchEvent(Object.assign(new Event(type), { code }));

  try {
    // 1. Mount Skateboard and ollie into the registered Plaza Ledge rail.
    key('keydown', 'KeyK');
    key('keydown', 'KeyB');
    assert.equal(player.state.mode, 'skate');

    player.teleport(originX - 6, originZ - 10.1, Math.PI / 2);
    player.mountSkateboard();
    key('keydown', 'KeyW');
    for (let i = 0; i < 40; i++) player.update(1 / 60);
    key('keydown', 'Space');
    key('keyup', 'Space');
    for (let i = 0; i < 35; i++) {
      player.update(1 / 60);
      if (player.grinding) break;
    }
    key('keyup', 'KeyW');

    assert.equal(player.grinding, true, 'skater magnet-snaps into grind on nearby ledge rail');
    player.update(1 / 60);
    assert.ok(player.trailMesh.count > 0, 'grinding emits sparks');
    assert.ok(player.lastTrickCallout?.text.includes('GRIND') || player.lastTrickCallout?.text.includes('BOARDSLIDE'));

    // Space pops cleanly off the rail with 0.25s re-snap cooldown.
    key('keydown', 'Space');
    key('keyup', 'Space');
    assert.equal(player.grinding, false);
    for (let i = 0; i < 5; i++) {
      player.update(1 / 60);
      assert.equal(player.grinding, false, '0.25s cooldown prevents immediate re-snap');
    }

    // 2. Wallride triggers WALLRIDE! and Space pops off with WALLIE!.
    player.teleport(originX - 6, originZ - 16.1, Math.PI / 2);
    player.mountSkateboard();
    key('keydown', 'KeyW');
    for (let i = 0; i < 55; i++) player.update(1 / 60);
    key('keydown', 'Space');
    key('keyup', 'Space');
    let wallrode = false;
    for (let i = 0; i < 45; i++) {
      player.update(1 / 60);
      if (player.grinding && player.lastTrickCallout?.text === 'WALLRIDE!') {
        wallrode = true;
        break;
      }
    }
    key('keyup', 'KeyW');
    assert.ok(wallrode, 'ollieing beside a wallride segment triggers WALLRIDE!');
    key('keydown', 'Space');
    key('keyup', 'Space');
    assert.equal(player.lastTrickCallout?.text, 'WALLIE!');

    // 3. Climb the entry ramp onto the deck, then bomb fast south down the 5-step stairs smoothly without snagging.
    player.teleport(originX, originZ - 9.5, Math.PI);
    key('keydown', 'ShiftLeft');
    key('keydown', 'KeyW');
    for (let i = 0; i < 95; i++) player.update(1 / 60);
    key('keyup', 'KeyW');
    key('keyup', 'ShiftLeft');
    assert.ok(player.pos.y > base + 0.85, `climbed up ramp onto plaza deck (yRel=${(player.pos.y - base).toFixed(2)})`);

    player.mountSkateboard();
    key('keydown', 'ShiftLeft');
    key('keydown', 'KeyW');
    let smoothAirOnStairs = false;
    for (let i = 0; i < 150; i++) {
      const prevY = player.pos.y;
      player.update(1 / 60);
      const drop = prevY - player.pos.y;
      assert.ok(drop < 0.14, `stair descent should stay smooth per frame, dropped ${drop.toFixed(3)}m`);
      if (player.state.velocity.y < -0.2) smoothAirOnStairs = true;
    }
    key('keyup', 'KeyW');
    key('keyup', 'ShiftLeft');
    assert.ok(smoothAirOnStairs, 'fast stair roll engages smooth downward arc');
  } finally {
    player.dispose();
    audio.dispose();
  }
});
