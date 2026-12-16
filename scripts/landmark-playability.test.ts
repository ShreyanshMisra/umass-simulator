import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { BufferGeometry, Float32BufferAttribute, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { createSoundscape } from '../src/audio';
import { createController } from '../src/player/controller';
import { LandmarkPhysics } from '../src/player/landmark-physics';
import type { BuildingFootprint, HeightmapMetadata, RoadsPathsData, ZonesData } from '../src/world/geodata';
import type { TerrainData } from '../src/world/load-terrain';
import { buildLandmark, createSite, entranceArrivals, LANDMARK_MODULES, toLocal, toWorld } from '../src/world/landmarks';
import { planFastTravel, travelPlaces } from '../src/world/fast-travel';
import { createTerrainSampler } from '../src/world/terrain-sampler';
import { createStreetProps } from '../src/world/props';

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

async function buildWorldPhysics() {
  const physics = new LandmarkPhysics(zones);
  for (const anchor of zones.landmarks) {
    const load = LANDMARK_MODULES[anchor.id];
    assert.ok(load, `missing landmark module ${anchor.id}`);
    const mod = await load();
    const kit = buildLandmark(mod.default, createSite(zones, anchor, ground));
    const { surfaces, decals } = kit.geometries();
    const matrix = new Matrix4()
      .makeRotationY(anchor.rotY)
      .setPosition(anchor.x, ground(anchor.x, anchor.z), anchor.z);
    physics.addSolidPolygons(anchor, kit.solids);
    physics.addLandmark(anchor.id, matrix, surfaces, decals);
    for (const r of kit.rails) {
      const pa = new Vector3(...r.a).applyMatrix4(matrix);
      const pb = new Vector3(...r.b).applyMatrix4(matrix);
      physics.addRail({
        a: [pa.x, pa.y, pa.z],
        b: [pb.x, pb.y, pb.z],
        kind: r.kind,
        ...(r.label ? { label: r.label } : {}),
      });
    }
    surfaces?.dispose();
    decals?.dispose();
  }
  return physics;
}

function makePlayer(t: test.TestContext, physics: LandmarkPhysics) {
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
  const player = createController(new EventTarget() as HTMLCanvasElement, camera, data, ground, audio, () => false, physics);
  t.after(() => {
    player.dispose();
    audio.dispose();
  });
  return { player, keyboard };
}

function walkSteps(
  keyboard: EventTarget,
  player: ReturnType<typeof createController>,
  frames: number,
  code = 'KeyW',
) {
  keyboard.dispatchEvent(Object.assign(new Event('keydown'), { code }));
  for (let i = 0; i < frames; i++) player.update(1 / 60);
  keyboard.dispatchEvent(Object.assign(new Event('keyup'), { code }));
}

const physicsPromise = buildWorldPhysics();

test('Du Bois library platform is reachable, walkable around the tower, and blocked at the tower walls', async (t) => {
  const physics = await physicsPromise;
  const { player, keyboard } = makePlayer(t, physics);
  const dubois = zones.landmarks.find(a => a.id === 'du-bois')!;

  // Teleport just outside the east podium stairs (+X toward Morrill/campus walk) and walk onto the platform toward the tower.
  const [sx, sz] = toWorld(dubois, [32, -8]);
  const [tx, tz] = toWorld(dubois, [19, -8]);
  const heading = Math.atan2(tx - sx, sz - tz);
  player.teleport(sx, sz, heading);
  const outsideY = player.pos.y;
  assert.ok(Math.abs(outsideY - ground(sx, sz)) < 0.05);

  walkSteps(keyboard, player, 240);
  const deckY = player.pos.y;
  const terrainUnder = ground(player.pos.x, player.pos.z);
  assert.ok(deckY > terrainUnder + 0.25, `expected player elevated on Du Bois platform, got y=${deckY.toFixed(2)} terrain=${terrainUnder.toFixed(2)}`);

  // Fast-travel clearSpot finds a walkable spot directly on the plaza outside the tower & courtyard pit.
  const clear = player.clearSpot(dubois.x, dubois.z, 90);
  assert.ok(clear, 'Du Bois has a clear walkable spot');
  player.teleport(clear[0], clear[1], 0);
  assert.ok(player.pos.y > ground(clear[0], clear[1]) + 0.1, 'clearSpot lands on Du Bois podium deck');
  assert.ok(Math.hypot(clear[0] - dubois.x, clear[1] - dubois.z) < 40, 'clearSpot lands on plaza near tower');

  // Cannot walk straight through the solid Du Bois brick tower.
  const [ax, az] = toWorld(dubois, [21, 0]);
  player.teleport(ax, az, Math.atan2(dubois.x - ax, az - dubois.z));
  walkSteps(keyboard, player, 180);
  assert.ok(Math.hypot(player.pos.x - dubois.x, player.pos.z - dubois.z) > 17.2, 'tower walls block player from entering tower interior');

  // Can walk back off the east podium steps onto campus terrain beyond the plaza edge (x > 28).
  const [ex, ez] = toWorld(dubois, [24, -8]);
  player.teleport(ex, ez, Math.atan2(sx - ex, ez - sz));
  walkSteps(keyboard, player, 220);
  const [outLocalX] = toLocal(dubois, [player.pos.x, player.pos.z]);
  assert.ok(outLocalX > 29 && Math.abs(player.pos.y - ground(player.pos.x, player.pos.z)) < 0.05,
    `player walked off Du Bois platform onto campus terrain (x=${outLocalX.toFixed(1)})`);
});

test('Campus Center podium, West steps, Campus Pond overlook deck, and Sam Minuteman plaza are walkable', async (t) => {
  const physics = await physicsPromise;
  const { player, keyboard } = makePlayer(t, physics);

  // Campus Center: climb west lawn steps onto podium deck under hotel pilotis.
  const cc = zones.landmarks.find(a => a.id === 'campus-center')!;
  const [ccOutX, ccOutZ] = toWorld(cc, [-60, 10]);
  const [ccInX, ccInZ] = toWorld(cc, [-28, 10]);
  player.teleport(ccOutX, ccOutZ, Math.atan2(ccInX - ccOutX, ccOutZ - ccInZ));
  walkSteps(keyboard, player, 420);
  assert.ok(Math.hypot(player.pos.x - ccInX, player.pos.z - ccInZ) < 12, 'player climbs Campus Center steps onto plaza under hotel');

  // Campus Pond overlook deck: walk from east steps out onto wood observation deck over the water edge.
  const pond = zones.landmarks.find(a => a.id === 'campus-pond')!;
  const [pOutX, pOutZ] = toWorld(pond, [4.8, -9.8]);
  const [pDeckX, pDeckZ] = toWorld(pond, [0.0, -9.8]);
  player.teleport(pOutX, pOutZ, Math.atan2(pDeckX - pOutX, pOutZ - pDeckZ));
  walkSteps(keyboard, player, 160);
  assert.ok(player.pos.y > ground(player.pos.x, player.pos.z) + 0.3, 'player stands elevated on Campus Pond overlook deck');
  assert.ok(player.pos.x < pond.x + 1.4, `player walked onto cantilevered wood deck (x=${player.pos.x.toFixed(2)})`);
  // Steel railing stops player from walking off deck west edge (-1.7 local) into water.
  assert.ok(player.pos.x > pond.x - 1.5, `deck railing prevented falling into water (x=${player.pos.x.toFixed(2)})`);

  // Sam Minuteman statue: walk up eastern stone stairs onto circular bluestone plaza without piercing plinth.
  const sam = zones.landmarks.find(a => a.id === 'sam-minuteman-statue')!;
  const [sOutX, sOutZ] = toWorld(sam, [9.0, 0]);
  player.teleport(sOutX, sOutZ, Math.atan2(sam.x - sOutX, sOutZ - sam.z));
  walkSteps(keyboard, player, 200);
  assert.ok(player.pos.y > ground(player.pos.x, player.pos.z) + 0.25, 'player climbed Sam Minuteman stairs onto bluestone plaza');
  assert.ok(Math.hypot(player.pos.x - sam.x, player.pos.z - sam.z) >= 0.9, 'statue plinth remains solid');
});

test('Bridges and underpasses (Fine Arts Center, Conte, Whitmore) work without phasing through walls', async (t) => {
  const physics = await physicsPromise;
  const { player, keyboard } = makePlayer(t, physics);

  // Fine Arts Center covered colonnade under the 200m raised concrete bar (between piers & lobbies).
  const fac = zones.landmarks.find(a => a.id === 'fine-arts-center')!;
  const [fnX, fnZ] = toWorld(fac, [-70, 26]);
  const [fsX, fsZ] = toWorld(fac, [-35, 26]);
  player.teleport(fnX, fnZ, Math.atan2(fsX - fnX, fnZ - fsZ));
  walkSteps(keyboard, player, 600);
  assert.ok(Math.hypot(player.pos.x - fsX, player.pos.z - fsZ) < 5, 'player walks cleanly under Fine Arts Center bridge');
  // South-to-north open breezeway bay at x=26 enters beneath the raised bridge from Haigis Mall.
  const [fbSX, fbSZ] = toWorld(fac, [26, 36]);
  const [fbNX, fbNZ] = toWorld(fac, [26, 22]);
  player.teleport(fbSX, fbSZ, Math.atan2(fbNX - fbSX, fbSZ - fbNZ));
  walkSteps(keyboard, player, 240);
  assert.ok(Math.hypot(player.pos.x - fbNX, player.pos.z - fbNZ) < 4, 'player walks into Fine Arts Center under-bridge plaza');

  // Conte Polymer Center road underpass (-33.2..-18.7).
  const conte = zones.landmarks.find(a => a.id === 'conte')!;
  const [cnX, cnZ] = toWorld(conte, [-26, -34]);
  const [csX, csZ] = toWorld(conte, [-26, -12]);
  player.teleport(cnX, cnZ, Math.atan2(csX - cnX, cnZ - csZ));
  walkSteps(keyboard, player, 420);
  assert.ok(Math.hypot(player.pos.x - csX, player.pos.z - csZ) < 5, 'player walks cleanly through Conte north road underpass');

  // Whitmore sloped south entry bridge ascends smoothly to lobby doorway.
  const whitmore = zones.landmarks.find(a => a.id === 'whitmore')!;
  const [wbX, wbZ] = toWorld(whitmore, [-55, 5.8]);
  const [wtX, wtZ] = toWorld(whitmore, [-41.5, 5.8]);
  player.teleport(wbX, wbZ, Math.atan2(wtX - wbX, wbZ - wtZ));
  walkSteps(keyboard, player, 240);
  assert.ok(player.pos.y > ground(player.pos.x, player.pos.z) + 1.0, 'player climbs Whitmore sloped brick entry bridge');
});

test('Athletic fields, fences, patio railings, and projecting towers behave as playable bounds', async (t) => {
  const physics = await physicsPromise;
  const { player, keyboard } = makePlayer(t, physics);

  // Earl Lorden home plate is walkable; outfield fence & curved backstop remain solid.
  const lorden = zones.landmarks.find(a => a.id === 'baseball-field')!;
  const [hpX, hpZ] = toWorld(lorden, [5, -5]);
  player.teleport(hpX, hpZ, 0);
  assert.ok(physics.canStand(hpX, hpZ, ground(hpX, hpZ), 0.55), 'Earl Lorden home plate is open and standable');
  const [ssX, ssZ] = toWorld(lorden, [30, -30]);
  player.teleport(hpX, hpZ, Math.atan2(ssX - hpX, hpZ - ssZ));
  walkSteps(keyboard, player, 420);
  assert.ok(Math.hypot(player.pos.x - hpX, player.pos.z - hpZ) > 15, 'player runs freely out across Lorden diamond');

  // Southwest Basketball Courts: enter via open south gate ramp beside hoop stanchion; stay blocked by south fence wing.
  const courts = zones.landmarks.find(a => a.id === 'southwest-basketball-court')!;
  const [cgX, cgZ] = toWorld(courts, [2, 34]);
  const [ciX, ciZ] = toWorld(courts, [2, 20]);
  player.teleport(cgX, cgZ, Math.atan2(ciX - cgX, cgZ - ciZ));
  walkSteps(keyboard, player, 240);
  assert.equal(player.state.character, 'basketball', 'player climbs south gate and transforms');
  assert.ok(Math.hypot(player.pos.x - cgX, player.pos.z - cgZ) > 10, 'player traverses the ramp and enters the court');
  function jumpHeight() {
    const base = player.pos.y;
    let peak = base;
    player.hop();
    for (let frame = 0; frame < 120; frame++) {
      player.update(1 / 120);
      peak = Math.max(peak, player.pos.y);
    }
    return peak - base;
  }
  player.teleport(ciX, ciZ, 0);
  const courtHop = jumpHeight();
  player.teleport(cgX, cgZ, 0);
  assert.equal(player.state.character, 'sam', 'leaving the court restores the selected character');
  const ordinaryHop = jumpHeight();
  assert.ok(Math.abs(courtHop / ordinaryHop - 1.5) < 0.05, 'court jump height is 1.5× the land jump');
  const [cfOutX, cfOutZ] = toWorld(courts, [-6, 33]);
  const [cfInX, cfInZ] = toWorld(courts, [-6, 25]);
  player.teleport(cfOutX, cfOutZ, Math.atan2(cfInX - cfOutX, cfOutZ - cfInZ));
  walkSteps(keyboard, player, 180);
  assert.ok(Math.hypot(player.pos.x - cfInX, player.pos.z - cfInZ) > 3.5, 'south chain-link fence blocks entry outside gate');

  // Garber concession booth & The Spoke patio fence & Mullins stair tower block phasing.
  const garber = zones.landmarks.find(a => a.id === 'garber-field')!;
  const [gbX, gbZ] = toWorld(garber, [27, -55]);
  assert.equal(physics.canStand(gbX, gbZ, ground(gbX, gbZ), 0.55), false, 'Garber concession booth interior blocked');

  const spoke = zones.landmarks.find(a => a.id === 'the-spoke')!;
  const [sfOutX, sfOutZ] = toWorld(spoke, [8, -12.5]);
  const [sfInX, sfInZ] = toWorld(spoke, [8, -8.5]);
  player.teleport(sfOutX, sfOutZ, Math.atan2(sfInX - sfOutX, sfOutZ - sfInZ));
  walkSteps(keyboard, player, 140);
  assert.ok(Math.hypot(player.pos.x - sfInX, player.pos.z - sfInZ) > 1.8, 'The Spoke patio fence blocks player from clipping through railing');
});

test('all landmarks have reachable clearSpot destinations without NaNs', async (t) => {
  const physics = await physicsPromise;
  const { player } = makePlayer(t, physics);
  for (const anchor of zones.landmarks) {
    const clear = player.clearSpot(anchor.x, anchor.z, 90);
    assert.ok(clear, `${anchor.id} must have a reachable clearSpot destination`);
    assert.ok(Number.isFinite(clear[0]) && Number.isFinite(clear[1]));
    player.teleport(clear[0], clear[1], 0);
    assert.ok(Number.isFinite(player.pos.y));
  }
});

/** Fast travel to `target` exactly as the map does it, then let the player settle for half a second. */
function fastTravel(player: ReturnType<typeof createController>, target: { id: string; anchor: [number, number] }) {
  const pose = planFastTravel(target, entranceArrivals(zones), player.clearSpot, ground);
  player.teleport(pose.x, pose.z, pose.heading, pose.pitch, pose.overlook);
  for (let i = 0; i < 30; i++) player.update(1 / 60);
}

/** Feet minus the walkable surface under them: the highest floor below head height. */
function feetAboveSurface(physics: LandmarkPhysics, player: ReturnType<typeof createController>) {
  const { x, y, z } = player.pos;
  return y - physics.sampleFloor(x, z, y + 1.08, 0, ground(x, z)).y;
}

test('fast travel to every map label stands the player on the walkable surface', async (t) => {
  const physics = await physicsPromise;
  const { player } = makePlayer(t, physics);
  const places = travelPlaces(zones);
  assert.ok(places.length > 55 && places.some(p => p.id === 'antonios') && places.some(p => p.id === 'du-bois-overlook'));
  const off: string[] = [];
  for (const place of places) {
    fastTravel(player, place);
    const delta = feetAboveSurface(physics, player);
    if (!(Math.abs(delta) <= 0.05) || player.state.swimming) off.push(`${place.id} ${delta.toFixed(3)} m`);
  }
  assert.deepEqual(off, []);
});

test('Durfee Conservatory: fast travel lands on the palm house deck; jump and walk out the porch', async (t) => {
  const physics = await physicsPromise;
  const { player, keyboard } = makePlayer(t, physics);
  const durfee = zones.landmarks.find(a => a.id === 'durfee-conservatory')!;
  fastTravel(player, { id: durfee.id, anchor: [durfee.x, durfee.z] });
  const [lx, lz] = toLocal(durfee, [player.pos.x, player.pos.z]);
  const deckY = player.pos.y;
  assert.ok(Math.abs(lx) < 4 && Math.abs(lz) < 6, `inside the central house (${lx.toFixed(1)}, ${lz.toFixed(1)})`);
  assert.ok(deckY > ground(player.pos.x, player.pos.z) + 0.62, 'on the deck, above a step over the terrain');
  assert.ok(Math.abs(feetAboveSurface(physics, player)) < 0.01);

  walkSteps(keyboard, player, 1, 'Space');
  let peak = deckY;
  for (let i = 0; i < 90; i++) { player.update(1 / 60); peak = Math.max(peak, player.pos.y); }
  assert.ok(peak > deckY + 0.5, 'the jump leaves the deck');
  assert.ok(Math.abs(player.pos.y - deckY) < 0.01, 'and lands back on it');

  // Out along the path, through the porch doors and down the steps to the garden walk.
  const [px, pz] = toWorld(durfee, [lx, 2]);
  const [gx, gz] = toWorld(durfee, [0.28, 11]);
  for (const [tx, tz] of [[px, pz], [gx, gz]] as const) {
    player.teleport(player.pos.x, player.pos.z, Math.atan2(tx - player.pos.x, player.pos.z - tz));
    walkSteps(keyboard, player, Math.ceil(Math.hypot(tx - player.pos.x, tz - player.pos.z) / 0.06));
  }
  assert.ok(toLocal(durfee, [player.pos.x, player.pos.z])[1] > 9.5, 'walked out into the garden');
  assert.ok(Math.abs(player.pos.y - ground(player.pos.x, player.pos.z)) < 0.05, 'back on the garden walk');
});

test('a teleport climbs out of a raised floor slab but stays under a bridge', () => {
  const zonesNone = { ...zones, landmarks: [], landmarkFootprints: [] } as ZonesData;
  const physics = new LandmarkPhysics(zonesNone);
  const slab = (y: number, x0: number) => {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute([x0, y, 0, x0, y, 10, x0 + 10, y, 0, x0 + 10, y, 0, x0, y, 10, x0 + 10, y, 10], 3));
    g.setAttribute('normal', new Float32BufferAttribute(Array(6).fill([0, 1, 0]).flat(), 3));
    return g;
  };
  physics.addLandmark('deck', new Matrix4(), slab(1, 1));
  physics.addLandmark('bridge', new Matrix4(), slab(4.5, 25));
  // Walking cannot step up 1 m, so the old spawn sample stayed on the terrain inside the slab.
  assert.equal(physics.sampleFloor(5, 5, 0, 0, 0).y, 0);
  assert.equal(physics.spawnFloor(5, 5, 0).y, 1);
  assert.equal(physics.spawnFloor(30, 5, 0).y, 0);
  assert.equal(physics.floorNear(30, 5, 3, 2), 4.5);
  assert.equal(physics.floorNear(30, 5, 1, 2), undefined);
});

