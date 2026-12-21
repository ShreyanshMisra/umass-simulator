import type { HeightmapMetadata, Point, RoadsPathsData } from './geodata';
import type { TerrainSampler } from './terrain-sampler';

export type Road = RoadsPathsData['roads'][number];
const colors = { asphalt: 0x65666a, concrete: 0xbdb9a8, brick: 0xa57860, dirt: 0x9a805b };
export type Surface = keyof typeof colors;
export const SURFACE_BIAS: Record<Surface, number> = {
  asphalt: 0.075,
  brick: 0.062,
  concrete: 0.055,
  dirt: 0.045,
};
export const MARKED_AVENUES = new Set([
  'North Pleasant Street',
  'Massachusetts Avenue',
  'Commonwealth Avenue',
]);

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

type Rgb = readonly [number, number, number];
/** An sRGB hex colour in the linear space vertex colours use. */
const linear = (hex: number): Rgb => [hex >> 16 & 255, hex >> 8 & 255, hex & 255].map(value => {
  const c = value / 255;
  return c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4);
}) as unknown as Rgb;

export interface RoadGeometry {
  surface: Surface;
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  indices: Uint32Array;
}

type Batch = {
  positions: number[];
  normals: number[];
  colors: number[];
  indices: number[];
  vertices: Map<number, number>;
};

/** Separate vertex sets inside a batch, so markings never share vertices with the asphalt under them. */
const LAYERS = { surface: 0, yellow: 1, crosswalk: 2 } as const;
type Layer = (typeof LAYERS)[keyof typeof LAYERS];

/** Clip a convex polygon in grid coordinates against a half-plane ax + bz >= c. */
function clip(polygon: Point[], a: number, b: number, c: number): Point[] {
  if (!polygon.length) return polygon;
  // Most pieces lie wholly on one side of the line.
  let within = 0;
  for (const p of polygon) if (a * p[0] + b * p[1] - c >= 0) within++;
  if (within === polygon.length) return polygon;
  if (!within) return [];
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
function emitFace(
  batch: Batch,
  polygon: Point[],
  meta: HeightmapMetadata,
  sampler: TerrainSampler,
  col: number,
  row: number,
  southeast: boolean,
  bias: number,
  color: Rgb,
  layer: Layer,
): void {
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
    // Bucket nearby intersections per layer so markings never share vertices with asphalt.
    const key = (layer * meta.height * 4096 + Math.round(v * 4096)) * (meta.width * 4096) + Math.round(u * 4096);
    let vertex = batch.vertices.get(key);
    if (vertex === undefined || batch.positions[vertex * 3] !== x || batch.positions[vertex * 3 + 2] !== z) {
      vertex = batch.positions.length / 3;
      batch.vertices.set(key, vertex);
      const y = origin + (u - cornerX) * slopeX + (v - cornerZ) * slopeZ;
      const normal = sampler.getTerrainNormal(x, z);
      batch.positions.push(x, y + bias, z);
      batch.normals.push(normal.x, normal.y, normal.z);
      batch.colors.push(...color);
    }
    face.push(vertex);
  }
  for (let j = 2; j < face.length; j++) {
    const a = face[0]!, b = face[j - 1]!, c = face[j]!;
    if (a !== b && a !== c && b !== c) batch.indices.push(a, b, c);
  }
}

function drapePolygon(
  polygon: Point[],
  batch: Batch,
  meta: HeightmapMetadata,
  sampler: TerrainSampler,
  bias: number,
  color: Rgb,
  layer: Layer,
): void {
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
      emitFace(batch, clip(cell, -1, -1, -diagonal), meta, sampler, col, row, false, bias, color, layer);
      emitFace(batch, clip(cell, 1, 1, diagonal), meta, sampler, col, row, true, bias, color, layer);
    }
  }
}

