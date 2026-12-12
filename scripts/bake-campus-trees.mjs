import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { ATLAS_TILE, ATLAS_GUTTER, ATLAS_WIDTH, ATLAS_HEIGHT, bakeBotanicalAtlas, bakeFoliageAtlas } from './campus-foliage-atlas.mjs';
import { Box3, Color, Vector3 } from 'three';

// EZ-Tree 1.1 eagerly creates browser textures. The bake uses the source PNGs
// directly and only needs the procedural geometry from Tree.generate().
globalThis.document = {
  createElementNS() {
    return { addEventListener() {}, removeEventListener() {} };
  },
};
const { Tree, TreePreset } = await import('@dgreenheck/ez-tree');
delete globalThis.document;

const require = createRequire(import.meta.url);
const assetsDir = join(dirname(require.resolve('@dgreenheck/ez-tree')), '../src/lib/assets');
const configs = [
  { species: 'sugarMaple', preset: 'Ash Medium', bark: '#65574b', height: 15, width: 1.24, count: 16, size: 3.7, start1: 0.42, atlasColumn: 0 },
  { species: 'redOak', preset: 'Oak Medium', bark: '#594a40', height: 16, width: 1.18, count: 18, size: 3.6, start1: 0.45, atlasColumn: 1 },
  { species: 'goldenBirch', preset: 'Aspen Medium', bark: '#ded6c6', height: 13.5, width: 1.45, count: 16, size: 3.5, start1: 0.36, atlasColumn: 2 },
  { species: 'pine', preset: 'Pine Medium', bark: '#5d4d3a', height: 17, width: 0.92, count: 24, size: 3.8, start1: 0.18, atlasColumn: 3 },
  { species: 'cherryBlossom', preset: 'Oak Small', bark: '#3d2824', height: 7.4, width: 1.32, count: 22, size: 3.4, start1: 0.34, atlasColumn: 2 },
];
const tile = ATLAS_TILE, gutter = ATLAS_GUTTER, atlasWidth = ATLAS_WIDTH, atlasHeight = ATLAS_HEIGHT;
const colors = new Color();
const bounds = new Box3();
const models = {};
const distantModels = {};
const white = new Color(1, 1, 1);
const adjustedNormal = new Vector3();
function pack({ positions, normals, uv, shades, indices, branchVertexCount }) {
  return {
    positions: Int16Array.from(positions, value => Math.round(value * 512)),
    normals: Int8Array.from(normals, value => Math.max(-127, Math.min(127, Math.round(value * 127)))),
    uv: Uint16Array.from(uv, value => Math.max(0, Math.min(65535, Math.round(value * 65535)))),
    shades: Uint8Array.from(shades, value => Math.max(0, Math.min(255, Math.round(value * 255)))),
    indices: Uint16Array.from(indices),
    branchVertexCount,
  };
}

// campus-trees.bin, read by src/world/foliage/tree-models.ts: u32 LE header length, JSON header, then each array
// 4-byte aligned. The header gives every array as [byteOffset from the data start, length]. 16-bit arrays are written
// as two byte planes (low bytes, then high bytes): that compresses about a third better than interleaved words.
function bytesOf(values) {
  if (values.BYTES_PER_ELEMENT === 1) return Buffer.from(values.buffer, values.byteOffset, values.byteLength);
  const planes = Buffer.alloc(values.length * 2);
  values.forEach((value, i) => { planes[i] = value & 255; planes[values.length + i] = (value >> 8) & 255; });
  return planes;
}

function treeModelsBinary(sets) {
  const header = { version: 1 }, parts = [];
  let offset = 0;
  for (const [set, models] of Object.entries(sets)) {
    header[set] = {};
    for (const [species, model] of Object.entries(models)) {
      const entry = header[set][species] = { branchVertexCount: model.branchVertexCount };
      for (const key of ['positions', 'normals', 'uv', 'shades', 'indices']) {
        const bytes = bytesOf(model[key]);
        entry[key] = [offset, model[key].length];
        const padded = (bytes.length + 3) & ~3;
        parts.push(bytes, Buffer.alloc(padded - bytes.length));
        offset += padded;
      }
    }
  }
  const json = Buffer.from(JSON.stringify(header));
  const head = Buffer.alloc(((4 + json.length + 3) & ~3) - json.length);
  head.writeUInt32LE(json.length, 0);
  return Buffer.concat([head.subarray(0, 4), json, head.subarray(4), ...parts]);
}

