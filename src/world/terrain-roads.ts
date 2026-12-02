import { BufferGeometry, Float32BufferAttribute, Mesh, MeshLambertMaterial } from 'three';
import { patchHorizonFog } from '../engine/horizon-fog';
import type { HeightmapMetadata, Point, RoadsPathsData } from './geodata';
import type { TerrainSampler } from './terrain-sampler';

type Road = RoadsPathsData['roads'][number];
const colors = { asphalt: 0x65666a, concrete: 0xbdb9a8, brick: 0xa57860, dirt: 0x9a805b };
type Surface = keyof typeof colors;
const unpaved = new Set(['unpaved', 'ground', 'earth', 'grass', 'dirt', 'gravel', 'fine_gravel', 'compacted', 'granite;grass']);
const widths: Record<string, number> = {
  primary: 10, primary_link: 5, secondary: 8, tertiary: 7, residential: 6, unclassified: 5.5,
  service: 4.2, cycleway: 3, pedestrian: 4, footway: 2, steps: 1.8, path: 1.5, track: 3,
};
export function roadWidth(kind: string) { return widths[kind] ?? 4; }
const walks = new Set(['footway', 'pedestrian', 'steps', 'path']);

function roadSurface({ kind, surface }: Road): Surface {
  if (surface && unpaved.has(surface)) return 'dirt';
  if (surface === 'bricks' || surface === 'paving_stones') return 'brick';
  if (surface === 'asphalt') return 'asphalt';
  if (surface?.startsWith('concrete')) return 'concrete';
  if (!surface && (kind === 'path' || kind === 'track')) return 'dirt';
  return walks.has(kind) ? 'concrete' : 'asphalt';
}

type Batch = { positions: number[]; normals: number[]; indices: number[]; vertices: Map<number, number> };

/** Clip a convex polygon in grid coordinates against a half-plane ax + bz >= c. */
function clip(polygon: Point[], a: number, b: number, c: number): Point[] {
  if (!polygon.length) return polygon;
  const output: Point[] = [];
  let previous = polygon[polygon.length - 1]!;
  let d0 = a * previous[0] + b * previous[1] - c;
  for (const current of polygon) {
    const d1 = a * current[0] + b * current[1] - c;
    if ((d0 < 0 && d1 > 0) || (d0 > 0 && d1 < 0)) {
      const t = d0 / (d0 - d1);
      output.push([previous[0] + (current[0] - previous[0]) * t, previous[1] + (current[1] - previous[1]) * t]);
    }
    if (d1 >= 0) output.push(current);
    previous = current;
    d0 = d1;
  }
  return output;
}

/** Emit a fan on one DEM triangle's plane, including the ribbon's lateral edges. */
function emitFace(batch: Batch, polygon: Point[], meta: HeightmapMetadata, sampler: TerrainSampler,
  col: number, row: number, southeast: boolean): void {
  if (polygon.length < 3) return;
  const i = row * meta.width + col, grid = sampler.elevations;
  const ne = grid[i + 1]!, sw = grid[i + meta.width]!;
  const origin = southeast ? grid[i + meta.width + 1]! : grid[i]!;
  const slopeX = southeast ? origin - sw : ne - origin;
  const slopeZ = southeast ? origin - ne : sw - origin;
  const cornerX = southeast ? col + 1 : col, cornerZ = southeast ? row + 1 : row;
  const face: number[] = [];
  for (const [u, v] of polygon) {
    const x = Math.fround(meta.xMin + u * meta.stepX), z = Math.fround(meta.zMin + v * meta.stepZ);
    // Bucket nearby intersections, then reuse only exact Float32 coordinates.
    const key = Math.round(v * 4096) * (meta.width * 4096) + Math.round(u * 4096);
    let vertex = batch.vertices.get(key);
    if (vertex === undefined || batch.positions[vertex * 3] !== x || batch.positions[vertex * 3 + 2] !== z) {
      vertex = batch.positions.length / 3;
      batch.vertices.set(key, vertex);
      const y = origin + (u - cornerX) * slopeX + (v - cornerZ) * slopeZ;
      const normal = sampler.getTerrainNormal(x, z);
      batch.positions.push(x, y + 0.06, z);
      batch.normals.push(normal.x, normal.y, normal.z);
    }
    face.push(vertex);
  }
  for (let j = 2; j < face.length; j++) {
    const a = face[0]!, b = face[j - 1]!, c = face[j]!;
    if (a !== b && a !== c && b !== c) batch.indices.push(a, b, c);
  }
}

