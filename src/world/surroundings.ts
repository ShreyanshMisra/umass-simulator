import { BufferGeometry, Color, Float32BufferAttribute, Mesh } from 'three';
import type { HeightmapMetadata } from './geodata';
import { createGroundMaterial, terrainColor } from './terrain-palette';
import { createTerrainSampler, type TerrainSampler } from './terrain-sampler';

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
  return mesh;
}