const atlasU = (column, u) => (column * tile + gutter + u * (tile - 2 * gutter)) / atlasWidth;
const atlasV = (row, v) => 1 - ((row + 1) * tile - gutter - v * (tile - 2 * gutter)) / atlasHeight;

function distantTree(model, column, pine) {
  // Keep the bottom of the generated trunk and the main boughs. Each cell
  // of the detailed canopy contributes a pair of intersecting leaf cards.
  const indices = [];
  const positions = [], normals = [], uv = [], shades = [];
  function addTube(vertex, rings, sides, stride) {
    const offset = positions.length / 3;
    for (const ring of rings) for (const side of sides) {
      const source = vertex + ring * stride + side;
      positions.push(...model.positions.slice(source * 3, source * 3 + 3));
      normals.push(...model.normals.slice(source * 3, source * 3 + 3));
      uv.push(...model.uv.slice(source * 2, source * 2 + 2));
      shades.push(...model.shades.slice(source * 3, source * 3 + 3));
    }
    for (let y = 0; y < rings.length - 1; y++) for (let x = 0; x < sides.length; x++) {
      const a = offset + y * sides.length + x;
      const b = offset + y * sides.length + (x + 1) % sides.length;
      indices.push(a, a + sides.length, b, b, a + sides.length, b + sides.length);
    }
  }
  addTube(0, [0, 2, 4, 6, 8], [0, 2, 4, 6], 8);
  for (let i = 0; i < 3; i++) addTube(72 + 20 * i, [0, 2, 3], [0, 1, 3], 5);
  const branchVertexCount = positions.length / 3;
  const cell = pine ? 4.0 : 4.5;
  const clusters = new Map();
  const point = new Vector3();
  for (let i = model.branchVertexCount; i < model.positions.length / 3; i += 4) {
    point.set(0, 0, 0);
    for (let j = 0; j < 4; j++) {
      const offset = 3 * (i + j);
      point.x += model.positions[offset];
      point.y += model.positions[offset + 1];
      point.z += model.positions[offset + 2];
    }
    point.multiplyScalar(0.25);
    const key = [point.x, point.y, point.z].map(axis => Math.floor(axis / cell)).join(',');
    const cluster = clusters.get(key) ?? { center: new Vector3(), count: 0 };
    cluster.center.add(point);
    cluster.count++;
    clusters.set(key, cluster);
  }
  const selected = [...clusters.values()].sort((a, b) => b.count - a.count).slice(0, 32);
  let minY = Infinity, maxY = -Infinity;
  for (const cluster of selected) {
    const cy = cluster.center.y / cluster.count;
    if (cy < minY) minY = cy;
    if (cy > maxY) maxY = cy;
  }
  const spanY = Math.max(1, maxY - minY);
  for (const [i, cluster] of selected.entries()) {
    const c = cluster.center.divideScalar(cluster.count);
    const radius = (pine ? 1.48 : 1.72) + Math.min(0.95, Math.sqrt(cluster.count) * 0.16);
    const hNorm = Math.max(0, Math.min(1, (c.y - minY) / spanY));
    const rDist = Math.hypot(c.x, c.z) / (pine ? 4.2 : 6.2);
    const crownAO = Math.min(1.06, 0.56 + 0.24 * Math.min(1.0, rDist) + 0.26 * hNorm);
    for (let k = 0; k < 2; k++) {
      const angle = i * 2.39996 + k * Math.PI / 2;
      const u = new Vector3(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(radius);
      const v = new Vector3(-Math.sin(angle) * 0.42, 0.85, Math.cos(angle) * 0.42).multiplyScalar(radius);
      if (k === 1) v.set(-Math.sin(angle) * 0.64, 0.74, Math.cos(angle) * 0.64).multiplyScalar(radius);
      const offset = positions.length / 3;
      for (const [side, height] of [[-1,-1], [1,-1], [1,1], [-1,1]]) {
        point.copy(c).addScaledVector(u, side).addScaledVector(v, height);
        positions.push(point.x, point.y, point.z);
        const surface = new Vector3().crossVectors(u, v).normalize().lerp(new Vector3(0, 1, 0), .30).normalize();
        normals.push(surface.x, surface.y, surface.z);
        uv.push(atlasU(column, (side + 1) / 2), atlasV(1, (height + 1) / 2));
        const tint = crownAO * (0.86 + 0.16 * Math.sin(i * 3.31 + c.y) ** 2 + height * 0.06);
        shades.push(tint, tint, tint);
      }
      indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
    }
  }
  return pack({ positions, normals, uv, shades, indices, branchVertexCount });
}

// Lift the middle of each close-up spray slightly. The triangulated surface
// provides curved normals and breaks up the flat silhouette of the original card.
function bendCanopy(model, trunkIndexCount) {
  const { positions, normals, uv, shades, indices, branchVertexCount } = model;
  const corners = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const across = new Vector3(), along = new Vector3(), face = new Vector3(), center = new Vector3();
  const blend = new Vector3(), rim = new Vector3();
  indices.length = trunkIndexCount;
  const lastCardVertex = positions.length / 3;
  for (let offset = branchVertexCount; offset < lastCardVertex; offset += 4) {
    for (let j = 0; j < 4; j++) corners[j].fromArray(positions, (offset + j) * 3);
    across.subVectors(corners[3], corners[0]);
    along.subVectors(corners[1], corners[0]);
    face.crossVectors(along, across).normalize();
    center.set(0, 0, 0);
    for (const corner of corners) center.add(corner);
    center.multiplyScalar(.25);
    const camber = Math.min(across.length(), along.length()) * (.11 + .07 * Math.sin(offset * .71));
    const middle = positions.length / 3;
    positions.push(...center.clone().addScaledVector(face, camber));
    blend.copy(face).lerp(rim.set(0, 1, 0), .12).normalize();
    normals.push(...blend);
    uv.push((uv[offset * 2] + uv[(offset + 2) * 2]) * .5, (uv[offset * 2 + 1] + uv[(offset + 2) * 2 + 1]) * .5);
    const grade = shades[offset * 3] * .96;
    shades.push(grade, grade, grade);
    for (let j = 0; j < 4; j++) {
      rim.subVectors(corners[j], center).normalize();
      blend.copy(face).addScaledVector(rim, .36).lerp(rim.set(0, 1, 0), .12).normalize();
      normals.splice((offset + j) * 3, 3, blend.x, blend.y, blend.z);
      indices.push(offset + j, offset + (j + 1) % 4, middle);
    }
  }
  return pack(model);
}

for (const config of configs) {
  const column = config.atlasColumn;
  const options = structuredClone(TreePreset[config.preset]);
  options.bark.textured = false;
  const pine = config.species === 'pine';
  const birch = config.species === 'goldenBirch';
  options.branch.sections = { 0: 8, 1: 3, 2: 2, 3: 1 };
  options.branch.segments = { 0: 7, 1: 4, 2: 3, 3: 3 };
  options.branch.children = pine ? { 0: 36 } : birch ? { 0: 7, 1: 3, 2: 2 } : { 0: 6, 1: 3, 2: 2 };
  options.branch.start = { 1: config.start1, 2: 0.25, 3: 0.12 };
  if (birch) {
    options.branch.levels = 3;
    options.branch.angle = { 1: 36, 2: 46, 3: 52 };
    options.branch.length = { 0: 44, 1: 15, 2: 8, 3: 4 };
    options.branch.radius = { 0: 0.85, 1: 0.55, 2: 0.68, 3: 0.7 };
    options.branch.taper = { 0: 0.62, 1: 0.65, 2: 0.68, 3: 0.7 };
    options.branch.gnarliness = { 0: 0.06, 1: 0.16, 2: 0.2, 3: 0.12 };
    options.branch.force = { direction: { x: 0, y: 1, z: 0 }, strength: 0.018 };
  }
  options.leaves.count = config.count;
  options.leaves.size = config.size;
  options.leaves.sizeVariance = 0.48;
  options.leaves.start = pine ? 0.08 : 0.12;
  options.leaves.billboard = 'double';

  const tree = new Tree();
  tree.loadFromJson(options);
  const branch = tree.branchesMesh.geometry;
  const canopy = tree.leavesMesh.geometry;
  branch.computeBoundingBox();
  canopy.computeBoundingBox();
  bounds.copy(branch.boundingBox).union(canopy.boundingBox);
  const scale = config.height / bounds.max.y;
  const crownBox = canopy.boundingBox;
  const crownCenter = new Vector3(
    (crownBox.min.x + crownBox.max.x) * 0.5,
    crownBox.min.y + (crownBox.max.y - crownBox.min.y) * 0.45,
    (crownBox.min.z + crownBox.max.z) * 0.5,
  );
  const crownRx = Math.max(0.5, (crownBox.max.x - crownBox.min.x) * 0.5);
  const crownRy = Math.max(0.5, (crownBox.max.y - crownBox.min.y) * 0.55);
  const crownRz = Math.max(0.5, (crownBox.max.z - crownBox.min.z) * 0.5);
  const crownHeight = Math.max(0.5, crownBox.max.y - crownBox.min.y);
  const positions = [], normals = [], uv = [], shades = [], indices = [];
  colors.set(config.bark).lerp(white, 0.74);
  for (const [geometry, canopyPart] of [[branch, false], [canopy, true]]) {
    const point = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const tex = geometry.getAttribute('uv');
    const offset = positions.length / 3;
    for (let i = 0; i < point.count; i++) {
      const x = point.getX(i), y = point.getY(i), z = point.getZ(i);
      positions.push(x * scale * config.width, y * scale, z * scale * config.width);
      adjustedNormal.set(normal.getX(i) / config.width, normal.getY(i), normal.getZ(i) / config.width).normalize();
      normals.push(adjustedNormal.x, adjustedNormal.y, adjustedNormal.z);
      const reflect = canopyPart && Math.sin(Math.floor(i / 4) * 3.41) > 0;
      const u = reflect ? 1 - tex.getX(i) : tex.getX(i);
      uv.push(atlasU(column, u), atlasV(canopyPart ? 0 : 2, tex.getY(i)));
      const variation = 0.80 + 0.22 * Math.sin(x * 3.07 + z * 2.81 + y * 0.49) ** 2;
      const rNorm = Math.hypot((x - crownCenter.x) / crownRx, (y - crownCenter.y) / crownRy, (z - crownCenter.z) / crownRz);
      const hNorm = Math.max(0, Math.min(1, (y - crownBox.min.y) / crownHeight));
      const crownAO = canopyPart ? Math.min(1.08, 0.46 + 0.36 * Math.min(1.1, rNorm) + 0.26 * hNorm) : 1.0;
      const birchBand = config.species === 'goldenBirch' && Math.sin(y * 7.6 + 0.32 * Math.cos(x * 7)) > 0.73;
      const shade = birchBand ? variation * 0.42 : variation;
      shades.push(...(canopyPart
        ? [variation * crownAO, variation * crownAO, variation * crownAO]
        : [colors.r * shade, colors.g * shade, colors.b * shade]));
    }
    for (const index of geometry.index.array) indices.push(index + offset);
  }
  const model = { positions, normals, uv, shades, indices, branchVertexCount: branch.getAttribute('position').count };
  distantModels[config.species] = distantTree(model, column, pine);
  models[config.species] = bendCanopy(model, branch.index.count);
  branch.dispose();
  canopy.dispose();
  tree.branchesMesh.material.dispose();
  tree.leavesMesh.material.dispose();

}

await writeFile(new URL('../src/world/foliage/campus-trees.bin', import.meta.url),
  treeModelsBinary({ near: models, distant: distantModels }));
if (!process.argv.includes('--geometry-only')) {
  const photoOption = process.argv.indexOf('--photos');
  if (photoOption !== -1) {
    const directory = process.argv[photoOption + 1];
    if (!directory) throw new Error('Pass the folder containing the ambientCG color, opacity, and NormalGL JPGs after --photos.');
    await bakeFoliageAtlas(directory, assetsDir);
  } else {
    await bakeBotanicalAtlas(assetsDir);
  }
}