function drapePolygon(polygon: Point[], batch: Batch, meta: HeightmapMetadata, sampler: TerrainSampler): void {
  const grid: Point[] = polygon.map(([x, z]) => [(x - meta.xMin) / meta.stepX, (z - meta.zMin) / meta.stepZ]);
  const rows = grid.map(p => p[1]);
  const firstRow = Math.max(0, Math.floor(Math.min(...rows)));
  const lastRow = Math.min(meta.height - 2, Math.floor(Math.max(...rows)));
  for (let row = firstRow; row <= lastRow; row++) {
    const strip = clip(clip(grid, 0, 1, row), 0, -1, -row - 1);
    if (strip.length < 3) continue;
    const cols = strip.map(p => p[0]);
    const firstCol = Math.max(0, Math.floor(Math.min(...cols)));
    const lastCol = Math.min(meta.width - 2, Math.floor(Math.max(...cols)));
    for (let col = firstCol; col <= lastCol; col++) {
      const cell = clip(clip(strip, 1, 0, col), -1, 0, -col - 1);
      const diagonal = col + row + 1;
      emitFace(batch, clip(cell, -1, -1, -diagonal), meta, sampler, col, row, false);
      emitFace(batch, clip(cell, 1, 1, diagonal), meta, sampler, col, row, true);
    }
  }
}

function drapeRoad(road: Road, batch: Batch, meta: HeightmapMetadata, sampler: TerrainSampler): void {
  const half = roadWidth(road.kind) * 0.5;
  const { points } = road;
  let lastNormal: Point | undefined;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1]!, [bx, bz] = points[i]!;
    const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
    if (length === 0) continue;
    const nx = -dz * half / length, nz = dx * half / length;
    // Offset the two sides independently. A bevel on the outside of the turn
    // closes the gap without stretching short switchbacks into miter spikes.
    drapePolygon([[ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz], [ax - nx, az - nz]], batch, meta, sampler);
    if (lastNormal) {
      const [px, pz] = lastNormal;
      const turn = px * nz - pz * nx;
      if (Math.abs(turn) > 1e-6) {
        const bevel: Point[] = turn > 0
          ? [[ax, az], [ax - nx, az - nz], [ax - px, az - pz]]
          : [[ax, az], [ax + px, az + pz], [ax + nx, az + nz]];
        drapePolygon(bevel, batch, meta, sampler);
      }
    }
    lastNormal = [nx, nz];
  }
}

export function createRoadMeshes(roads: Road[], meta: HeightmapMetadata, sampler: TerrainSampler) {
  const batches = new Map<Surface, Batch>();
  for (const road of roads) {
    const surface = roadSurface(road);
    let batch = batches.get(surface);
    if (!batch) {
      batch = { positions: [], normals: [], indices: [], vertices: new Map() };
      batches.set(surface, batch);
    }
    drapeRoad(road, batch, meta, sampler);
  }
  const meshes = [];
  for (const [surface, batch] of batches) {
    if (!batch.indices.length) continue;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(batch.positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(batch.normals, 3));
    geometry.setIndex(batch.indices);
    geometry.computeBoundingSphere();
    // Deterministic priorities keep crossings between unlike surfaces stable.
    const priority = { asphalt: 4, brick: 3, concrete: 2, dirt: 1 }[surface];
    const material = patchHorizonFog(new MeshLambertMaterial({
      color: colors[surface], polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -priority,
    }));
    const mesh = new Mesh(geometry, material);
    mesh.name = 'Paths - ' + surface;
    mesh.receiveShadow = true;
    mesh.renderOrder = priority;
    meshes.push(mesh);
  }
  return meshes;
}