test('stacked wall bands preserve the gap and block overlapping spawns across cell edges', () => {
  const physics = new LandmarkPhysics({ ...zones, landmarkFootprints: [], landmarks: [] });
  const kit = buildLandmark(k => {
    k.wall(2, 12.1, 8, 12.1, 0, 0.2, { surface: 'plain' });
    k.wall(2, 12.1, 8, 12.1, 3, 4, { surface: 'plain' });
  }, createSite(zones, zones.landmarks[0]!, ground));
  const { surfaces } = kit.geometries();
  physics.addLandmark('stacked', new Matrix4(), surfaces);
  surfaces?.dispose();
  assert.equal(physics.hitWalls(5, 11, 0.62, 1.75, 0, 2, 0.6).t, 1);
  assert.ok(physics.hitWalls(5, 11, 2, 3.75, 0, 2, 0.6).t < 1);
  assert.equal(physics.canStand(5, 11.9, 0, 0.6), true);
  assert.equal(physics.canStand(5, 11.9, 2, 0.6), false);
});

test('every enclosed landmark entrance can be walked into and back out on the baked terrain', async () => {
  const { ENTRANCES } = await import('../src/world/landmarks/entrances');
  const { SpatialHash } = await import('../src/player/collision');
  const physics = await physicsPromise;
  const base = new SpatialHash(buildings.flatMap(b => b.structure?.solids ?? [b.polygon]).concat((zones.parkedCars ?? []).map(([x,z,yaw]) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return [[[-0.94,-2.3],[0.94,-2.3],[0.94,2.3],[-0.94,2.3]].map(([u,v]) => [x+u!*c+v!*s,z-u!*s+v!*c])];
  })));
  const failures: string[] = [];
  for (const a of zones.landmarks) {
    if (!ENTRANCES[a.id]) continue;
    const site = createSite(zones,a,ground);
    const kit = buildLandmark((await LANDMARK_MODULES[a.id]!()).default,site);
    for (const [cx,cz,yaw] of ENTRANCES[a.id]!) {
      const at = (v: number) => toWorld(a,[cx+Math.sin(yaw)*v,cz+Math.cos(yaw)*v]);
      let [x,z] = at(3);
      let y = ground(x,z);
      const rearSeat = kit.seats.find(s => {
        const dx = s.x-cx, dz = s.z-cz;
        const depth = -dx*Math.sin(yaw)-dz*Math.cos(yaw);
        return Math.abs(dx*Math.cos(yaw)-dz*Math.sin(yaw)) < 0.01 && depth >= 7 && depth < 11;
      });
      const inside = rearSeat ? 1.25-Math.hypot(rearSeat.x-cx,rearSeat.z-cz) : -3;
      for (const dist of [inside, 3]) {
        const [tx,tz] = at(dist);
        const dx = (tx-x)/60, dz = (tz-z)/60;
        for (let i=0; i<60; i++) {
          y = physics.sampleFloor(x,z,y,0,ground(x,z)).y;
          [x,z] = physics.move(x,z,y,dx,dz,0.45,base);
        }
        if (Math.hypot(tx-x,tz-z)>0.1) {
          failures.push(a.id+' at '+cx+','+cz+' to '+dist);
        }
      }
    }
  }
  assert.deepEqual(failures, []);
});

