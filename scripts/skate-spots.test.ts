import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { isValidPose, terrainHeight, VERTICAL_PARK_ZONES } from '../server/terrain.js';
import { createSoundscape } from '../src/audio';
import { createController } from '../src/player/controller';
import { LandmarkPhysics } from '../src/player/landmark-physics';
import { railJamFloorY, RailJamRun } from '../src/player/rail-jam';
import {
  RAIL_JAM_BOUNDS,
  RAIL_JAM_COURSE as C,
  RAIL_JAM_HEADING,
  RAIL_JAM_RAIL_LENGTH,
  railJamProfileY,
  railJamToLocal,
  railJamToWorld,
} from '../src/player/rail-jam-course';
import type { BuildingFootprint, HeightmapMetadata, LandmarkAnchor, RoadsPathsData, ZonesData } from '../src/world/geodata';
import { buildLandmark, createSite, LANDMARK_MODULES, toLocal, toWorld } from '../src/world/landmarks';
import type { RailSegment } from '../src/world/landmarks/kit';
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
const ground = createTerrainSampler(samples, meta, roadsPaths.pond).getTerrainHeight;

const SPOTS = ['southwest-hubba', 'lederle-skate-plaza', 'umass-skate-park', 'southwest-rail-jam'] as const;
const anchorOf = (id: string) => zones.landmarks.find(a => a.id === id)!;

/** Build one landmark and return its world-space rails plus the kit. */
async function buildSpot(id: string) {
  const anchor = anchorOf(id);
  const kit = buildLandmark((await LANDMARK_MODULES[id]!()).default, createSite(zones, anchor, ground));
  const matrix = new Matrix4().makeRotationY(anchor.rotY).setPosition(anchor.x, ground(anchor.x, anchor.z), anchor.z);
  const rails: RailSegment[] = kit.rails.map(r => {
    const a = new Vector3(...r.a).applyMatrix4(matrix), b = new Vector3(...r.b).applyMatrix4(matrix);
    return { a: [a.x, a.y, a.z], b: [b.x, b.y, b.z], kind: r.kind, ...(r.label ? { label: r.label } : {}) };
  });
  return { anchor, kit, matrix, rails };
}

const physicsPromise = (async () => {
  const physics = new LandmarkPhysics(zones);
  for (const anchor of zones.landmarks) {
    const kit = buildLandmark((await LANDMARK_MODULES[anchor.id]!()).default, createSite(zones, anchor, ground));
    const { surfaces, decals } = kit.geometries();
    const matrix = new Matrix4().makeRotationY(anchor.rotY).setPosition(anchor.x, ground(anchor.x, anchor.z), anchor.z);
    physics.addSolidPolygons(anchor, kit.solids);
    physics.addLandmark(anchor.id, matrix, surfaces, decals);
    for (const r of kit.rails) {
      const a = new Vector3(...r.a).applyMatrix4(matrix), b = new Vector3(...r.b).applyMatrix4(matrix);
      physics.addRail({ a: [a.x, a.y, a.z], b: [b.x, b.y, b.z], kind: r.kind, ...(r.label ? { label: r.label } : {}) });
    }
    surfaces?.dispose(); decals?.dispose();
  }
  return physics;
})();

function makePlayer(t: test.TestContext, physics: LandmarkPhysics) {
  const keyboard = new EventTarget();
  Object.defineProperty(globalThis, 'window', { value: keyboard, configurable: true });
  Object.defineProperty(globalThis, 'HTMLInputElement', { value: class {}, configurable: true });
  Object.defineProperty(globalThis, 'HTMLButtonElement', { value: class {}, configurable: true });
  t.after(() => { for (const k of ['window', 'HTMLInputElement', 'HTMLButtonElement']) Reflect.deleteProperty(globalThis, k); });
  const data = { buildings, zones, roadsPaths, campus: { metadata: meta, samples } } as unknown as TerrainData;
  const audio = createSoundscape();
  const player = createController(new EventTarget() as HTMLCanvasElement, new PerspectiveCamera(58, 1, 0.5, 1000), data, ground, audio, () => false, physics);
  t.after(() => { player.dispose(); audio.dispose(); });
  const key = (type: string, code: string) => keyboard.dispatchEvent(Object.assign(new Event(type), { code }));
  const run = (frames: number, each?: () => void) => { for (let i = 0; i < frames; i++) { player.update(1 / 60); each?.(); } };
  return { player, key, run };
}

