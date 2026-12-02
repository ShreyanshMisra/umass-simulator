import { BufferAttribute, BufferGeometry, Color, Group, Mesh, type Texture } from 'three';
import type { HeightmapMetadata, Point, RoadsPathsData } from './geodata';
import { createGroundMaterial, terrainColor } from './terrain-palette';
import { createRoadMeshes } from './terrain-roads';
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

/**
 * Open convex holes in the ground mesh (Du Bois's sunken courtyard sits below
 * the DEM surface). Clipped pieces stay on their original DEM triangle planes
 * and interpolate its normals and colors, so the remaining ground is unchanged.
 */
function cutGround(geometry: BufferGeometry, cutouts: Point[][]) {
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
  const color = geometry.getAttribute('color'), index = geometry.getIndex()!;
  const boxes = cutouts.map(ring => {
    const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]);
    return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] as const;
  });
  const positions = Array.from(position.array as Float32Array), normals = Array.from(normal.array as Float32Array);
  const colors = Array.from(color.array as Float32Array), indices: number[] = [];
  for (let t = 0; t < index.count; t += 3) {
    const ids = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    const tri = ids.map(i => [position.getX(i), position.getZ(i)] as Point);
    const xs = tri.map(p => p[0]), zs = tri.map(p => p[1]);
    const hits = cutouts.filter((_, k) => {
      const [x0, x1, z0, z1] = boxes[k]!;
      return Math.max(...xs) > x0 && Math.min(...xs) < x1 && Math.max(...zs) > z0 && Math.min(...zs) < z1;
    });
    if (!hits.length) { indices.push(...ids); continue; }
    let pieces: Point[][] = [tri];
    for (const hole of hits) pieces = pieces.flatMap(piece => subtractConvex(piece, hole));
    const [a, b, c] = tri as [Point, Point, Point];
    const det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    for (const piece of pieces) {
      const first = positions.length / 3;
      for (const [x, z] of piece) {
        const wa = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (z - c[1])) / det;
        const wb = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (z - c[1])) / det;
        const weights = [wa, wb, 1 - wa - wb];
        const mix = (attribute: typeof position, k: number) =>
          weights.reduce((sum, w, j) => sum + w * attribute.getComponent(ids[j]!, k), 0);
        positions.push(x, mix(position, 1), z);
        normals.push(mix(normal, 0), mix(normal, 1), mix(normal, 2));
        colors.push(mix(color, 0), mix(color, 1), mix(color, 2));
      }
      // Pieces keep the source triangle's winding.
      const flip = Math.sign(area(piece)) !== Math.sign(area(tri));
      for (let j = 1; j + 1 < piece.length; j++) {
        indices.push(first, first + (flip ? j + 1 : j), first + (flip ? j : j + 1));
      }
    }
  }
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices);
}

function createGround(samples: Float32Array, meta: HeightmapMetadata, sampler: TerrainSampler, cutouts: Point[][] = []) {
  const { width, height } = meta;
  const positions = new Float32Array(samples.length * 3), normals = new Float32Array(positions.length);
  const colors = new Float32Array(positions.length);
  const IndexArray = samples.length <= 65535 ? Uint16Array : Uint32Array;
  const indices = new IndexArray((width - 1) * (height - 1) * 6);
  const color = new Color();
  let triangle = 0;
  for (let row = 0; row < height; row++) {
    const z = meta.zMin + row * meta.stepZ;
    for (let col = 0; col < width; col++) {
      const x = meta.xMin + col * meta.stepX;
      const i = row * width + col, y = sampler.elevations[i]!;
      const normal = sampler.getTerrainNormal(x, z);
      positions.set([x, y, z], i * 3);
      normals.set([normal.x, normal.y, normal.z], i * 3);
      terrainColor(color, x, z, normal.x, normal.z, samples[i]! - y);
      color.toArray(colors, i * 3);
      if (row + 1 < height && col + 1 < width) {
        // The NE-to-SW diagonal is shared with the road clipper.
        indices.set([i, i + width, i + 1, i + 1, i + width, i + width + 1], triangle);
        triangle += 6;
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  if (cutouts.length) cutGround(geometry, cutouts);
  geometry.computeBoundingSphere();
  // The baked aerial covers exactly the grid's outer sample centres, north row first.
  const material = createGroundMaterial({
    xMin: meta.xMin, zMin: meta.zMin, width: meta.stepX * (width - 1), depth: meta.stepZ * (height - 1),
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'Campus terrain';
  mesh.receiveShadow = true;
  return mesh;
}

export function createTerrainSystem(samples: Float32Array, meta: HeightmapMetadata, roadsPaths: RoadsPathsData,
  cutouts: Point[][] = []) {
  const sampler = createTerrainSampler(samples, meta, roadsPaths.pond);
  const ground = createGround(samples, meta, sampler, cutouts);
  const roads = createRoadMeshes(roadsPaths.roads, meta, sampler);
  const object = new Group();
  object.name = 'UMass terrain and paths';
  object.add(ground, ...roads);
  return {
    object,
    sampler,
    /** Blend the graded MassGIS aerial into the campus ground (no effect on roads or water). */
    setGroundOrtho(texture: Texture) { ground.material.setOrtho(texture); },
    dispose() {
      for (const mesh of [ground, ...roads]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      object.clear();
    },
  };
}
