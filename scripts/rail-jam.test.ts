import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { InstancedMesh, PerspectiveCamera, Scene } from 'three';
import { createSoundscape } from '../src/audio';
import { createController } from '../src/player/controller';
import { RailJamRun } from '../src/player/rail-jam';
import { createAvatars } from '../src/presence/avatars';
import {
  BIKE_BIT,
  ICE_BIT,
  POSE_BYTES,
  REACTION_HI_BIT,
  SKIN_IDS,
  SNOW_BITS,
  SNOW_BOARD_BITS,
  SWIM_BIT,
  validAppearance,
} from '../src/presence/protocol.js';
import type { HeightmapMetadata, RoadsPathsData, ZonesData } from '../src/world/geodata';
import type { TerrainData } from '../src/world/load-terrain';
import { RAIL_JAM_COURSE, railJamToLocal } from '../src/player/rail-jam-course';
import { createTerrainSampler } from '../src/world/terrain-sampler';

function asset<T>(name: string): T {
  return JSON.parse(readFileSync(new URL('../public/world/' + name + '.json', import.meta.url), 'utf8'));
}

const zones = asset<ZonesData>('zones');
const roadsPaths = asset<RoadsPathsData>('roads-paths');
const meta = asset<HeightmapMetadata>('heightmap');
const bin = readFileSync(new URL('../public/world/heightmap.bin', import.meta.url));
const samples = Float32Array.from({ length: bin.length / 4 }, (_, i) => bin.readFloatLE(i * 4));
const ground = createTerrainSampler(samples, meta, roadsPaths.pond).getTerrainHeight;

test('RailJamRun completes drop-in -> in-run -> big-air trick -> landing -> grind -> arch finish for ski and snowboard', () => {
  for (const equip of ['ski', 'snowboard'] as const) {
    const run = new RailJamRun();
    run.start(equip, ground);
    assert.equal(run.active, true);
    assert.equal(run.currentPhase, 'drop-in');

    const phasesSeen = new Set<string>([run.currentPhase]);
    let threwAirTrick = false;
    let summary = '';
    const dt = 1 / 60;
    for (let i = 0; i < 600; i++) {
      const res = run.step(dt);
      phasesSeen.add(res.phase);
      if (res.phase === 'big-air' && !threwAirTrick) {
        const trick = run.triggerJump();
        assert.ok(trick && trick.endsWith('!'), 'mid-air jump throws aerial trick');
        threwAirTrick = true;
      }
      if (res.finishedJustNow) {
        summary = res.summaryToast ?? '';
        break;
      }
    }

    for (const p of ['drop-in', 'in-run', 'big-air', 'landing', 'grind', 'run-out', 'finished']) {
      assert.ok(phasesSeen.has(p), `${equip} run visited phase ${p}`);
    }
    assert.equal(run.active, false);
    assert.ok(summary.includes('STOMPED IT!'), `expected stomped summary toast, got "${summary}"`);
  }
});