const headingTo = (fx: number, fz: number, tx: number, tz: number) => Math.atan2(tx - fx, fz - tz);
const segLen = (r: RailSegment) => Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1], r.b[2] - r.a[2]);

test('all four skate & snow spots are anchored, reserved, and built within budget', async () => {
  for (const id of SPOTS) {
    const anchor = anchorOf(id);
    assert.ok(anchor, `${id} anchor`);
    assert.ok(zones.landmarkFootprints.some(f => f.id === `custom/${id}`), `${id} reserves ground (grass/tree culling)`);
    const { kit } = await buildSpot(id);
    assert.ok(kit.rails.length > 0, `${id} registers grindable edges`);
  }
  assert.equal(zones.landmarks.some(a => a.id === 'bromery-fac' || a.id.includes('bromery')), false, 'Bromery spot stays dropped');
});

test('Southwest Hubba: 5-stair with twin angled hubba ledges, center handrail, flatbar, and manual pad', async () => {
  const anchor = anchorOf('southwest-hubba');
  assert.equal(anchor.sourceId, 'way/187132543', 'reserved Pierpont Hall footprint');
  const { rails } = await buildSpot('southwest-hubba');
  const hubba = rails.filter(r => r.label === 'Southwest Hubba');
  assert.equal(hubba.length, 8, 'two hubbas x two coping edges x (lead-in + angled run)');
  assert.ok(hubba.every(r => r.kind === 'ledge'));
  const angled = hubba.filter(r => Math.abs(r.a[1] - r.b[1]) > 0.5);
  assert.equal(angled.length, 4);
  for (const r of angled) assert.ok(Math.abs(r.a[1] - r.b[1]) > 0.85 && Math.abs(r.a[1] - r.b[1]) < 1.25, 'hubba drops with the ~1.1 m stair');
  const handrail = rails.filter(r => r.label === 'Southwest Hubba Handrail');
  assert.equal(handrail.length, 1);
  assert.equal(handrail[0]!.kind, 'rail');
  const flat = rails.find(r => r.label === 'Southwest Flatbar')!;
  assert.equal(flat.kind, 'rail');
  assert.ok(Math.abs(segLen(flat) - 4.8) < 0.05, `flatbar 4.8 m (${segLen(flat).toFixed(2)})`);
  const pad = rails.filter(r => r.label === 'Southwest Manual Pad');
  assert.equal(pad.length, 2);
  assert.ok(pad.every(r => r.kind === 'ledge' && Math.abs(segLen(r) - 3.5) < 0.1));
  // Flatbar height ~0.44 m above the courtyard plaza.
  const [fx, fz] = toWorld(anchor, [-4.4, 6.2]);
  const apronY = ground(fx, fz);
  assert.ok(flat.a[1] - apronY > 0.3 && flat.a[1] - apronY < 0.9);
});

test('Lederle plaza: staggered ledges, bank lip, flatbar, and twin stair rails register with rendered sizes', async () => {
  const { rails } = await buildSpot('lederle-skate-plaza');
  const ledges = rails.filter(r => r.label === 'Lederle Ledge');
  assert.equal(ledges.length, 4);
  const lengths = [...new Set(ledges.map(r => Math.round(segLen(r) * 10) / 10))].sort();
  assert.deepEqual(lengths, [5.4, 6.4], 'one ~6.5 m and one ~5.5 m ledge (coping inset 5 cm each end)');
  const stairRails = rails.filter(r => r.label === 'Lederle Stair Rail');
  assert.equal(stairRails.length, 2);
  assert.ok(stairRails.every(r => r.kind === 'rail'));
  const flat = rails.find(r => r.label === 'Lederle Flatbar')!;
  assert.ok(Math.abs(segLen(flat) - 5.0) < 0.05);
  assert.ok(rails.some(r => r.label === 'Lederle Bank Lip'));
});

