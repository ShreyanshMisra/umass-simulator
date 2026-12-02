import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { Mesh, type BufferGeometry } from 'three';
import { createTerrainSystem } from '../src/world/terrain';
import { createSurroundings } from '../src/world/surroundings';
import type { HeightmapMetadata, RoadsPathsData } from '../src/world/geodata';
import { SURFACE_BIAS } from '../src/world/terrain-roads';
import { createTerrainSampler } from '../src/world/terrain-sampler';
import { world } from './files';
import { project } from './geography';
import { contains } from './geometry';

const metadata: HeightmapMetadata = {
  bounds: { north: 1, south: 0, east: 1, west: 0 },
  origin: { lat: 0, lon: 0 },
  width: 4, height: 3, xMin: -30, zMin: 20, stepX: 10, stepZ: 25,
  baseElevationM: 100, format: 'float32-le-north-to-south', source: 'synthetic test grid',
};

function near(actual: number, expected: number, tolerance = 1e-8): void {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`);
}

function planeSamples(meta: HeightmapMetadata, slopeX: number, slopeZ: number): Float32Array {
  return Float32Array.from({ length: meta.width * meta.height }, (_, i) =>
    40 + slopeX * (i % meta.width) * meta.stepX + slopeZ * Math.floor(i / meta.width) * meta.stepZ);
}

test('runtime bilinear heights stay continuous across every interior cell boundary', () => {
  const sampler = createTerrainSampler(new Float32Array([2, 8, 5, 12, 7, 19, 3, 10, 4, 9, 16, 1]), metadata);
  const epsilon = 1e-7;
  for (let col = 1; col < metadata.width - 1; col++) {
    const x = metadata.xMin + col * metadata.stepX;
    for (const row of [0.2, 0.8, 1.3, 1.9]) {
      const z = metadata.zMin + row * metadata.stepZ;
      const height = sampler.getTerrainHeight(x, z);
      near(sampler.getTerrainHeight(x - epsilon, z), height, 1e-6);
      near(sampler.getTerrainHeight(x + epsilon, z), height, 1e-6);
    }
  }
  for (const col of [0.2, 0.8, 1.3, 2.7]) {
    const x = metadata.xMin + col * metadata.stepX;
    const z = metadata.zMin + metadata.stepZ;
    near(sampler.getTerrainHeight(x, z - epsilon), sampler.getTerrainHeight(x, z), 1e-6);
    near(sampler.getTerrainHeight(x, z + epsilon), sampler.getTerrainHeight(x, z), 1e-6);
  }
  // This interior value distinguishes bilinear interpolation from nearest-neighbour sampling.
  near(sampler.getTerrainHeight(-25, 32.5), 9);
});

test('runtime heights clamp each map corner and preserve interpolation along edges', () => {
  const sampler = createTerrainSampler(new Float32Array([2, 8, 5, 12, 7, 19, 3, 10, 4, 9, 16, 1]), metadata);
  for (const [x, z, expected] of [[-1e6, -1e6, 2], [1e6, -1e6, 12], [-1e6, 1e6, 4], [1e6, 1e6, 1]]) {
    assert.equal(sampler.getTerrainHeight(x!, z!), expected);
  }
  near(sampler.getTerrainHeight(-1e6, 32.5), 4.5);
  near(sampler.getTerrainHeight(-25, 1e6), 6.5);
});

test('runtime normals use +Y up and metre-scaled east/south slopes at interior and map edges', () => {
  for (const [slopeX, slopeZ] of [[0, 0], [0.5, 0], [0, -0.25], [0.5, -0.25]]) {
    const sampler = createTerrainSampler(planeSamples(metadata, slopeX!, slopeZ!), metadata);
    const length = Math.hypot(slopeX!, 1, slopeZ!);
    for (const [x, z] of [[-25, 32], [-30, 20], [0, 20], [-30, 70], [0, 70], [-30, 45], [-15, 70], [-1e6, -1e6], [1e6, 1e6]]) {
      const normal = sampler.getTerrainNormal(x!, z!);
      near(normal.x, -slopeX! / length);
      near(normal.y, 1 / length);
      near(normal.z, -slopeZ! / length);
      near(Math.hypot(normal.x, normal.y, normal.z), 1);
      assert.ok(normal.y > 0);
    }
  }
});

const realMeta: HeightmapMetadata = JSON.parse(await readFile(join(world, 'heightmap.json'), 'utf8'));
const bytes = await readFile(join(world, 'heightmap.bin'));
const realSamples = Float32Array.from({ length: bytes.length / 4 }, (_, i) => bytes.readFloatLE(i * 4));
const { pond }: RoadsPathsData = JSON.parse(await readFile(join(world, 'roads-paths.json'), 'utf8'));

test('public runtime sampler preserves the baked Orchard Hill climb above Campus Pond', () => {
  const sampler = createTerrainSampler(realSamples, realMeta, pond);
  const pondHeight = sampler.getTerrainHeight(...project(-72.5264, 42.3897));
  const orchardHillHeight = sampler.getTerrainHeight(...project(-72.51883, 42.39227));
  assert.ok(orchardHillHeight - pondHeight > 35, `Orchard Hill ${orchardHillHeight}, pond ${pondHeight}`);
  assert.ok(Number.isFinite(pondHeight));
});

test('pond depression keeps island holes intact and joins the surrounding height surface continuously', () => {
  const meta = { ...metadata, width: 9, height: 9 };
  const samples = new Float32Array(meta.width * meta.height).fill(40);
  const shoreline: RoadsPathsData['pond'] = [[
    [[-25, 30], [45, 30], [45, 190], [-25, 190]],
    [[-5, 90], [15, 90], [15, 130], [-5, 130]],
  ]];
  const dry = createTerrainSampler(samples, meta);
  const wet = createTerrainSampler(samples, meta, shoreline);
  assert.ok(wet.getTerrainHeight(-10, 70) < dry.getTerrainHeight(-10, 70));
  assert.equal(wet.getTerrainHeight(0, 120), dry.getTerrainHeight(0, 120)); // Island grid vertex.
  assert.equal(wet.getTerrainHeight(-30, 20), 40); // Outside the pond.
  for (const [x, z] of [[-10, 70], [0, 120], [-25, 70], [-5, 120]]) {
    const height = wet.getTerrainHeight(x!, z!);
    near(wet.getTerrainHeight(x! - 1e-7, z!), height, 1e-6);
    near(wet.getTerrainHeight(x! + 1e-7, z!), height, 1e-6);
  }
  assert.ok(samples.every(value => value === 40), 'pond shaping must not mutate the source DEM');
});


test('real Campus Pond basin is recessed while its baked island vertices retain their elevation', () => {
  const sampler = createTerrainSampler(realSamples, realMeta, pond);
  let islandVertices = 0;
  let recessedVertices = 0;
  for (let row = 0; row < realMeta.height; row++) {
    for (let col = 0; col < realMeta.width; col++) {
      const x = realMeta.xMin + col * realMeta.stepX;
      const z = realMeta.zMin + row * realMeta.stepZ;
      const raw = realSamples[row * realMeta.width + col]!;
      const height = sampler.getTerrainHeight(x, z);
      if (pond.some(polygon => polygon.slice(1).some(ring => contains([x, z], [ring])))) {
        near(height, raw, 1e-6);
        islandVertices++;
      } else if (pond.some(polygon => contains([x, z], polygon)) && height < raw - 1e-4) {
        recessedVertices++;
      }
    }
  }
  assert.ok(islandVertices > 0, 'the real island includes sampled DEM vertices');
  assert.ok(recessedVertices > 0, 'the real shoreline produces a recessed pond bed');
});


type Vertex = [number, number, number];
type Triangle = [Vertex, Vertex, Vertex];
function triangles(geometry: BufferGeometry): Triangle[] {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const result: Triangle[] = [];
  for (let i = 0; i < (index?.count ?? position.count); i += 3) {
    const points: Vertex[] = [];
    for (let j = 0; j < 3; j++) {
      const vertex = index ? index.getX(i + j) : i + j;
      points.push([position.getX(vertex), position.getY(vertex), position.getZ(vertex)]);
    }
    result.push(points as Triangle);
  }
  return result;
}

function planeHeight(triangle: Triangle, x: number, z: number): number | undefined {
  const [a, b, c] = triangle;
  const area = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
  if (Math.abs(area) < 1e-10) return;
  const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / area;
  const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / area;
  if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) return;
  return u * a[1] + v * b[1] + (1 - u - v) * c[1];
}

test('road ribbons layer surface vertical bias cleanly at unlike-surface crossings', () => {
  const meta = { ...metadata, width: 4, height: 4, xMin: 0, zMin: 0, stepX: 10, stepZ: 10 };
  const samples = new Float32Array([0, 80, 0, 60, 70, 0, 90, 0, 0, 100, 0, 70, 60, 0, 80, 0]);
  const roads: RoadsPathsData['roads'] = [
    { id: 'asphalt', kind: 'residential', surface: 'asphalt', points: [[1, 1], [29, 29]] },
    { id: 'brick', kind: 'footway', surface: 'bricks', points: [[1, 29], [29, 1]] },
    { id: 'concrete', kind: 'footway', surface: 'concrete', points: [[1, 15], [29, 15]] },
    { id: 'dirt', kind: 'path', surface: 'dirt', points: [[15, 1], [15, 29]] },
  ];
  const terrain = createTerrainSystem(samples, meta, { roads, pond: [] });
  try {
    const meshes = terrain.object.children.filter((object): object is Mesh => object instanceof Mesh);
    const ground = meshes.find(mesh => mesh.name === 'Campus terrain');
    assert.ok(ground);
    const groundFaces = triangles(ground.geometry);
    const paths = meshes.filter(mesh => mesh !== ground);
    assert.equal(paths.length, 4, 'each surface has one batch');
    assert.equal(new Set(paths.map(mesh => mesh.renderOrder)).size, 4, 'surface crossings have stable distinct priorities');
    const crossingSurfaces = new Set<string>();
    for (const path of paths) {
      const surface = path.name.replace('Paths - ', '') as keyof typeof SURFACE_BIAS;
      const expectedBias = SURFACE_BIAS[surface];
      const faces = triangles(path.geometry);
      assert.ok(faces.length > 0);
      for (const face of faces) {
        const x = face.reduce((sum, p) => sum + p[0], 0) / 3;
        const y = face.reduce((sum, p) => sum + p[1], 0) / 3;
        const z = face.reduce((sum, p) => sum + p[2], 0) / 3;
        const groundY = groundFaces.map(triangle => planeHeight(triangle, x, z)).find(value => value !== undefined);
        assert.notEqual(groundY, undefined, 'road triangle must stay over the playable ground');
        near(y - groundY!, expectedBias, 2e-5);
        if (Math.hypot(x - 15, z - 15) < 6) crossingSurfaces.add(path.name);
      }
    }
    assert.equal(crossingSurfaces.size, 4, 'the clearance checks exercise every surface at the shared crossing');
  } finally {
    terrain.dispose();
  }
});


function clippedAreaInsideCore(face: Triangle, xMax: number, zMax: number): number {
  let polygon = face.map(([x, , z]) => [x, z]);
  for (const [axis, bound, sign] of [[0, 0, 1], [0, xMax, -1], [1, 0, 1], [1, zMax, -1]]) {
    const output: number[][] = [];
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i]!, b = polygon[(i + 1) % polygon.length]!;
      const da = (a[axis!]! - bound!) * sign!, db = (b[axis!]! - bound!) * sign!;
      if (da >= 0) output.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        const t = da / (da - db);
        output.push([a[0]! + (b[0]! - a[0]!) * t, a[1]! + (b[1]! - a[1]!) * t]);
      }
    }
    polygon = output;
  }
  return Math.abs(polygon.reduce((sum, p, i) => {
    const q = polygon[(i + 1) % polygon.length]!;
    return sum + p[0]! * q[1]! - p[1]! * q[0]!;
  }, 0)) / 2;
}

test('scenery ring shares every dense core edge and fills only the surrounding area with upward faces', () => {
  const coreMeta = { ...metadata, width: 21, height: 31, xMin: 0, zMin: 0, stepX: 3, stepZ: 3 };
  const coarseMeta = { ...metadata, width: 7, height: 8, xMin: -60, zMin: -60, stepX: 30, stepZ: 30 };
  const coreSamples = Float32Array.from({ length: coreMeta.width * coreMeta.height }, (_, i) =>
    10 + (i % 2) * 40 + Math.floor(i / coreMeta.width) % 3 * 15);
  const coarseSamples = planeSamples(coarseMeta, 0.1, -0.2);
  const core = createTerrainSystem(coreSamples, coreMeta, { roads: [], pond: [] });
  const ring = createSurroundings(coarseSamples, coarseMeta, coreMeta, core.sampler);
  try {
    const geometry = ring.geometry;
    for (const attribute of Object.values(geometry.attributes)) {
      assert.ok(Array.from(attribute.array).every(Number.isFinite));
    }
    const position = geometry.getAttribute('position'), index = geometry.getIndex()!;
    const edges = new Map<string, number>();
    const edgeKey = (a: number, b: number) => a < b ? `${a}:${b}` : `${b}:${a}`;
    let area = 0;
    for (let i = 0; i < index.count; i += 3) {
      const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      for (let j = 0; j < 3; j++) {
        const a = ids[j]!, b = ids[(j + 1) % 3]!;
        assert.ok(a >= 0 && a < position.count && b >= 0 && b < position.count);
        const key = edgeKey(a, b);
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    for (const face of triangles(geometry)) {
      const [a, b, c] = face;
      const upArea = ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])) / 2;
      assert.ok(upArea > 0, 'every ring face has positive area and +Y winding');
      area += upArea;
      near(clippedAreaInsideCore(face, 60, 90), 0, 1e-7);
    }
    near(area, 180 * 210 - 60 * 90, 1e-6);
    const ground = core.object.children.find(object => object instanceof Mesh && object.name === 'Campus terrain') as Mesh;
    const shared = new Map<number, number>();
    for (let row = 0; row < coreMeta.height; row++) {
      for (let col = 0; col < coreMeta.width; col++) {
        if (row !== 0 && row !== coreMeta.height - 1 && col !== 0 && col !== coreMeta.width - 1) continue;
        const node = row * coreMeta.width + col;
        let match = -1;
        for (let v = 0; v < position.count; v++) {
          if (position.getX(v) === col * 3 && position.getZ(v) === row * 3) {
            assert.equal(match, -1, 'shared corner/edge positions are unique');
            match = v;
          }
        }
        assert.ok(match >= 0, `missing dense core edge node ${col},${row}`);
        shared.set(node, match);
        for (const name of ['position', 'normal', 'color']) {
          const actual = geometry.getAttribute(name), expected = ground.geometry.getAttribute(name);
          for (let component = 0; component < 3; component++) {
            near(actual.array[match * 3 + component]!, expected.array[node * 3 + component]!, 1e-7);
          }
        }
      }
    }
    const requireOpeningEdge = (a: number, b: number) => assert.equal(edges.get(edgeKey(shared.get(a)!, shared.get(b)!)), 1);
    for (let col = 1; col < coreMeta.width; col++) {
      requireOpeningEdge(col - 1, col);
      requireOpeningEdge((coreMeta.height - 1) * coreMeta.width + col - 1, (coreMeta.height - 1) * coreMeta.width + col);
    }
    for (let row = 1; row < coreMeta.height; row++) {
      requireOpeningEdge((row - 1) * coreMeta.width, row * coreMeta.width);
      requireOpeningEdge(row * coreMeta.width - 1, (row + 1) * coreMeta.width - 1);
    }
    for (const [key, uses] of edges) {
      assert.ok(uses === 1 || uses === 2, 'ring has no nonmanifold edges');
      if (uses !== 1) continue;
      const [a, b] = key.split(':').map(Number);
      const ax = position.getX(a!), az = position.getZ(a!), bx = position.getX(b!), bz = position.getZ(b!);
      const onSide = (value: number, lo: number, hi: number, av: number, bv: number) =>
        av === value && bv === value && Math.min(lo, hi) <= Math.min(az, bz) && Math.max(az, bz) <= Math.max(lo, hi);
      const outer = (ax === bx && (ax === -60 || ax === 120)) || (az === bz && (az === -60 || az === 150));
      const inner = onSide(0, 0, 90, ax, bx) || onSide(60, 0, 90, ax, bx) ||
        (az === bz && (az === 0 || az === 90) && Math.min(ax, bx) >= 0 && Math.max(ax, bx) <= 60);
      assert.ok(outer || inner, 'only the core opening and outer perimeter may have exposed edges');
    }
  } finally {
    core.dispose();
    ring.geometry.dispose();
    ring.material.dispose();
  }
});