test('controller executes Southwest Rail Jam run with Space mid-air flip and returns cleanly to walk mode', (t) => {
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
    zones,
    roadsPaths,
    campus: { metadata: meta },
  } as unknown as TerrainData;
  const audio = createSoundscape();
  const camera = new PerspectiveCamera(58, 1, 0.5, 1000);
  const player = createController(new EventTarget() as HTMLCanvasElement, camera, data, ground, audio);
  const key = (type: string, code: string) => keyboard.dispatchEvent(Object.assign(new Event(type), { code }));

  try {
    let finishedSummary = '';
    player.startRailJam('snowboard', toast => { finishedSummary = toast; });
    assert.equal(player.railJamActive, true);
    assert.equal(player.snowRig, 'snowboard');

    let jumped = false;
    let peaked = false;
    for (let i = 0; i < 600; i++) {
      player.update(1 / 60);
      const [, lz] = railJamToLocal(player.pos.x, player.pos.z);
      if (!jumped && player.pos.y > ground(RAIL_JAM_COURSE.anchorX, RAIL_JAM_COURSE.anchorZ) + 4.0 && lz > -5) {
        key('keydown', 'Space');
        key('keyup', 'Space');
        jumped = true;
      }
      if (player.pos.y > ground(RAIL_JAM_COURSE.anchorX, RAIL_JAM_COURSE.anchorZ) + 4.4) peaked = true;
      if (finishedSummary) break;
    }

    assert.ok(peaked, 'climbed high over Southwest Beach big-air gap');
    assert.ok(finishedSummary.includes('STOMPED IT!'), 'arch finish fired celebration toast');
    assert.equal(player.railJamActive, false);
    assert.equal(player.snowRig, 'snowboard', 'stays on snowboard right after finishing arch');
    assert.equal(player.state.mode, 'walk');
    const [, endZ] = railJamToLocal(player.pos.x, player.pos.z);
    assert.ok(endZ >= RAIL_JAM_COURSE.finishZ - 0.1, 'exited into finish corral');

    // Keeps moving slowly forward on the snowboard during the 5-second post-run glide.
    for (let i = 0; i < 120; i++) player.update(1 / 60);
    assert.equal(player.snowRig, 'snowboard', 'still on snowboard 2 s after finish');
    const [, midGlideZ] = railJamToLocal(player.pos.x, player.pos.z);
    assert.ok(midGlideZ > endZ + 1.5, `kept moving slowly past arch (z=${midGlideZ.toFixed(1)} vs ${endZ.toFixed(1)})`);

    // After 5 seconds total (~3.2 s more), dismounts cleanly back to walking.
    for (let i = 0; i < 200; i++) player.update(1 / 60);
    assert.equal(player.snowRig, undefined, 'snowboard comes off after 5 s');
    assert.equal(player.state.mode, 'walk');
  } finally {
    player.dispose();
    audio.dispose();
  }
});

test('SNOW_BITS and quality-gated remote Rail Jam avatars pack cleanly into 9-byte poses', () => {
  assert.equal(POSE_BYTES, 9);
  assert.equal(SNOW_BITS, BIKE_BIT | SWIM_BIT);
  assert.equal(SNOW_BOARD_BITS, BIKE_BIT | SWIM_BIT | ICE_BIT);
  for (let i = 0; i < SKIN_IDS.length; i++) {
    assert.equal(validAppearance((i << 1) | SNOW_BITS | REACTION_HI_BIT), true);
    assert.equal(validAppearance((i << 1) | SNOW_BOARD_BITS | REACTION_HI_BIT), true);
  }

  const scene = new Scene();
  const avatars = createAvatars(scene);
  try {
    // High/Medium preset renders detailed full remote skier + snow spray.
    avatars.begin();
    avatars.add({
      x: RAIL_JAM_COURSE.anchorX, y: 18, z: RAIL_JAM_COURSE.anchorZ,
      heading: Math.PI, phase: 1.0, bike: false, snowRig: 'ski', character: 'sam', seated: false,
    }, 2, true, 1.0);
    avatars.end();
    const remoteSkier = scene.getObjectByName('Remote player 2')!;
    assert.ok(remoteSkier, 'detailed mode creates remote skier rig');
    assert.ok((remoteSkier.children[3] as InstancedMesh).count > 0);

    // Low preset hides detailed rig and keeps lightweight InstancedMesh batching without heavy FX.
    avatars.begin();
    avatars.add({
      x: RAIL_JAM_COURSE.anchorX, y: 18, z: RAIL_JAM_COURSE.anchorZ,
      heading: Math.PI, phase: 1.0, bike: false, snowRig: 'snowboard', character: 'sam', seated: false,
    }, 3, false, 1.0);
    avatars.end();
    assert.equal(scene.getObjectByName('Remote player 3'), undefined, 'low preset skips heavy remote Rail Jam rig');
  } finally {
    avatars.dispose();
  }
});