test('UMass Skate Park: mini-ramp & quarter-bank coping, flatbar, and manual box', async () => {
  const { rails, anchor } = await buildSpot('umass-skate-park');
  const mini = rails.filter(r => r.label === 'UMass Skate Mini-Ramp');
  assert.equal(mini.length, 2);
  assert.ok(mini.every(r => r.kind === 'coping'));
  const padY = mini[0]!.a[1] - 2.0;
  assert.ok(padY > ground(anchor.x, anchor.z) - 0.05, 'pad never sinks below the lawn');
  assert.ok(rails.some(r => r.label === 'UMass Skate Quarter Bank' && r.kind === 'coping'));
  assert.ok(rails.some(r => r.label === 'UMass Skate Jersey Barrier' && r.kind === 'coping'));
  const flat = rails.find(r => r.label === 'UMass Skate Flatbar')!;
  assert.ok(Math.abs(segLen(flat) - 5.0) < 0.05);
  assert.ok(rails.filter(r => r.label === 'UMass Skate Manual Box').every(r => r.kind === 'ledge'));
  // The grey bike rack and Northeast cooler stay outside the reserved pad.
  const fp = zones.landmarkFootprints.find(f => f.id === 'custom/umass-skate-park')!.polygon[0]!;
  const xs = fp.map(p => p[0]);
  assert.ok(120 < Math.min(...xs) - 5 && 128 < Math.min(...xs) - 1, 'bike rack (120,-684) and cooler (128,-685) unobstructed');
});

test('Rail Jam course: East->West frame shared by landmark, runner, NPC, and server allowance', async () => {
  const anchor: LandmarkAnchor = anchorOf('southwest-rail-jam');
  assert.equal(anchor.x, C.anchorX);
  assert.equal(anchor.z, C.anchorZ);
  assert.equal(anchor.rotY, C.yaw);
  assert.equal(C.yaw, -Math.PI / 2, 'Rail Jam oriented East -> West');
  const [towerX, towerZ] = railJamToWorld(0, -30);
  assert.ok(Math.abs(towerX - (-327)) < 1.5 && Math.abs(towerZ - 648) < 1, `tower near (-327, 648): (${towerX.toFixed(1)}, ${towerZ.toFixed(1)})`);
  const [archX, archZ] = railJamToWorld(0, C.archZ);
  assert.ok(Math.abs(archX - (-385)) < 1.5 && Math.abs(archZ - 648) < 1, `arch near (-385, 648): (${archX.toFixed(1)}, ${archZ.toFixed(1)})`);
  assert.ok(Math.sin(RAIL_JAM_HEADING) < -0.99 && Math.abs(Math.cos(RAIL_JAM_HEADING)) < 0.01, 'RAIL_JAM_HEADING points west (-X)');
  for (const [x, z] of [[0, 0], [3, -20], [-6, 25]] as const) {
    const [wx, wz] = railJamToWorld(x, z);
    const [lx, lz] = toWorld(anchor, [x, z]);
    assert.ok(Math.abs(wx - lx) < 1e-9 && Math.abs(wz - lz) < 1e-9, 'course transform == landmark toWorld');
    const [bx, bz] = railJamToLocal(wx, wz);
    assert.ok(Math.abs(bx - x) < 1e-9 && Math.abs(bz - z) < 1e-9);
  }
  // Dramatic numbers.
  assert.ok(C.dropInY >= 9 && C.dropInY <= 9.5, '9-9.5 m drop-in tower');
  assert.ok(C.kickerLipY >= 3.4 && C.kickerLipY <= 3.8, '3.4-3.8 m kicker lip');
  assert.ok(C.landingStartZ - C.kickerLipZ >= 12 && C.landingStartZ - C.kickerLipZ <= 14, '12-14 m gap');
  assert.ok(RAIL_JAM_RAIL_LENGTH >= 13 && RAIL_JAM_RAIL_LENGTH <= 14, `13-14 m rail (${RAIL_JAM_RAIL_LENGTH.toFixed(2)})`);
  const inRun = (railJamProfileY(-27) - railJamProfileY(-17)) / 10;
  assert.ok(Math.atan(inRun) * 180 / Math.PI > 28 && Math.atan(inRun) * 180 / Math.PI < 31, 'in-run ~30 degrees');

  // The rendered/registered rail is exactly the runner's rail.
  const { rails } = await buildSpot('southwest-rail-jam');
  const jam = rails.filter(r => r.label === 'UMass Rail Jam Rail');
  assert.equal(jam.length, 2);
  const railFloor = railJamFloorY(ground, C.railStartZ);
  const [sx, sz] = railJamToWorld(0, C.railStartZ);
  const start = jam.find(r => Math.hypot(r.a[0] - sx, r.a[2] - sz) < 0.01)!;
  assert.ok(start, 'rail starts at RAIL_JAM_COURSE.railStartZ');
  assert.ok(Math.abs(start.a[1] - (railFloor + C.railTopY)) < 0.01, 'rail top height matches the runner');

  // Server never rubber-bands riders on the 9 m deck or at the big-air apex, and still rejects fliers.
  const zone = VERTICAL_PARK_ZONES.find(z => z.id === 'southwest-rail-jam')!;
  assert.ok(zone.xMin <= RAIL_JAM_BOUNDS.xMin && zone.xMax >= RAIL_JAM_BOUNDS.xMax && zone.zMin <= RAIL_JAM_BOUNDS.zMin && zone.zMax >= RAIL_JAM_BOUNDS.zMax);
  assert.equal(zone.maxAboveGround, 24);
  const [tx, tz] = railJamToWorld(0, C.dropInZ);
  const towerFloor = railJamFloorY(ground, C.dropInZ);
  assert.equal(isValidPose(tx, towerFloor + C.dropInY, tz), true, 'tower deck pose accepted');
  const run = new RailJamRun();
  run.start('snowboard', ground);
  let apex = { x: 0, y: -Infinity, z: 0 };
  for (let i = 0; i < 900 && run.active; i++) {
    const s = run.step(1 / 60);
    if (s.y > apex.y) apex = { x: s.x, y: s.y, z: s.z };
    assert.equal(isValidPose(s.x, Math.round(s.y * 10) / 10, s.z), true, `pose valid at ${s.phase}`);
  }
  assert.equal(isValidPose(apex.x, terrainHeight(apex.x, apex.z) + 23, apex.z), true);
  assert.equal(isValidPose(apex.x, terrainHeight(apex.x, apex.z) + 30, apex.z), false, 'still rejects fliers above the volume');
  assert.equal(isValidPose(-200, terrainHeight(-200, 640) + 16, 640), false, 'allowance is local to the Rail Jam');
});

