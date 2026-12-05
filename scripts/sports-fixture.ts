import type test from 'node:test';
import { PerspectiveCamera } from 'three';
import type { LiveSports } from '../src/presence/live-sports';
import { COURT_ID } from '../src/world/landmarks/basketball-layout';
import { readFileSync } from 'node:fs';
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
export const zones = asset<ZonesData>('zones');
const roadsPaths = asset<RoadsPathsData>('roads-paths');
const meta = asset<HeightmapMetadata>('heightmap');
const bin = readFileSync(new URL('../public/world/heightmap.bin', import.meta.url));
const samples = Float32Array.from({ length: bin.length / 4 }, (_, i) => bin.readFloatLE(i * 4));
const sampler = createTerrainSampler(samples, meta, roadsPaths.pond);
export const ground = sampler.getTerrainHeight;

export function makeSetup(t: test.TestContext, surface = ground, live?: LiveSports) {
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
  const sports = createSportsInteractions(player, canvas, surface, audio, () => false, mcguirk, undefined, undefined, undefined, court, undefined, () => live);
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