function drapeStrip(
  points: Point[],
  half: number,
  offset: number,
  batch: Batch,
  meta: HeightmapMetadata,
  sampler: TerrainSampler,
  bias: number,
  color: Rgb,
  layer: Layer,
): void {
  let lastNormal: Point | undefined;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1]!, [bx, bz] = points[i]!;
    const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
    if (length === 0) continue;
    const ux = -dz / length, uz = dx / length;
    const cx0 = ax + ux * offset, cz0 = az + uz * offset;
    const cx1 = bx + ux * offset, cz1 = bz + uz * offset;
    const nx = ux * half, nz = uz * half;
    drapePolygon(
      [[cx0 + nx, cz0 + nz], [cx1 + nx, cz1 + nz], [cx1 - nx, cz1 - nz], [cx0 - nx, cz0 - nz]],
      batch, meta, sampler, bias, color, layer,
    );
    if (lastNormal && offset === 0) {
      const [px, pz] = lastNormal;
      const turn = px * nz - pz * nx;
      if (Math.abs(turn) > 1e-6) {
        const bevel: Point[] = turn > 0
          ? [[ax, az], [ax - nx, az - nz], [ax - px, az - pz]]
          : [[ax, az], [ax + px, az + pz], [ax + nx, az + nz]];
        drapePolygon(bevel, batch, meta, sampler, bias, color, layer);
      }
    }
    lastNormal = [nx, nz];
  }
}

export interface CrosswalkSite {
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  width: number;
}

function segmentHit(a: Point, b: Point, c: Point, d: Point): Point | undefined {
  const [ax, az] = a, [bx, bz] = b, [cx, cz] = c, [dx, dz] = d;
  const den = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx);
  if (Math.abs(den) < 1e-6) return undefined;
  const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / den;
  const u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / den;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return [ax + t * (bx - ax), az + t * (bz - az)];
  return undefined;
}

/** Crosswalks are only painted in these boxes (Downtown Amherst, around Campus Pond): [xMin, xMax, zMin, zMax]. */
const CROSSING_REGIONS: readonly (readonly [number, number, number, number])[] = [
  [480, 660, 860, 1460],
  [-350, 350, -400, 360],
];

