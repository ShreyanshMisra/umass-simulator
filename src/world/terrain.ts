import { BufferAttribute, BufferGeometry, Color, Group, Mesh, type Texture } from 'three';
import type { SurfaceDetail } from '../engine/quality';
import type { BuildingFootprint, HeightmapMetadata, Point, RoadsPathsData, ZonesData } from './geodata';
import { createAthleticsAtlas, createLandCoverTexture } from './terrain-landcover';
import { createGroundMaterial, terrainColor, type LawnMaps } from './terrain-palette';
import { createRoadMeshes, roadMeshes, type RoadGeometry } from './terrain-roads';
import { createTerrainSampler, type TerrainSampler } from './terrain-sampler';

type Linear = (p: Point) => number;

/** Sutherland-Hodgman clip of a convex polygon to f(p) >= 0. */
function keep(polygon: Point[], f: Linear): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!, b = polygon[(i + 1) % polygon.length]!, fa = f(a), fb = f(b);
    if (fa >= 0) out.push(a);
    if ((fa > 0 && fb < 0) || (fa < 0 && fb > 0)) {
      const t = fa / (fa - fb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

function area(polygon: Point[]): number {
  let sum = 0;
  for (let i = 0; i < polygon.length; i++) {
    const [ax, az] = polygon[i]!, [bx, bz] = polygon[(i + 1) % polygon.length]!;
    sum += ax * bz - bx * az;
  }
  return sum / 2;
}

/** Convex pieces of `polygon` lying outside the convex `hole`. */
export function subtractConvex(polygon: Point[], hole: Point[]): Point[][] {
  const sign = Math.sign(area(hole));
  const pieces: Point[][] = [];
  let rest = polygon;
  for (let i = 0; i < hole.length && rest.length >= 3; i++) {
    const [ax, az] = hole[i]!, [bx, bz] = hole[(i + 1) % hole.length]!;
    const inside: Linear = ([x, z]) => sign * ((bx - ax) * (z - az) - (bz - az) * (x - ax));
    const outside = keep(rest, p => -inside(p));
    if (outside.length >= 3 && Math.abs(area(outside)) > 1e-6) pieces.push(outside);
    rest = keep(rest, inside);
  }
  return pieces;
}

/** Growable vertex and index storage for one ground chunk. */
function createChunk() {
  let data = new Float32Array(9 * 4096), indices = new Uint32Array(6 * 4096), count = 0, used = 0;
  return {
    vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, r: number, g: number, b: number) {
      let i = count * 9;
      if (i + 9 > data.length) {
        const grown = new Float32Array(data.length * 2);
        grown.set(data);
        data = grown;
      }
      data[i] = x; data[++i] = y; data[++i] = z;
      data[++i] = nx; data[++i] = ny; data[++i] = nz;
      data[++i] = r; data[++i] = g; data[++i] = b;
      return count++;
    },
    triangle(a: number, b: number, c: number) {
      if (used + 3 > indices.length) {
        const grown = new Uint32Array(indices.length * 2);
        grown.set(indices);
        indices = grown;
      }
      indices[used++] = a; indices[used++] = b; indices[used++] = c;
    },
    geometry() {
      if (!used) return undefined;
      const geometry = new BufferGeometry();
      (['position', 'normal', 'color'] as const).forEach((name, slot) => {
        const values = new Float32Array(count * 3);
        for (let i = 0, from = slot * 3; i < values.length; i += 3, from += 9) {
          values[i] = data[from]!; values[i + 1] = data[from + 1]!; values[i + 2] = data[from + 2]!;
        }
        geometry.setAttribute(name, new BufferAttribute(values, 3));
      });
      const IndexArray = count <= 65535 ? Uint16Array : Uint32Array;
      geometry.setIndex(new BufferAttribute(new IndexArray(indices.subarray(0, used)), 1));
      geometry.computeBoundingSphere();
      return geometry;
    },
  };
}

/** Which of `parts` equal spans each cell's two triangles fall in, by centroid (1/3 and 2/3 across the cell). */
function cellParts(cells: number, parts: number) {
  const at = (cell: number) => Math.min(parts - 1, Math.floor(cell / cells * parts));
  return Array.from({ length: cells }, (_, i) => [at(i + 1 / 3), at(i + 2 / 3)] as const);
}

/**
 * The campus ground, built straight into a `parts x parts` grid of compact chunks.
 *
 * `cutouts` open convex holes (Du Bois's sunken courtyard sits below the DEM surface). Clipped pieces stay on their
 * original DEM triangle planes and interpolate its normals and colors, so the remaining ground is unchanged.
 */
function buildGroundChunks(samples: Float32Array, meta: HeightmapMetadata, sampler: TerrainSampler, cutouts: Point[][], parts: number) {
  const { width, height } = meta;
  const { elevations, slopesX, slopesZ } = sampler;
  const colors = new Float32Array(samples.length * 3), color = new Color();
  for (let row = 0, i = 0; row < height; row++) {
    const z = meta.zMin + row * meta.stepZ;
    for (let col = 0; col < width; col++, i++) {
      const dx = slopesX[i]!, dz = slopesZ[i]!, inv = 1 / Math.sqrt(dx * dx + 1 + dz * dz);
      terrainColor(color, meta.xMin + col * meta.stepX, z, -dx * inv, -dz * inv, samples[i]! - elevations[i]!);
      colors[i * 3] = color.r; colors[i * 3 + 1] = color.g; colors[i * 3 + 2] = color.b;
    }
  }

  // Cells a cutout's bounding box touches. Everything else skips the clipper.
  const cut = new Map<number, Point[][]>();
  for (const ring of cutouts) {
    const us = ring.map(p => (p[0] - meta.xMin) / meta.stepX), vs = ring.map(p => (p[1] - meta.zMin) / meta.stepZ);
    for (let row = Math.max(0, Math.floor(Math.min(...vs))); row <= Math.min(height - 2, Math.floor(Math.max(...vs))); row++) {
      for (let col = Math.max(0, Math.floor(Math.min(...us))); col <= Math.min(width - 2, Math.floor(Math.max(...us))); col++) {
        const key = row * width + col;
        cut.set(key, [...cut.get(key) ?? [], ring]);
      }
    }
  }

  const colParts = cellParts(width - 1, parts), rowParts = cellParts(height - 1, parts);
  const chunks = [];
  const local = new Int32Array(samples.length);
  for (let part = 0; part < parts * parts; part++) {
    const chunk = createChunk();
    local.fill(-1);
    const values = (i: number) => {
      const dx = slopesX[i]!, dz = slopesZ[i]!, inv = 1 / Math.sqrt(dx * dx + 1 + dz * dz);
      return [meta.xMin + (i % width) * meta.stepX, elevations[i]!, meta.zMin + Math.floor(i / width) * meta.stepZ,
        -dx * inv, inv, -dz * inv, colors[i * 3]!, colors[i * 3 + 1]!, colors[i * 3 + 2]!] as const;
    };
    const vertex = (i: number) => local[i]! >= 0 ? local[i]! : (local[i] = chunk.vertex(...values(i)));
    // An undivided ground keeps the grid's own vertex order, which the surrounding ring stitches to.
    if (parts === 1) for (let i = 0; i < samples.length; i++) vertex(i);
    const face = (a: number, b: number, c: number, holes: Point[][] | undefined) => {
      if (!holes) { chunk.triangle(vertex(a), vertex(b), vertex(c)); return; }
      const corners = [values(a), values(b), values(c)] as const;
      const [pa, pb, pc] = corners.map(v => [v[0], v[2]] as Point) as [Point, Point, Point];
      const tri = [pa, pb, pc];
      let pieces: Point[][] = [tri];
      for (const hole of holes) pieces = pieces.flatMap(piece => subtractConvex(piece, hole));
      const det = (pb[1] - pc[1]) * (pa[0] - pc[0]) + (pc[0] - pb[0]) * (pa[1] - pc[1]);
      for (const piece of pieces) {
        const ids = piece.map(([x, z]) => {
          const wa = ((pb[1] - pc[1]) * (x - pc[0]) + (pc[0] - pb[0]) * (z - pc[1])) / det;
          const wb = ((pc[1] - pa[1]) * (x - pc[0]) + (pa[0] - pc[0]) * (z - pc[1])) / det;
          const mix = (k: number) => wa * corners[0][k]! + wb * corners[1][k]! + (1 - wa - wb) * corners[2][k]!;
          return chunk.vertex(x, mix(1), z, mix(3), mix(4), mix(5), mix(6), mix(7), mix(8));
        });
        // Pieces keep the source triangle's winding.
        const flip = Math.sign(area(piece)) !== Math.sign(area(tri));
        for (let j = 1; j + 1 < ids.length; j++) chunk.triangle(ids[0]!, ids[flip ? j + 1 : j]!, ids[flip ? j : j + 1]!);
      }
    };
    const partCol = part % parts, partRow = Math.floor(part / parts);
    for (let row = 0; row + 1 < height; row++) {
      const [rowA, rowB] = rowParts[row]!;
      if (rowA !== partRow && rowB !== partRow) continue;
      for (let col = 0; col + 1 < width; col++) {
        const [colA, colB] = colParts[col]!;
        const i = row * width + col;
        // The NE-to-SW diagonal is shared with the road clipper.
        if (rowA === partRow && colA === partCol) face(i, i + width, i + 1, cut.get(i));
        if (rowB === partRow && colB === partCol) face(i + 1, i + width, i + width + 1, cut.get(i));
      }
    }
    chunks.push(chunk.geometry());
  }
  return chunks;
}

function createGround(samples: Float32Array, meta: HeightmapMetadata, sampler: TerrainSampler, cutouts: Point[][] = []) {
  const { width, height } = meta;
  // The baked aerial covers exactly the grid's outer sample centres, north row first.
  const material = createGroundMaterial({
    xMin: meta.xMin, zMin: meta.zMin, width: meta.stepX * (width - 1), depth: meta.stepZ * (height - 1),
  });
  const parts = width > 128 || height > 128 ? 3 : 1;
  const meshes = buildGroundChunks(samples, meta, sampler, cutouts, parts).flatMap((geometry, i) => {
    if (!geometry) return [];
    const mesh = new Mesh(geometry, material);
    mesh.name = parts === 1 ? 'Campus terrain' : `Campus terrain ${i % parts},${Math.floor(i / parts)}`;
    mesh.receiveShadow = true;
    return [mesh];
  });
  return { meshes, material };
}

export function createTerrainSystem(
  samples: Float32Array,
  meta: HeightmapMetadata,
  roadsPaths: RoadsPathsData,
  cutouts: Point[][] = [],
  landCoverConfig?: { buildings: BuildingFootprint[]; zones: ZonesData; size?: number; anisotropy?: number },
  /** Leave the roads out until `addRoads` supplies them (they are built on a worker). */
  deferRoads = false,
) {
  const sampler = createTerrainSampler(samples, meta, roadsPaths.pond);
  const { meshes: groundMeshes, material: groundMaterial } = createGround(samples, meta, sampler, cutouts);
  const landCover = landCoverConfig
    ? createLandCoverTexture(
        { campus: { metadata: meta, samples }, roadsPaths, buildings: landCoverConfig.buildings, zones: landCoverConfig.zones },
        landCoverConfig.size ?? 2048,
        landCoverConfig.anisotropy ?? 4,
      )
    : undefined;
  if (landCover) groundMaterial.setLandCover(landCover);
  const athletics = landCoverConfig?.zones.athleticFields
    && createAthleticsAtlas(landCoverConfig.zones.athleticFields, landCoverConfig.anisotropy ?? 4);
  if (athletics) groundMaterial.setAthletics(athletics.texture, athletics.regions);
  const roads = deferRoads ? [] : createRoadMeshes(roadsPaths.roads, meta, sampler);
  const object = new Group();
  object.name = 'UMass terrain and paths';
  object.add(...groundMeshes, ...roads);
  return {
    object,
    sampler,
    addRoads(built?: RoadGeometry[]) {
      const added = built ? roadMeshes(built) : createRoadMeshes(roadsPaths.roads, meta, sampler);
      roads.push(...added);
      object.add(...added);
    },
    /** Blend the graded MassGIS aerial into the campus ground (no effect on roads or water). */
    setGroundOrtho(texture: Texture) { groundMaterial.setOrtho(texture); },
    setLawnMaps(maps: LawnMaps) { groundMaterial.setLawnMaps(maps); },
    setSurfaceDetail(detail: SurfaceDetail) { groundMaterial.setSurfaceDetail(detail); },
    dispose() {
      landCover?.dispose();
      athletics?.texture.dispose();
      groundMaterial.dispose();
      for (const mesh of groundMeshes) mesh.geometry.dispose();
      for (const mesh of roads) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      object.clear();
    },
  };
}