test('Rail Jam runner: ~2.3 s big air, trick, pop onto the rail, grind the full rail, finish under the arch', () => {
  for (const equip of ['ski', 'snowboard'] as const) {
    const run = new RailJamRun();
    run.start(equip, ground);
    const floor = railJamFloorY(ground, C.kickerLipZ);
    let air = 0, grind = 0, maxSpeed = 0, maxAir = 0, summary = '';
    let threw: string | undefined;
    for (let i = 0; i < 1200 && run.active; i++) {
      const s = run.step(1 / 60);
      maxSpeed = Math.max(maxSpeed, s.speed);
      if (s.phase === 'big-air') {
        air += 1 / 60;
        maxAir = Math.max(maxAir, s.y - floor);
        if (!threw && air > 0.2) threw = run.triggerJump();
      }
      if (s.phase === 'grind') grind += s.speed / 60;
      if (s.finishedJustNow) summary = s.summaryToast ?? '';
    }
    assert.ok(air >= 2.0 && air <= 2.5, `${equip}: hang time ${air.toFixed(2)} s`);
    assert.ok(maxAir > C.dropInY - 1.5, `${equip}: soars high over the gap (${maxAir.toFixed(1)} m)`);
    assert.ok(maxSpeed > 15, `${equip}: in-run gets fast (${maxSpeed.toFixed(1)} m/s)`);
    assert.ok(grind > 12.5, `${equip}: grinds the whole rail (${grind.toFixed(1)} m)`);
    assert.ok(threw && threw.endsWith('!'));
    assert.match(summary, /STOMPED IT!.*13m.*pts/);
  }
  // Hop mid-grind pops off the rail early.
  const run = new RailJamRun();
  run.start('ski', ground);
  let popped: string | undefined;
  for (let i = 0; i < 1200 && run.active; i++) {
    const s = run.step(1 / 60);
    if (s.phase === 'grind' && !popped) popped = run.triggerJump();
  }
  assert.match(popped ?? '', /POP-OUT!/);
});

