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
import { buildLandmark, createSite, LANDMARK_MODULES, toWorld } from '../src/world/landmarks';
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

test('Sam Statue and Du Bois register live rails/ledges and controller auto-grinds and pops off cleanly', async (t) => {
  const physics = new LandmarkPhysics(zones);
  for (const id of ['sam-minuteman-statue', 'du-bois'] as const) {
    const anchor = zones.landmarks.find(a => a.id === id)!;
    const mod = await LANDMARK_MODULES[id]!();
    const kit = buildLandmark(mod.default, createSite(zones, anchor, ground));
    const { surfaces, decals } = kit.geometries();
    const matrix = new Matrix4().makeRotationY(anchor.rotY).setPosition(anchor.x, ground(anchor.x, anchor.z), anchor.z);
    physics.addSolidPolygons(anchor, kit.solids);
    physics.addLandmark(anchor.id, matrix, surfaces, decals);
    for (const r of kit.rails) {
      const [ax, az] = toWorld(anchor, [r.a[0], r.a[2]]);
      const [bx, bz] = toWorld(anchor, [r.b[0], r.b[2]]);
      const base = ground(anchor.x, anchor.z);
      physics.addRail({ a: [ax, base + r.a[1], az], b: [bx, base + r.b[1], bz], kind: r.kind, ...(r.label ? { label: r.label } : {}) });
    }
    surfaces?.dispose();
    decals?.dispose();
  }

  const samRails = physics.rails.filter(r => r.label === 'Sam Statue Rail');
  const samLedges = physics.rails.filter(r => r.label === 'Sam Statue Ledge');
  const duboisBenches = physics.rails.filter(r => r.label === 'Du Bois Bench');
  assert.equal(samRails.length, 2, 'Sam Statue registers both east handrails');
  assert.equal(samLedges.length, 8, 'Sam Statue registers curved fieldstone wall rim');
  assert.equal(duboisBenches.length, 8, 'Du Bois registers 8 plaza bench ledges');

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
    campus: { metadata: meta },
  } as unknown as TerrainData;
  const audio = createSoundscape();
  const camera = new PerspectiveCamera(58, 1, 0.5, 1000);
  const player = createController(new EventTarget() as HTMLCanvasElement, camera, data, ground, audio, () => false, physics);
  const key = (type: string, code: string) =>
    keyboard.dispatchEvent(Object.assign(new Event(type), { code }));

  try {
    // Switch to Skateboard and approach a Du Bois bench ledge.
    key('keydown', 'KeyK');
    key('keydown', 'KeyB');
    assert.equal(player.state.mode, 'skate');

    const bench = duboisBenches[0]!;
    const mx = (bench.a[0] + bench.b[0]) / 2;
    const mz = (bench.a[2] + bench.b[2]) / 2;
    const heading = Math.atan2(bench.b[0] - bench.a[0], -(bench.b[2] - bench.a[2]));
    player.teleport(bench.a[0] - Math.sin(heading) * 3.8, bench.a[2] + Math.cos(heading) * 3.8, heading);
    if (player.state.ridePreference !== 'skate') key('keydown', 'KeyK');
    key('keydown', 'KeyB');
    key('keydown', 'KeyW');
    for (let i = 0; i < 80; i++) player.update(1 / 60);
    // Ollie onto the bench ledge.
    key('keydown', 'Space');
    key('keyup', 'Space');
    let snapped = false;
    for (let i = 0; i < 45; i++) {
      player.update(1 / 60);
      if (player.grinding) {
        snapped = true;
        break;
      }
    }
    assert.ok(snapped, `expected skater to auto-magnet onto Du Bois bench near (${mx.toFixed(1)}, ${mz.toFixed(1)})`);
    for (let i = 0; i < 5; i++) player.update(1 / 60);
    assert.equal(player.grinding, true, 'skater stays locked in grind along the bench');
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

    // Climb onto Sam Statue plaza from the east, then roll fast down the 5-step stairs.
    const sam = zones.landmarks.find(a => a.id === 'sam-minuteman-statue')!;
    const [sOutX, sOutZ] = toWorld(sam, [9.0, 0]);
    const [sTopX, sTopZ] = toWorld(sam, [3.2, 0]);
    player.teleport(sOutX, sOutZ, Math.atan2(sTopX - sOutX, sOutZ - sTopZ));
    key('keydown', 'KeyW');
    for (let i = 0; i < 160; i++) player.update(1 / 60);
    key('keyup', 'KeyW');
    assert.ok(player.pos.y > ground(player.pos.x, player.pos.z) + 0.5, 'reached Sam Statue bluestone plaza');

    // Turn east toward the stairs while on the plaza, mount Skateboard, and bomb down smoothly.
    key('keydown', 'KeyS');
    for (let i = 0; i < 20; i++) player.update(1 / 60);
    key('keyup', 'KeyS');
    key('keydown', 'KeyB');
    key('keydown', 'KeyW');
    let smoothAirOnStairs = false;
    for (let i = 0; i < 120; i++) {
      const prevY = player.pos.y;
      player.update(1 / 60);
      const drop = prevY - player.pos.y;
      assert.ok(drop < 0.12, `stair descent should stay smooth per frame, dropped ${drop.toFixed(3)}m`);
      if (player.state.velocity.y < -0.2) smoothAirOnStairs = true;
    }
    assert.ok(smoothAirOnStairs, 'fast stair roll engages smooth downward arc');
  } finally {
    player.dispose();
    audio.dispose();
  }
});