function inCrossingRegion(x: number, z: number): boolean {
  return CROSSING_REGIONS.some(([x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
}

/** Can a segment with this bounding box contain a point strictly inside one of the crossing regions? */
function boxTouchesCrossingRegion(minX: number, maxX: number, minZ: number, maxZ: number): boolean {
  return CROSSING_REGIONS.some(([x0, x1, z0, z1]) => maxX > x0 && minX < x1 && maxZ > z0 && minZ < z1);
}

const crossingCache = new WeakMap<Road[], CrosswalkSite[]>();

/** Locate pedestrian & street crossings along major avenues in Downtown Amherst and around Campus Pond. */
export function findRoadCrossings(roads: Road[]): CrosswalkSite[] {
  const cached = crossingCache.get(roads);
  if (cached) return cached;
  const mains = roads.filter(r => r.name && MARKED_AVENUES.has(r.name) && /^(primary|secondary|tertiary)/.test(r.kind));
  const crossers = roads.filter(r =>
    !r.name || !MARKED_AVENUES.has(r.name)
      ? /^(primary|primary_link|secondary|tertiary|residential|unclassified|footway|pedestrian|cycleway)$/.test(r.kind)
      : false,
  );
  // A hit lies on both segments, so only segments whose bounding boxes reach a crossing region (and overlap
  // each other) can produce a site. Same visiting order as the full scan, so the result is identical.
  const segments: { c: Point; d: Point; minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
  for (const cross of crossers) {
    for (let j = 1; j < cross.points.length; j++) {
      const c = cross.points[j - 1]!, d = cross.points[j]!;
      const minX = Math.min(c[0], d[0]), maxX = Math.max(c[0], d[0]);
      const minZ = Math.min(c[1], d[1]), maxZ = Math.max(c[1], d[1]);
      if (boxTouchesCrossingRegion(minX, maxX, minZ, maxZ)) segments.push({ c, d, minX, maxX, minZ, maxZ });
    }
  }
  const sites: CrosswalkSite[] = [];
  for (const main of mains) {
    const w = roadWidth(main.kind);
    for (let i = 1; i < main.points.length; i++) {
      const a = main.points[i - 1]!, b = main.points[i]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.1) continue;
      const minX = Math.min(a[0], b[0]), maxX = Math.max(a[0], b[0]);
      const minZ = Math.min(a[1], b[1]), maxZ = Math.max(a[1], b[1]);
      if (!boxTouchesCrossingRegion(minX, maxX, minZ, maxZ)) continue;
      const dirX = (b[0] - a[0]) / len, dirZ = (b[1] - a[1]) / len;
      for (const s of segments) {
        if (s.maxX < minX || s.minX > maxX || s.maxZ < minZ || s.minZ > maxZ) continue;
        const hit = segmentHit(a, b, s.c, s.d);
        if (!hit) continue;
        const [x, z] = hit;
        if (!inCrossingRegion(x, z)) continue;
        if (sites.some(site => (site.x - x) ** 2 + (site.z - z) ** 2 < 22 * 22)) continue;
        sites.push({ x, z, dirX, dirZ, width: w });
      }
    }
  }
  crossingCache.set(roads, sites);
  return sites;
}

/** Drapes every road, path, centre line and crosswalk over the terrain. Free of three.js so a worker can run it. */
export function buildRoadGeometry(roads: Road[], meta: HeightmapMetadata, sampler: TerrainSampler): RoadGeometry[] {
  const batches = new Map<Surface, Batch>();
  const baseColors = Object.fromEntries(
    (Object.entries(colors) as [Surface, number][]).map(([s, hex]) => [s, linear(hex)]),
  ) as Record<Surface, Rgb>;
  const yellowPaint = linear(0xd8a836);
  const whitePaint = linear(0xede7d8);

  const getBatch = (surface: Surface): Batch => {
    let batch = batches.get(surface);
    if (!batch) {
      batch = { positions: [], normals: [], colors: [], indices: [], vertices: new Map() };
      batches.set(surface, batch);
    }
    return batch;
  };

  for (const road of roads) {
    const surface = roadSurface(road);
    const batch = getBatch(surface);
    const bias = SURFACE_BIAS[surface];
    drapeStrip(road.points, roadWidth(road.kind) * 0.5, 0, batch, meta, sampler, bias, baseColors[surface], LAYERS.surface);

    if (surface === 'asphalt' && road.name && MARKED_AVENUES.has(road.name) && /^(primary|secondary|tertiary)/.test(road.kind)) {
      for (const side of [-0.145, 0.145]) {
        drapeStrip(road.points, 0.055, side, batch, meta, sampler, bias + 0.004, yellowPaint, LAYERS.yellow);
      }
    }
  }

  const asphaltBatch = batches.get('asphalt');
  if (asphaltBatch) {
    const cwBias = SURFACE_BIAS.asphalt + 0.007;
    for (const site of findRoadCrossings(roads)) {
      const nx = -site.dirZ, nz = site.dirX;
      const halfSpan = Math.max(2.0, site.width * 0.42);
      const barHalfL = 1.25;
      const barHalfW = 0.22;
      for (let lat = -halfSpan + 0.5; lat <= halfSpan - 0.45; lat += 0.95) {
        const cx = site.x + nx * lat, cz = site.z + nz * lat;
        const p0: Point = [cx - site.dirX * barHalfL - nx * barHalfW, cz - site.dirZ * barHalfL - nz * barHalfW];
        const p1: Point = [cx + site.dirX * barHalfL - nx * barHalfW, cz + site.dirZ * barHalfL - nz * barHalfW];
        const p2: Point = [cx + site.dirX * barHalfL + nx * barHalfW, cz + site.dirZ * barHalfL + nz * barHalfW];
        const p3: Point = [cx - site.dirX * barHalfL + nx * barHalfW, cz - site.dirZ * barHalfL + nz * barHalfW];
        drapePolygon([p3, p2, p1, p0], asphaltBatch, meta, sampler, cwBias, whitePaint, LAYERS.crosswalk);
      }
    }
  }

  return [...batches].filter(([, batch]) => batch.indices.length).map(([surface, batch]) => ({
    surface,
    positions: new Float32Array(batch.positions),
    normals: new Float32Array(batch.normals),
    colors: new Float32Array(batch.colors),
    indices: new Uint32Array(batch.indices),
  }));
}
