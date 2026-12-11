import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { Mesh, type Object3D } from 'three';
import { createBuildPause, yieldToBrowser } from '../src/engine/build-steps';
import type { TerrainData } from '../src/world/load-terrain';
import { createPond } from '../src/world/pond';
import { createStreetProps } from '../src/world/props';
import { createTerrainSampler } from '../src/world/terrain-sampler';
import { world } from './files';

const json = async (name: string) => JSON.parse(await readFile(join(world, name + '.json'), 'utf8'));
const bytes = await readFile(join(world, 'heightmap.bin'));
const campus = { metadata: await json('heightmap'), samples: Float32Array.from(
  { length: bytes.length / 4 }, (_, i) => bytes.readFloatLE(4 * i)) };
const data: TerrainData = { campus, surroundings: campus, buildings: await json('buildings'),
  roadsPaths: await json('roads-paths'), zones: await json('zones') };
const { getTerrainHeight } = createTerrainSampler(campus.samples, campus.metadata, data.roadsPaths.pond);

/** Hash of everything that decides what is drawn: names, transforms, visibility, materials and vertex data. */
function sceneHash(roots: Object3D[]): string {
  const hash = createHash('sha256');
  for (const root of roots) {
    root.updateMatrixWorld(true);
    root.traverse(object => {
      hash.update(`${object.type}|${object.name}|${object.visible}|${object.matrixWorld.elements.join(',')}|`);
      if (!(object instanceof Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      hash.update(materials.map(m => `${m.type}:${m.name}:${(m as { color?: { getHex(): number } }).color?.getHex()}`).join(';'));
      const geometry = object.geometry;
      hash.update(JSON.stringify(geometry.groups));
      const index = geometry.getIndex();
      if (index) hash.update(new Uint8Array(index.array.buffer, index.array.byteOffset, index.array.byteLength));
      for (const [name, attribute] of Object.entries(geometry.attributes)) {
        const array = (attribute as { array: ArrayLike<number> & ArrayBufferView }).array;
        hash.update(name);
        hash.update(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
      }
    });
  }
  return hash.digest('hex');
}

/** The same phases setTerrain runs, in the same order, with `pause` between them (or straight through). */
async function build(pause?: () => Promise<boolean>) {
  const slices: number[] = [];
  let start = performance.now();
  const lap = () => { const now = performance.now(); slices.push(now - start); start = now; };
  const pond = createPond(data, getTerrainHeight);
  lap();
  if (pause && !await pause()) return undefined;
  start = performance.now();
  const props = createStreetProps(data, getTerrainHeight);
  lap();
  const roots = [pond.group, props.group];
  const result = { hash: sceneHash(roots), slices };
  pond.dispose();
  props.dispose();
  return result;
}

test('building with pauses between phases gives the same world as building straight through', async () => {
  const straight = await build();
  const paused = await build(createBuildPause(2, () => false));
  assert.ok(straight && paused);
  assert.match(straight.hash, /^[0-9a-f]{64}$/);
  assert.equal(paused.hash, straight.hash);
  // The browser gets the thread back between phases: no single slice is the whole build.
  const total = paused.slices.reduce((a, b) => a + b, 0);
  assert.equal(paused.slices.length, 2);
  assert.ok(Math.max(...paused.slices) < total, `slices ${paused.slices.join(', ')} ms`);
});

test('each pause hands the thread to work queued by the browser before it, and reports progress', async () => {
  const log: string[] = [];
  const progress: number[] = [];
  const pause = createBuildPause(5, () => false, f => progress.push(f));
  // Stand-ins for the browser's own tasks (a paint, an input event) queued while a phase runs.
  for (let phase = 1; phase <= 4; phase++) {
    log.push(`phase ${phase}`);
    setTimeout(() => log.push(`browser after ${phase}`), 0);
    const browserTask = new MessageChannel();
    browserTask.port1.onmessage = () => { browserTask.port1.close(); log.push(`message after ${phase}`); };
    browserTask.port2.postMessage(undefined);
    assert.equal(await pause(), true);
    // A task queued before the pause has run by the time the build continues.
    assert.ok(log.includes(`message after ${phase}`), log.join(' / '));
  }
  log.push('phase 5');
  assert.deepEqual(progress, [0.2, 0.4, 0.6, 0.8]);
  assert.deepEqual(log.filter(l => l.startsWith('phase')), ['phase 1', 'phase 2', 'phase 3', 'phase 4', 'phase 5']);
});

test('a pause resolves false once the build should stop, so the next phase never runs', async () => {
  let disposed = false;
  const pause = createBuildPause(5, () => disposed);
  assert.equal(await pause(), true);
  const waiting = pause();
  disposed = true; // e.g. the page was torn down while the browser had the thread
  assert.equal(await waiting, false);
  const result = await build(async () => false);
  assert.equal(result, undefined);
});

test('yieldToBrowser resolves on a later task, not in the same one', async () => {
  let resolved = false;
  const pending = yieldToBrowser().then(() => { resolved = true; });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(resolved, false, 'a microtask must not be enough: the browser needs a task boundary to paint');
  await pending;
  assert.equal(resolved, true);
});

test('setTerrain pauses between its five phases and still sets the ready state only at the end', async () => {
  const source = await readFile(new URL('../src/engine/index.ts', import.meta.url), 'utf8');
  const body = source.slice(source.indexOf('async setTerrain('), source.indexOf('    dispose() {'));
  assert.ok(body.length > 1000, 'setTerrain found');
  assert.equal(body.match(/await pause\(\)/g)?.length, 4, 'four pauses: five phases');
  assert.match(body, /createBuildPause\(5,/);
  assert.ok(body.indexOf('building = true') < body.indexOf('await pause()'));
  assert.ok(body.lastIndexOf('building = false') > body.lastIndexOf('await pause()'));
  assert.ok(body.lastIndexOf('perf.markTerrainReady()') > body.lastIndexOf('await pause()'));
  // render() and the postcard shortcut stay idle while building.
  assert.match(source, /if \(!world \|\| !metadata \|\| building\) return;/);
  assert.match(source, /function snapPostcard\(\) \{\n\s+if \(!world \|\| building\) return;/);
  // The boot waits for the whole build before it brings up the light, the ground textures and the title.
  const game = await readFile(new URL('../src/game.ts', import.meta.url), 'utf8');
  assert.match(game, /await engine\.setTerrain\(data, /);
});
