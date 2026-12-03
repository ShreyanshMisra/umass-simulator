import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { DataTexture, Mesh, PointLight, Raycaster, ShaderMaterial, Vector3 } from 'three';
import type { Point } from '../src/world/geodata';
import type { TerrainData } from '../src/world/load-terrain';
import { createPond } from '../src/world/pond';
import { roadWidth } from '../src/world/terrain-roads';
import { createTerrainSampler } from '../src/world/terrain-sampler';
import { world } from './files';
import { contains } from './geometry';

const json = async (name: string) => JSON.parse(await readFile(join(world, name + '.json'), 'utf8'));
const bytes = await readFile(join(world, 'heightmap.bin'));
const campus = { metadata: await json('heightmap'), samples: Float32Array.from(
  { length: bytes.length / 4 }, (_, i) => bytes.readFloatLE(4 * i)) };
const data: TerrainData = { campus, surroundings: campus, buildings: await json('buildings'),
  roadsPaths: await json('roads-paths'), zones: await json('zones') };
const { getTerrainHeight } = createTerrainSampler(campus.samples, campus.metadata, data.roadsPaths.pond);

test('water faces upward inside the mapped shore and leaves the island dry', () => {
  const pond = createPond(data, getTerrainHeight);
  try {
    const water = pond.group.getObjectByName('Campus Pond water')!;
    const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
    for (let x = -22.25; x < 66; x += 4) {
      for (let z = -228.75; z < 40; z += 4) {
        ray.ray.origin.set(x, 150, z);
        const wet = data.roadsPaths.pond.some(p => contains([x, z], p));
        assert.equal(ray.intersectObject(water).length > 0, wet, `shore or island at ${x}, ${z}`);
      }
    }
  } finally { pond.dispose(); }
});

test('pond quality controls the wave tier and its shore map includes shallow and deep bed samples', () => {
  const pond = createPond(data, getTerrainHeight);
  try {
    const water = pond.group.getObjectByName('Campus Pond water');
    assert.ok(water instanceof Mesh && water.material instanceof ShaderMaterial);
    const uniforms = water.material.uniforms;
    const depth = uniforms.depthMap?.value;
    assert.ok(depth instanceof DataTexture && depth.image.data instanceof Uint8Array);
    assert.ok(depth.image.data.some(value => value < 16));
    assert.ok(depth.image.data.some(value => value > 150));
    pond.setSurfaceQuality(3, true);
    pond.update(12.5, new Vector3());
    assert.equal(uniforms.surfaceDetail?.value, 3);
    assert.equal(uniforms.time?.value, 12.5);
    pond.setSurfaceQuality(0, false);
    assert.equal(uniforms.surfaceDetail?.value, 0);
    assert.equal(uniforms.captured?.value, 0);
  } finally { pond.dispose(); }
});

test('bank fires stand on open ground and pool the two lights nearest the listener', () => {
  const pond = createPond(data, getTerrainHeight);
  const lights: PointLight[] = [];
  pond.group.traverse(object => { if (object instanceof PointLight) lights.push(object); });
  try {
    assert.equal(lights.length, 2);
    assert.equal(pond.fires.length, 4);
    for (const fire of pond.fires) {
      const position: Point = [fire.x, fire.z];
      assert.equal(fire.y, getTerrainHeight(...position));
      for (const shape of [...data.roadsPaths.pond, ...[...data.buildings, ...data.zones.landmarkFootprints].map(b => b.polygon)]) {
        assert.equal(contains(position, shape), false);
      }
      for (const road of data.roadsPaths.roads) {
        const radius = 1.55 + roadWidth(road.kind) / 2;
        for (let i = 1; i < road.points.length; i++) {
          const [ax, az] = road.points[i - 1]!, [bx, bz] = road.points[i]!;
          const dx = bx - ax, dz = bz - az;
          const t = Math.min(1, Math.max(0, ((fire.x - ax) * dx + (fire.z - az) * dz) / (dx*dx + dz*dz || 1)));
          assert.ok(Math.hypot(fire.x - ax - dx*t, fire.z - az - dz*t) > radius);
        }
      }
      pond.update(1, fire);
      assert.equal(lights[0]!.position.x, fire.x);
      assert.equal(lights[0]!.position.z, fire.z);
      assert.ok(lights[0]!.intensity > 0);
    }
  } finally { pond.dispose(); }
});