test('Durfee Conservatory: walk in through the porch doors, down the path to the pool, and back out', async () => {
  const { SpatialHash } = await import('../src/player/collision');
  const physics = await physicsPromise;
  const base = new SpatialHash(buildings.map(b => b.polygon));
  const durfee = zones.landmarks.find(a => a.id === 'durfee-conservatory')!;
  const deckY = ground(durfee.x, durfee.z) + 0.6;
  let [x, z] = toWorld(durfee, [0.28, 11]);
  let y = ground(x, z);
  // Garden walk, porch threshold, palm house path just short of the pool, then out again.
  for (const [lx, lz, inside] of [[0.28, 7.4, true], [0.28, 2.0, true], [0.28, 11, false]] as const) {
    const [tx, tz] = toWorld(durfee, [lx, lz]);
    const dx = (tx - x) / 80, dz = (tz - z) / 80;
    for (let i = 0; i < 80; i++) {
      y = physics.sampleFloor(x, z, y, 0, ground(x, z)).y;
      [x, z] = physics.move(x, z, y, dx, dz, 0.45, base);
    }
    assert.ok(Math.hypot(tx - x, tz - z) < 0.1, `reached ${lx},${lz} (stopped ${Math.hypot(tx - x, tz - z).toFixed(2)} m short)`);
    y = physics.sampleFloor(x, z, y, 0, ground(x, z)).y;
    if (inside) assert.ok(y > deckY, `standing on the conservatory deck at ${lx},${lz}`);
  }
  // The raised beds either side of the path are not a walkway.
  [x, z] = toWorld(durfee, [0.28, 3.6]);
  const [bx, bz] = toWorld(durfee, [-3.5, 3.6]);
  for (let i = 0; i < 60; i++) {
    y = physics.sampleFloor(x, z, y, 0, ground(x, z)).y;
    [x, z] = physics.move(x, z, y, (bx - x) / (60 - i), (bz - z) / (60 - i), 0.45, base);
  }
  assert.ok(toLocal(durfee, [x, z])[0] > -1, 'stopped at the bed curb');
});

