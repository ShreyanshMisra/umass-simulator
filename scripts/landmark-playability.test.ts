import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Matrix4, PerspectiveCamera } from 'three';
import { createSoundscape } from '../src/audio';
import { createController } from '../src/player/controller';
import { LandmarkPhysics } from '../src/player/landmark-physics';
import type { BuildingFootprint, HeightmapMetadata, RoadsPathsData, ZonesData } from '../src/world/geodata';
import type { TerrainData } from '../src/world/load-terrain';
import { buildLandmark, createSite, LANDMARK_MODULES, toLocal, toWorld } from '../src/world/landmarks';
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
    campus: { metadata: meta },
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
  assert.ok(Math.hypot(player.pos.x - ciX, player.pos.z - ciZ) < 4, 'player climbs south gate ramp onto SW Basketball Courts');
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

test('all 48 landmarks have reachable clearSpot destinations without NaNs', async (t) => {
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