test('Rail Jam access: only the organizer gets you up the tower; crossing under the in-run stays clear', async t => {
  const physics = await physicsPromise;
  const { player, key, run } = makePlayer(t, physics);
  // Walking from the gap floor up the kicker/in-run toward the tower is blocked.
  const [gx, gz] = railJamToWorld(0, 0);
  const [tx, tz] = railJamToWorld(0, -25);
  player.teleport(gx, gz, headingTo(gx, gz, tx, tz));
  key('keydown', 'ShiftLeft'); key('keydown', 'KeyW');
  run(600);
  key('keyup', 'KeyW'); key('keyup', 'ShiftLeft');
  const floor = railJamFloorY(ground, C.kickerLipZ);
  assert.ok(player.pos.y < floor + 2.5, `cannot walk up onto the in-run (y=${(player.pos.y - floor).toFixed(2)})`);
  assert.ok(railJamToLocal(player.pos.x, player.pos.z)[1] > C.kickerLipZ - 0.5, 'stopped at the kicker');
  // Crossing north->south underneath the scaffolded upper in-run passes cleanly under the deck.
  const [ax, az] = railJamToWorld(-7, -23.5);
  const [bx, bz] = railJamToWorld(7, -23.5);
  player.teleport(ax, az, headingTo(ax, az, bx, bz));
  key('keydown', 'KeyW');
  run(420, () => { if (Math.hypot(player.pos.x - bx, player.pos.z - bz) < 1.5) key('keyup', 'KeyW'); });
  key('keyup', 'KeyW');
  assert.ok(Math.hypot(player.pos.x - bx, player.pos.z - bz) < 3, `walked under the scaffolded in-run (${player.pos.x.toFixed(1)}, ${player.pos.z.toFixed(1)})`);
  assert.ok(player.pos.y < ground(player.pos.x, player.pos.z) + 0.6, 'stayed on the ground, not on the scaffold');
});

test('Rail Jam via the controller: ski & snowboard runs end on foot, and first-person keeps avatar visible during run', t => {
  return physicsPromise.then(physics => {
    const { player, key, run } = makePlayer(t, physics);
    for (const equip of ['ski', 'snowboard'] as const) {
      let summary = '';
      player.startRailJam(equip, s => { summary = s; });
      assert.equal(player.snowRig, equip);
      let tapped = false;
      let checkedVel = false;
      run(900, () => {
        if (!checkedVel && player.railJamActive && player.state.velocity.x < -5) {
          assert.ok(Math.abs(player.state.velocity.z) < 0.5, 'Rail Jam velocity moves West (-X)');
          checkedVel = true;
        }
        if (!tapped && player.railJamActive && player.pos.y > railJamFloorY(ground, C.kickerLipZ) + 6 && railJamToLocal(player.pos.x, player.pos.z)[1] > C.kickerLipZ) {
          key('keydown', 'Space'); key('keyup', 'Space'); tapped = true;
        }
      });
      assert.ok(tapped, `${equip}: Space in big air`);
      assert.ok(checkedVel, `${equip}: velocity reflects yaw = -pi/2`);
      assert.match(summary, /STOMPED IT!/);
      assert.equal(player.railJamActive, false);
      assert.equal(player.state.mode, 'walk');
      const [, lz] = railJamToLocal(player.pos.x, player.pos.z);
      assert.ok(lz > C.archZ && lz < C.corralEndZ + 0.5, `${equip}: standing in the finish corral past the arch (z=${lz.toFixed(1)})`);
    }

    // First-person view (V): avatar stays visible during Rail Jam and hides again upon finish.
    key('keydown', 'KeyV'); key('keyup', 'KeyV');
    assert.equal(player.model.visible, false, 'first-person hides avatar on foot');
    player.startRailJam('snowboard');
    assert.equal(player.model.visible, true, 'startRailJam keeps rider visible in first-person');
    run(900);
    assert.equal(player.railJamActive, false);
    assert.equal(player.model.visible, false, 'first-person restores hidden avatar after finish');

    // Also test cancelRailJam in first-person.
    player.startRailJam('ski');
    assert.equal(player.model.visible, true);
    player.cancelRailJam();
    assert.equal(player.model.visible, false, 'cancelRailJam restores first-person hidden avatar');
  });
});