test('Durfee Conservatory: every raised bed, the lily pool rim and the fountain block the player from every open side', async () => {
  const { SpatialHash } = await import('../src/player/collision');
  const physics = await physicsPromise;
  const base = new SpatialHash(buildings.map(b => b.polygon));
  const durfee = zones.landmarks.find(a => a.id === 'durfee-conservatory')!;
  const R = 0.45, PX = 0.28;
  const [px, pz] = toWorld(durfee, [PX, 2.0]);
  const deckY = physics.sampleFloor(px, pz, ground(px, pz) + 0.3, 0, ground(px, pz)).y;
  /** Walk in a straight line between two local points; report where the player stopped and the highest foot height. */
  const walk = (from: [number, number], to: [number, number], steps = 60) => {
    let [x, z] = toWorld(durfee, from);
    const [tx, tz] = toWorld(durfee, to);
    let y = deckY, top = -Infinity;
    for (let i = 0; i < steps; i++) {
      y = physics.sampleFloor(x, z, y, 0, ground(x, z)).y;
      top = Math.max(top, y);
      [x, z] = physics.move(x, z, y, (tx - x) / (steps - i), (tz - z) / (steps - i), R, base);
    }
    top = Math.max(top, physics.sampleFloor(x, z, y, 0, ground(x, z)).y);
    return { at: toLocal(durfee, [x, z]), climbed: top - deckY };
  };
  const failures: string[] = [];
  // Raised beds (local x0, z0, x1, z1) and their open sides: the path, the cross aisles and the side aisles by the benches.
  // The south and north ends of the outer beds sit against the knee wall and are not reachable.
  type Side = 'west' | 'east' | 'north' | 'south';
  const beds: [string, [number, number, number, number], Side[], number[]][] = [
    ['south-west', [-6.3, 2.2, PX - 1.05, 5.25], ['east', 'north', 'west'], [0.2, 0.5, 0.8]],
    ['south-east', [PX + 1.05, 2.2, 7.5, 5.25], ['west', 'north', 'east'], [0.2, 0.5, 0.8]],
    ['middle-west', [-6.3, -1.95, -2.35, 1.1], ['east', 'north', 'south', 'west'], [0.2, 0.5, 0.8]],
    ['middle-east', [2.9, -1.95, 7.5, 1.1], ['west', 'north', 'south', 'east'], [0.2, 0.5, 0.8]],
    // The north beds' path sides are sampled clear of the big pot at the end of the path.
    ['north-west', [-6.3, -5.35, PX - 1.05, -3.05], ['east', 'south', 'west'], [0.2, 0.5, 0.8]],
    ['north-east', [PX + 1.05, -5.35, 7.5, -3.05], ['west', 'south', 'east'], [0.2, 0.5, 0.8]],
  ];
  const gap = 0.55;
  for (const [name, [x0, z0, x1, z1], sides, fractions] of beds) {
    for (const side of sides) {
      const pathSide = (side === 'east' && x1 < PX) || (side === 'west' && x0 > PX);
      const alongs = name.startsWith('north') && pathSide ? [-3.3, -3.6]
        : fractions.map(f => side === 'west' || side === 'east' ? z0 + (z1 - z0) * f : x0 + (x1 - x0) * f);
      for (const along of alongs) {
        let from: [number, number], to: [number, number], outside: (p: [number, number]) => number;
        if (side === 'west') { from = [x0 - gap, along]; to = [x0 + 1.6, along]; outside = p => x0 - p[0]; }
        else if (side === 'east') { from = [x1 + gap, along]; to = [x1 - 1.6, along]; outside = p => p[0] - x1; }
        else if (side === 'north') { from = [along, z0 - gap]; to = [along, z0 + 1.6]; outside = p => z0 - p[1]; }
        else { from = [along, z1 + gap]; to = [along, z1 - 1.6]; outside = p => p[1] - z1; }
        const { at, climbed } = walk(from, to);
        // Stopped at the curb: not inside it, not on top of it, and not hung up short of it.
        if (outside(at) < R - 0.05 || outside(at) > R + 0.1 || climbed > 0.1) {
          failures.push(`${name} bed from the ${side} at ${along.toFixed(2)}: stopped ${outside(at).toFixed(2)} m out, climbed ${climbed.toFixed(2)} m`);
        }
      }
    }
  }
  // The lily pool and the fountain in it, from the path, both cross aisles and the diagonals.
  const pool: [number, number] = [PX, -0.42], RIM = 1.45;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4, start = RIM + 0.6;
    const from: [number, number] = [pool[0] + start * Math.cos(a), pool[1] + start * Math.sin(a)];
    const { at, climbed } = walk(from, pool);
    const d = Math.hypot(at[0] - pool[0], at[1] - pool[1]);
    // Kept off the rim (the player's centre never crosses its outer edge) and not hung up short of it.
    if (d < RIM || d > RIM + R + 0.1 || climbed > 0.1) {
      failures.push(`pool from ${(k * 45)} deg: stopped ${d.toFixed(2)} m from the fountain, climbed ${climbed.toFixed(2)} m`);
    }
  }
  // The play-test route: up the path from the porch straight at the fountain.
  const hit = walk([PX, 1.8], [PX, -0.4]);
  if (hit.at[1] < pool[1] + RIM || hit.climbed > 0.1) {
    failures.push(`path to the fountain: reached z ${hit.at[1].toFixed(2)}, climbed ${hit.climbed.toFixed(2)} m`);
  }
  assert.deepEqual(failures, []);
});