test('Release 1 spots and Northeast DIY Skate Club register live rails, coping, hubbas, ledges, and wallrides', async (t) => {
  const physics = new LandmarkPhysics(zones);
  const bySpot = new Map<string, number>();
  for (const id of ['fine-arts-center', 'berkshire-dining', 'lederle', 'northeast-diy'] as const) {
    const anchor = zones.landmarks.find(a => a.id === id);
    assert.ok(anchor, `${id} anchor exists in zones.json`);
    const mod = await LANDMARK_MODULES[id]!();
    const kit = buildLandmark(mod.default, createSite(zones, anchor, ground));
    const { surfaces, decals } = kit.geometries();
    const matrix = new Matrix4().makeRotationY(anchor.rotY).setPosition(anchor.x, ground(anchor.x, anchor.z), anchor.z);
    physics.addSolidPolygons(anchor, kit.solids);
    physics.addLandmark(anchor.id, matrix, surfaces, decals);
    const base = ground(anchor.x, anchor.z);
    for (const r of kit.rails) {
      const [ax, az] = toWorld(anchor, [r.a[0], r.a[2]]);
      const [bx, bz] = toWorld(anchor, [r.b[0], r.b[2]]);
      physics.addRail({ a: [ax, base + r.a[1], az], b: [bx, base + r.b[1], bz], kind: r.kind, ...(r.label ? { label: r.label } : {}) });
      bySpot.set(r.label ?? r.kind, (bySpot.get(r.label ?? r.kind) ?? 0) + 1);
    }
    surfaces?.dispose();
    decals?.dispose();
  }

  for (const expected of [
    'Bromery 10-Stair',
    'Bromery 6-Stair',
    'Bromery Ledge',
    'The Pants',
    'Southwest Hubba',
    'Southwest Hubba Rail',
    'Southwest Flatbar',
    'Lederle Ledge',
    'Lederle Rail',
    'Lederle Bank',
    'DIY Mini-Ramp',
    'DIY Quarter Bank',
    'DIY Funbox',
    'DIY Flatbar',
    'DIY Slappy Curb',
  ]) {
    assert.ok((bySpot.get(expected) ?? 0) >= 1, `missing registered spot: ${expected}`);
  }

  // Test interactive wallride on "The Pants" and coping grind + curved halfpipe pumping at Northeast DIY.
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
  const key = (type: string, code: string) => keyboard.dispatchEvent(Object.assign(new Event(type), { code }));

  try {
    // 1. Mount skateboard via rack-equivalent mountSkateboard() and verify mode switches to skate.
    player.mountSkateboard();
    assert.equal(player.state.mode, 'skate');
    assert.equal(player.state.ridePreference, 'skate');

    // 2. Wallride "The Pants" at Bromery South Plaza.
    const fac = zones.landmarks.find(a => a.id === 'fine-arts-center')!;
    const [pStartX, pStartZ] = toWorld(fac, [-12.5, 40.7]);
    const [pEndX, pEndZ] = toWorld(fac, [-1.5, 40.7]);
    player.teleport(pStartX, pStartZ, Math.atan2(pEndX - pStartX, -(pEndZ - pStartZ)));
    player.mountSkateboard();
    key('keydown', 'KeyW');
    for (let i = 0; i < 85; i++) player.update(1 / 60);
    key('keydown', 'Space');
    key('keyup', 'Space');
    let wallrode = false;
    for (let i = 0; i < 65; i++) {
      player.update(1 / 60);
      if (player.grinding && player.lastTrickCallout?.text === 'WALLRIDE!') {
        wallrode = true;
        break;
      }
    }
    key('keyup', 'KeyW');
    assert.ok(wallrode, 'ollieing beside The Pants triggers tilted WALLRIDE!');

    // Pop off The Pants wallride for a clean WALLIE!
    key('keydown', 'Space');
    key('keyup', 'Space');
    const wallieText = player.lastTrickCallout?.text;
    assert.equal(wallieText, 'WALLIE!');

    // 3. Roll smoothly across Northeast DIY halfpipe flat bottom up north transition toward coping!
    const diy = zones.landmarks.find(a => a.id === 'northeast-diy')!;
    const [hpStartX, hpStartZ] = toWorld(diy, [-5.8, 0.2]);
    const [hpLipX, hpLipZ] = toWorld(diy, [-5.8, -8.8]);
    player.teleport(hpStartX, hpStartZ, Math.atan2(hpLipX - hpStartX, -(hpLipZ - hpStartZ)));
    player.mountSkateboard();
    key('keydown', 'ShiftLeft');
    key('keydown', 'KeyW');
    let hitHalfpipeAirOrCoping = false;
    let peakY = player.pos.y;
    for (let i = 0; i < 160; i++) {
      player.update(1 / 60);
      peakY = Math.max(peakY, player.pos.y);
      if (player.grinding && player.lastTrickCallout?.text.includes('COPING')) hitHalfpipeAirOrCoping = true;
      if (player.lastTrickCallout?.text === 'LIP AIR!') hitHalfpipeAirOrCoping = true;
    }
    key('keyup', 'KeyW');
    key('keyup', 'ShiftLeft');
    assert.ok(peakY > ground(diy.x, diy.z) + 1.5, `halfpipe climbs above 1.5m deck (peak ${(peakY - ground(diy.x, diy.z)).toFixed(2)}m)`);
    assert.ok(hitHalfpipeAirOrCoping, 'charging up curved mini-ramp transition triggers lip air or coping grind');
  } finally {
    player.dispose();
    audio.dispose();
  }
});