test('walk, bike, and skate traverse the Hubba stairs, Lederle colonnade ramp, and the skate park', async t => {
  const physics = await physicsPromise;
  const { player, key, run } = makePlayer(t, physics);
  const hubba = anchorOf('southwest-hubba');
  const [deckRefX, deckRefZ] = toWorld(hubba, [0, 2]);
  const deckY = ground(deckRefX, deckRefZ);
  // Up the 5-stair from the courtyard plaza onto Pierpont's undercroft deck in all three modes (clear of center rail at z=2.0).
  for (const mode of ['walk', 'bike', 'skate'] as const) {
    const [sx, sz] = toWorld(hubba, [0.5, 1.0]);
    const [tx, tz] = toWorld(hubba, [10.5, 1.0]);
    player.teleport(sx, sz, headingTo(sx, sz, tx, tz));
    if (mode !== 'walk') { player.setRidePreference(mode); player.toggleBike(); assert.equal(player.state.mode, mode); }
    key('keydown', 'KeyW');
    run(320, () => { if (toLocal(hubba, [player.pos.x, player.pos.z])[0] > 8.2) key('keyup', 'KeyW'); });
    key('keyup', 'KeyW');
    const [lx] = toLocal(hubba, [player.pos.x, player.pos.z]);
    assert.ok(lx > 7.0, `${mode} climbed the Southwest Hubba stair (lx=${lx.toFixed(2)})`);
    assert.ok(player.pos.y > deckY + 0.9, `${mode} stands on the raised undercroft deck`);
    assert.ok(Number.isFinite(player.pos.y));
  }
  // Lederle: bike up the accessible ramp onto the Lowrise colonnade deck.
  const led = anchorOf('lederle-skate-plaza');
  const [rx, rz] = toWorld(led, [-0.6, 7.6]);
  const [dx, dz] = toWorld(led, [-7.0, 7.6]);
  const [refX, refZ] = toWorld(led, [0, 0]);
  const toLocalLed = (x: number, z: number) => toLocal(led, [x, z]);
  player.teleport(rx, rz, headingTo(rx, rz, dx, dz));
  player.setRidePreference('bike'); player.toggleBike();
  key('keydown', 'KeyW');
  run(150, () => { if (toLocalLed(player.pos.x, player.pos.z)[0] < -5.2) key('keyup', 'KeyW'); });
  key('keyup', 'KeyW');
  assert.ok(player.pos.y > ground(refX, refZ) + 0.85, `bike rolled up onto the Lederle colonnade deck (dy=${(player.pos.y - ground(refX, refZ)).toFixed(2)})`);
});

test('skateboard never rolls backwards on a 15% campus hill', t => {
  const keyboard = new EventTarget();
  Object.defineProperty(globalThis, 'window', { value: keyboard, configurable: true });
  Object.defineProperty(globalThis, 'HTMLInputElement', { value: class {}, configurable: true });
  Object.defineProperty(globalThis, 'HTMLButtonElement', { value: class {}, configurable: true });
  t.after(() => { for (const k of ['window', 'HTMLInputElement', 'HTMLButtonElement']) Reflect.deleteProperty(globalThis, k); });
  // Synthetic 15% uphill slope along heading = 0 (-Z).
  const hillGround = (_x: number, z: number) => Math.max(0, 10 - 0.15 * z);
  const data = { buildings: [], zones: { ...zones, landmarkFootprints: [], landmarks: [] }, roadsPaths: { roads: [], pond: [] }, campus: { metadata: meta, samples } } as unknown as TerrainData;
  const audio = createSoundscape();
  const player = createController(new EventTarget() as HTMLCanvasElement, new PerspectiveCamera(58, 1, 0.5, 1000), data, hillGround, audio, () => false);
  t.after(() => { player.dispose(); audio.dispose(); });
  const key = (type: string, code: string) => keyboard.dispatchEvent(Object.assign(new Event(type), { code }));

  player.teleport(0, 0, 0);
  player.mountSkateboard();
  assert.equal(player.state.mode, 'skate');
  key('keydown', 'KeyW');
  for (let i = 0; i < 60; i++) player.update(1 / 60);
  key('keyup', 'KeyW');
  const zAtRelease = player.pos.z;
  for (let i = 0; i < 180; i++) player.update(1 / 60);
  assert.ok(player.pos.z <= zAtRelease + 0.05, `skater did not roll backwards down 15% hill (z=${player.pos.z.toFixed(2)} vs ${zAtRelease.toFixed(2)})`);
});