test('Durfee Conservatory: the cross aisles stay on the floor past the bed ends', async () => {
  const { SpatialHash } = await import('../src/player/collision');
  const physics = await physicsPromise;
  const base = new SpatialHash(buildings.map(b => b.polygon));
  const durfee = zones.landmarks.find(a => a.id === 'durfee-conservatory')!;
  const [px, pz] = toWorld(durfee, [0.28, 2.0]);
  const deckY = physics.sampleFloor(px, pz, ground(px, pz) + 0.3, 0, ground(px, pz)).y;
  for (const [lz, x0, x1] of [[1.5, 0.28, -6.6], [1.5, 0.28, 7.9], [-2.5, 0.28, -6.6], [-2.5, 0.28, 7.9]] as const) {
    let [x, z] = toWorld(durfee, [x0, lz]);
    const [tx, tz] = toWorld(durfee, [x1, lz]);
    let y = deckY, top = deckY;
    for (let i = 0; i < 120; i++) {
      y = physics.sampleFloor(x, z, y, 0, ground(x, z)).y;
      top = Math.max(top, y);
      [x, z] = physics.move(x, z, y, (tx - x) / (120 - i), (tz - z) / (120 - i), 0.45, base);
    }
    assert.ok(top - deckY < 0.1, `cross aisle at z ${lz} toward x ${x1}: climbed ${(top - deckY).toFixed(2)} m`);
    assert.ok(Math.hypot(tx - x, tz - z) < 0.6, `cross aisle at z ${lz} reaches x ${x1} (stopped ${Math.hypot(tx - x, tz - z).toFixed(2)} m short)`);
  }
});

