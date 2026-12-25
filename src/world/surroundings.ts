import {
  BufferGeometry,
  Color,
  ConeGeometry,
  Float32BufferAttribute,
  InstancedMesh,
  Mesh,
  MeshLambertMaterial,
  Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchHorizonFog } from '../engine/horizon-fog';
import type { HeightmapMetadata } from './geodata';
import { createGroundMaterial, terrainColor } from './terrain-palette';
import { createTerrainSampler, type TerrainSampler } from './terrain-sampler';

function hash2(x: number, z: number): number {
  let s = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  s = Math.imul(s ^ (s >>> 13), 1274126177);
  return ((s ^ (s >>> 16)) >>> 0) / 4294967295;
}

function valleyNoise(x: number, z: number, scale: number): number {
  const u = x / scale, v = z / scale, i = Math.floor(u), j = Math.floor(v);
  const fx = u - i, fz = v - j;
  const tx = fx * fx * (3 - 2 * fx), tz = fz * fz * (3 - 2 * fz);
  const n0 = hash2(i, j) * (1 - tx) + hash2(i + 1, j) * tx;
  const n1 = hash2(i, j + 1) * (1 - tx) + hash2(i + 1, j + 1) * tx;
  return n0 * (1 - tz) + n1 * tz;
}

const cCrimson = new Color(0x7c231c);
const cRusset = new Color(0x934922);
const cAmber = new Color(0xb98431);
const cOlive = new Color(0x6e773e);
const cPine = new Color(0x364d37);
const cCanopyWork = new Color();

/**
 * Blend mottled Pioneer Valley autumn forest patches (Mount Holyoke Range, Pelham Hills,
 * Mount Sugarloaf/Tobey) onto outer terrain vertices while keeping distance === 0 exact.
 */
function blendValleyForest(out: Color, x: number, y: number, z: number, nx: number, nz: number, distance: number): void {
  if (distance <= 20) return;
  const distBlend = Math.min(1, (distance - 20) / 360);
  const stand = valleyNoise(x, z, 280);
  const patch = valleyNoise(x + 97, z - 53, 125);
  const detail = valleyNoise(x - 41, z + 119, 55);
  const elevFactor = Math.max(0, Math.min(1, (y - 16) / 80));
  const slope = Math.hypot(nx, nz);
  const slopeFactor = Math.max(0, Math.min(1, slope * 3.8));

  // Choose forest species mix: warm maple/oak stands + pine on higher ridges and steep flanks.
  const warmMix = Math.max(0, Math.min(1, patch * 1.15 - 0.1));
  if (warmMix < 0.35) {
    cCanopyWork.copy(cCrimson).lerp(cRusset, warmMix / 0.35);
  } else if (warmMix < 0.72) {
    cCanopyWork.copy(cRusset).lerp(cAmber, (warmMix - 0.35) / 0.37);
  } else {
    cCanopyWork.copy(cAmber).lerp(cOlive, (warmMix - 0.72) / 0.28);
  }

  const pineWeight = Math.max(0, Math.min(0.82, 0.14 + elevFactor * 0.42 + slopeFactor * 0.35 + (detail - 0.5) * 0.45));
  cCanopyWork.lerp(cPine, pineWeight);
  cCanopyWork.multiplyScalar(1 - Math.min(0.24, slope * 0.48));

  const canopyDensity = distBlend * Math.max(0.45, Math.min(0.98,
    0.48 + elevFactor * 0.42 + slopeFactor * 0.30 + (stand - 0.38) * 0.55));
  out.lerp(cCanopyWork, canopyDensity);
}