test('UMass Skate Park mini-ramp: smooth transitions let a skater pump up the wall and launch a lip air', async t => {
  const physics = await physicsPromise;
  const { player, key, run } = makePlayer(t, physics);
  const park = anchorOf('umass-skate-park');
  // Walk up the timber stair onto the far deck, then drop in toward the opposite lip.
  const stairBottom: [number, number] = [park.x - 0.4, park.z + 10.45];
  const deck: [number, number] = [park.x + 4.0, park.z + 10.45];
  player.teleport(...stairBottom, headingTo(...stairBottom, ...deck));
  key('keydown', 'KeyW');
  run(500, () => { if (player.pos.x > park.x + 5.4) key('keyup', 'KeyW'); });
  key('keyup', 'KeyW');
  run(90); // come to a stop in the middle of the deck
  const padY0 = ground(park.x, park.z);
  assert.ok(player.pos.y > padY0 + 1.9, `climbed the stair onto the 2 m deck (dy=${(player.pos.y - padY0).toFixed(2)})`);
  // Pump from the flat bottom toward the near wall and pop at its coping.
  const flat: [number, number] = [park.x + 5.6, park.z + 5.3];
  player.teleport(...flat, headingTo(...flat, park.x + 5.6, park.z + 0.8));
  player.mountSkateboard();
  assert.equal(player.state.mode, 'skate');
  let maxY = -Infinity;
  let lipAir = false;
  let popped = false;
  let headingAtPop = 0;
  const padY = physics.rails.find(r => r.label === 'UMass Skate Mini-Ramp')!.a[1] - 2.01;
  let wDown = true;
  key('keydown', 'ShiftLeft'); key('keydown', 'KeyW');
  run(900, () => {
    maxY = Math.max(maxY, player.pos.y);
    const lz = player.pos.z - park.z;
    if (!popped) {
      const wantPush = player.state.velocity.z <= 0.15;
      if (wantPush !== wDown) {
        wDown = wantPush;
        key(wantPush ? 'keydown' : 'keyup', 'KeyW');
        key(wantPush ? 'keydown' : 'keyup', 'ShiftLeft');
      }
    }
    // Pop at the coping while climbing the opposite wall.
    if (!popped && lz < 3.2 && player.pos.y > padY + 1.2 && player.state.velocity.z < -0.3) {
      headingAtPop = player.state.heading;
      key('keydown', 'Space'); key('keyup', 'Space');
      key('keyup', 'KeyW'); key('keyup', 'ShiftLeft');
      wDown = false;
      popped = true;
    }
    if (player.lastTrickCallout?.text === 'LIP AIR!') lipAir = true;
  });
  key('keyup', 'KeyW'); key('keyup', 'ShiftLeft');
  assert.ok(popped, `reached the far wall (max ${(maxY - padY).toFixed(2)} m)`);
  assert.ok(maxY > padY + 1.0, `rode up the transition (${(maxY - padY).toFixed(2)} m)`);
  assert.ok(lipAir, 'popped a LIP AIR! at the coping');
  const turned = Math.abs(Math.atan2(Math.sin(player.state.heading - headingAtPop), Math.cos(player.state.heading - headingAtPop)));
  assert.ok(turned > 2.6, `180 re-entry (turned ${turned.toFixed(2)} rad)`);
  const lz = player.pos.z - park.z;
  assert.ok(lz > 0.8 && lz < 9.8 && Number.isFinite(player.pos.y), `back inside the ramp (z=${lz.toFixed(2)})`);
});