test('walk, bike, and skate traverse plazas, stairs, hills, restored rails, racks, and zones cleanly', async (t) => {
  const physics = await physicsPromise;
  const { player, keyboard } = makePlayer(t, physics);
  const key = (type: string, code: string) => keyboard.dispatchEvent(Object.assign(new Event(type), { code }));

  // 1. Du Bois east stairs & plaza work in all 3 modes without snagging or spinning on stair crest.
  const dubois = zones.landmarks.find(a => a.id === 'du-bois')!;
  const [dOutX, dOutZ] = toWorld(dubois, [32, -8]);
  const [dInX, dInZ] = toWorld(dubois, [19, -8]);
  const duboisHeading = Math.atan2(dInX - dOutX, dOutZ - dInZ);
  for (const mode of ['walk', 'bike', 'skate'] as const) {
    player.teleport(dOutX, dOutZ, duboisHeading);
    if (mode !== 'walk') {
      player.setRidePreference(mode);
      player.toggleBike();
      assert.equal(player.state.mode, mode);
    }
    key('keydown', 'ShiftLeft');
    walkSteps(keyboard, player, 220);
    key('keyup', 'ShiftLeft');
    assert.ok(Number.isFinite(player.pos.y) && player.pos.y > ground(player.pos.x, player.pos.z) + 0.25,
      `${mode} climbed Du Bois east stairs onto plaza (y=${player.pos.y.toFixed(2)})`);
    assert.notEqual(player.lastTrickCallout?.text, 'LIP AIR!', `${mode} climbing stairs did not trigger bogus LIP AIR 180`);
  }

  // 2. Restored Du Bois benches and Sam Minuteman Statue rails/ledges are registered & grindable.
  const labels = new Set(physics.rails.map(r => r.label));
  assert.ok(labels.has('Du Bois Bench'), 'Du Bois bench ledges restored');
  assert.ok(labels.has('Sam Statue Rail'), 'Sam Statue handrails restored');
  assert.ok(labels.has('Sam Statue Ledge'), 'Sam Statue curved ledges restored');

  const sam = zones.landmarks.find(a => a.id === 'sam-minuteman-statue')!;
  const [slStartX, slStartZ] = toWorld(sam, [-3.95, 1.85]); // walkable bluestone plaza beside western curved fieldstone wall
  const [slAimX, slAimZ] = toWorld(sam, [-4.45, -1.6]);
  player.teleport(slStartX, slStartZ, Math.atan2(slAimX - slStartX, slStartZ - slAimZ));
  player.mountSkateboard();
  key('keydown', 'KeyW');
  for (let i = 0; i < 36; i++) player.update(1 / 60);
  key('keydown', 'Space');
  key('keyup', 'Space');
  let groundSamLedge = false;
  for (let i = 0; i < 40; i++) {
    player.update(1 / 60);
    if (player.grinding && player.lastTrickCallout) { groundSamLedge = true; break; }
  }
  key('keyup', 'KeyW');
  assert.ok(groundSamLedge, 'skater grinds restored Sam Statue ledge cleanly');

  const [dbStartX, dbStartZ] = toWorld(dubois, [21.95, -22]);
  const [dbAimX, dbAimZ] = toWorld(dubois, [21.95, -12]);
  player.teleport(dbStartX, dbStartZ, Math.atan2(dbAimX - dbStartX, dbStartZ - dbAimZ));
  player.mountSkateboard();
  key('keydown', 'KeyW');
  for (let i = 0; i < 45; i++) player.update(1 / 60);
  key('keydown', 'Space');
  key('keyup', 'Space');
  let groundDuBoisBench = false;
  for (let i = 0; i < 40; i++) {
    player.update(1 / 60);
    if (player.grinding && player.lastTrickCallout) { groundDuBoisBench = true; break; }
  }
  key('keyup', 'KeyW');
  assert.ok(groundDuBoisBench, 'skater grinds restored Du Bois plaza bench cleanly');

  // 3. Bombing down Orchard Hill in Skate stays grounded on continuous terrain slopes without micro-bouncing.
  const ohX = 554, ohZ = -246;
  const ohHeading = Math.atan2(0 - ohX, ohZ - (-140));
  player.teleport(ohX, ohZ, ohHeading);
  player.mountSkateboard();
  key('keydown', 'ShiftLeft');
  key('keydown', 'KeyW');
  for (let i = 0; i < 180; i++) {
    player.update(1 / 60);
    assert.ok(Number.isFinite(player.pos.x) && Number.isFinite(player.pos.y) && Number.isFinite(player.pos.z));
    if (i > 45) {
      assert.ok(player.pos.y - ground(player.pos.x, player.pos.z) < 0.08,
        `downhill skate stays glued to smooth slope on frame ${i} (dy=${(player.pos.y - ground(player.pos.x, player.pos.z)).toFixed(3)})`);
    }
  }
  key('keyup', 'KeyW');
  key('keyup', 'ShiftLeft');

  // 4. Sports fields, Pond Ice / Water, and frozen blackout lock vehicle mounting/swapping cleanly.
  const mcguirk = zones.landmarks.find(a => a.id === 'mcguirk-stadium')!;
  player.teleport(0, 0, 0);
  player.mountSkateboard();
  assert.equal(player.state.mode, 'skate');
  player.teleport(mcguirk.x, mcguirk.z, 0);
  assert.equal(player.state.onFootballField, true);
  assert.equal(player.state.mode, 'walk');
  player.toggleBike();
  assert.equal(player.state.mode, 'walk', 'cannot mount bike/skate inside McGuirk football field');

  player.teleport(15, -90, 0); // Deep Campus Pond water/ice (depth ~3.1m)
  assert.ok(player.state.swimming || player.state.onPondIce);
  player.mountSkateboard();
  assert.equal(player.state.mode, 'walk', 'cannot mount skate inside pond water/ice');

  player.teleport(0, 0, 0);
  player.setFrozen(true);
  key('keydown', 'KeyB');
  key('keydown', 'KeyK');
  assert.equal(player.state.mode, 'walk', 'frozen/blackout blocks [B] mount');
  assert.equal(player.state.ridePreference, 'skate', 'frozen/blackout blocks [K] ride swap');
  player.setFrozen(false);

  // 5. Skateboard racks (incl. the UMass Skate Park rack) sit on clear walkable ground; no Bromery rack.
  const data = { buildings, zones, roadsPaths, campus: { metadata: meta, samples } } as unknown as TerrainData;
  const props = createStreetProps(data, ground);
  assert.equal(props.skateRacks.length, 6);
  assert.ok(props.skateRacks.some(r => r.spot === 'UMass Skate Park'), 'Northeast skate park has a rack');
  assert.equal(props.skateRacks.some(r => r.spot.includes('DIY') || r.spot.includes('10-Stair')), false);
  for (const rack of props.skateRacks) {
    assert.ok(physics.canStand(rack.x, rack.z, rack.y, 0.55), `skate rack at ${rack.spot} stands cleanly on clear ground`);
    assert.ok(props.nearbySkateRack(rack.x + 1.0, rack.y, rack.z + 1.0), `nearbySkateRack finds ${rack.spot}`);
  }
  props.dispose();
});