/** Ultra-cheap ~20-triangle low-poly tree silhouette for the distant forest skirt. */
function createSkirtTreeGeometry(): BufferGeometry {
  const crownLo = new ConeGeometry(3.8, 7.6, 6, 1, false);
  crownLo.translate(0, 7.4, 0);
  const crownHi = new ConeGeometry(2.7, 5.8, 6, 1, false);
  crownHi.translate(0, 11.2, 0);
  const trunk = new ConeGeometry(0.55, 4.4, 4, 1, false);
  trunk.translate(0, 2.0, 0);

  const parts = [crownLo, crownHi, trunk].map((g, idx) => {
    const nonIdx = g.toNonIndexed();
    g.dispose();
    const count = nonIdx.getAttribute('position').count;
    const cols = new Float32Array(count * 3);
    const isBark = idx === 2;
    const base = isBark ? new Color(0x4b3b2f) : new Color(0xffffff);
    const shade = idx === 0 ? 0.86 : idx === 1 ? 1.0 : 1.0;
    for (let i = 0; i < count; i++) {
      cols[i * 3] = base.r * shade;
      cols[i * 3 + 1] = base.g * shade;
      cols[i * 3 + 2] = base.b * shade;
    }
    nonIdx.setAttribute('color', new Float32BufferAttribute(cols, 3));
    return nonIdx;
  });
  const merged = mergeGeometries(parts)!;
  parts.forEach(p => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

const SKIRT_PALETTE = [
  new Color(0x8c211c),
  new Color(0xbe471f),
  new Color(0xd68428),
  new Color(0x7c3d1e),
  new Color(0xdfb23d),
  new Color(0x405b42),
] as const;

function createForestSkirt(
  coarse: TerrainSampler,
  meta: HeightmapMetadata,
  coreMeta: HeightmapMetadata,
  xEnd: number,
  zEnd: number,
): InstancedMesh {
  const geometry = createSkirtTreeGeometry();
  const material = patchHorizonFog(new MeshLambertMaterial({ vertexColors: true }), { snow: 'roof', rough: 0.95 });
  const targetCount = 500;
  const mesh = new InstancedMesh(geometry, material, targetCount);
  mesh.name = 'Pioneer Valley forest skirt';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  const outerXMin = Math.max(meta.xMin + 40, coreMeta.xMin - 480);
  const outerXMax = Math.min(meta.xMin + (meta.width - 1) * meta.stepX - 40, xEnd + 480);
  const outerZMin = Math.max(meta.zMin + 40, coreMeta.zMin - 480);
  const outerZMax = Math.min(meta.zMin + (meta.height - 1) * meta.stepZ - 40, zEnd + 480);

  let seed = 186308;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const pose = new Object3D();
  const tint = new Color();
  let placed = 0;
  let attempts = 0;

  while (placed < targetCount && attempts < 6000) {
    attempts++;
    const x = outerXMin + rand() * (outerXMax - outerXMin);
    const z = outerZMin + rand() * (outerZMax - outerZMin);
    const dx = Math.max(0, coreMeta.xMin - x, x - xEnd);
    const dz = Math.max(0, coreMeta.zMin - z, z - zEnd);
    const edgeDist = Math.hypot(dx, dz);
    if (edgeDist < 12 || edgeDist > 480) continue;

    // Feather density softly outward with organic stand noise so no square boundary shows.
    const stand = valleyNoise(x, z, 190);
    const falloff = Math.exp(-edgeDist / 230) * (0.45 + stand * 0.85);
    if (rand() > falloff) continue;

    const y = coarse.getTerrainHeight(x, z);
    const scaleH = 0.85 + rand() * 0.75 + Math.min(0.35, edgeDist / 900);
    const scaleW = 0.85 + rand() * 0.65;
    pose.position.set(x, y - 0.35, z);
    pose.rotation.set(0, rand() * Math.PI * 2, 0);
    pose.scale.set(scaleW, scaleH, scaleW);
    pose.updateMatrix();
    mesh.setMatrixAt(placed, pose.matrix);

    const stop = SKIRT_PALETTE[Math.floor(rand() * SKIRT_PALETTE.length)]!;
    tint.copy(stop).multiplyScalar(0.84 + rand() * 0.26);
    mesh.setColorAt(placed, tint);
    placed++;
  }

  mesh.count = placed;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

/** Fill a trapezoid between two clockwise perimeter edges with unequal node counts. */
function stitch(inner: number[], outer: number[], indices: number[]): void {
  let i = 0, o = 0;
  while (i < inner.length - 1 || o < outer.length - 1) {
    const advanceInner = o === outer.length - 1 ||
      (i + 1) * (outer.length - 1) <= (o + 1) * (inner.length - 1);
    const a = outer[o]!, b = inner[i]!;
    const c = advanceInner ? inner[++i]! : outer[++o]!;
    indices.push(a, b, c);
  }
}

export function createSurroundings(samples: Float32Array, meta: HeightmapMetadata,
  coreMeta: HeightmapMetadata, core: TerrainSampler) {
  const coarse = createTerrainSampler(samples, meta);
  const xEnd = coreMeta.xMin + (coreMeta.width - 1) * coreMeta.stepX;
  const zEnd = coreMeta.zMin + (coreMeta.height - 1) * coreMeta.stepZ;
  // Leave a one-coarse-cell collar. Its inner perimeter uses every core edge node.
  const west = Math.round((coreMeta.xMin - meta.xMin) / meta.stepX) - 1;
  const east = Math.round((xEnd - meta.xMin) / meta.stepX) + 1;
  const north = Math.round((coreMeta.zMin - meta.zMin) / meta.stepZ) - 1;
  const south = Math.round((zEnd - meta.zMin) / meta.stepZ) + 1;
  if (west < 0 || north < 0 || east >= meta.width || south >= meta.height) {
    throw new Error('Surrounding terrain must extend by at least one grid cell on each side');
  }

  const positions: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
  const color = new Color();
  function addNode(grid: TerrainSampler, layout: HeightmapMetadata, col: number, row: number) {
    const x = layout.xMin + col * layout.stepX, z = layout.zMin + row * layout.stepZ;
    const y = grid.elevations[row * layout.width + col]!;
    const normal = grid.getTerrainNormal(x, z);
    const distance = Math.hypot(Math.max(0, coreMeta.xMin - x, x - xEnd), Math.max(0, coreMeta.zMin - z, z - zEnd));
    terrainColor(color, x, z, normal.x, normal.z, 0, distance);
    blendValleyForest(color, x, y, z, normal.x, normal.z, distance);
    const index = positions.length / 3;
    positions.push(x, y, z);
    normals.push(normal.x, normal.y, normal.z);
    colors.push(color.r, color.g, color.b);
    return index;
  }

  const coarseIndices = new Int32Array(meta.width * meta.height);
  const coarseIndex = (col: number, row: number) => coarseIndices[row * meta.width + col]!;
  for (let row = 0; row < meta.height; row++) {
    for (let col = 0; col < meta.width; col++) {
      if (row > north && row < south && col > west && col < east) continue;
      coarseIndices[row * meta.width + col] = addNode(coarse, meta, col, row);
    }
  }
  for (let row = 0; row < meta.height - 1; row++) {
    for (let col = 0; col < meta.width - 1; col++) {
      if (row >= north && row < south && col >= west && col < east) continue;
      const nw = coarseIndex(col, row), ne = coarseIndex(col + 1, row);
      const sw = coarseIndex(col, row + 1), se = coarseIndex(col + 1, row + 1);
      indices.push(nw, sw, ne, ne, sw, se);
    }
  }

  const coreEdges = new Map<number, number>();
  function coreIndex(col: number, row: number): number {
    const node = row * coreMeta.width + col;
    const existing = coreEdges.get(node);
    if (existing !== undefined) return existing;
    const index = addNode(core, coreMeta, col, row);
    coreEdges.set(node, index);
    return index;
  }

  const columns = coreMeta.width, rows = coreMeta.height;
  const edge = (length: number, at: (i: number) => number) => Array.from({ length }, (_, i) => at(i));
  stitch(edge(columns, i => coreIndex(i, 0)), edge(east - west + 1, i => coarseIndex(west + i, north)), indices);
  stitch(edge(rows, i => coreIndex(columns - 1, i)), edge(south - north + 1, i => coarseIndex(east, north + i)), indices);
  stitch(edge(columns, i => coreIndex(columns - 1 - i, rows - 1)), edge(east - west + 1, i => coarseIndex(east - i, south)), indices);
  stitch(edge(rows, i => coreIndex(0, rows - 1 - i)), edge(south - north + 1, i => coarseIndex(west, south - i)), indices);

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  const mesh = new Mesh(geometry, createGroundMaterial());
  mesh.name = 'Amherst valley and hills';
  if (coreMeta.xMin - meta.xMin > 200) {
    mesh.add(createForestSkirt(coarse, meta, coreMeta, xEnd, zEnd));
  }
  return mesh;
}
