import type { Point, Polygon } from '../geodata';
import type { TerrainData } from '../load-terrain';
import { roadWidth } from '../terrain-roads';

export function autumnRandom(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function inside(x: number, z: number, ring: Point[]) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i]!,
      [bx, bz] = ring[j]!;
    if ((az > z) !== (bz > z) && x < ax + ((bx - ax) * (z - az)) / (bz - az)) hit = !hit;
  }
  return hit;
}

type PlacementData = Pick<TerrainData, 'roadsPaths' | 'buildings' | 'zones' | 'canopyTrees'> & {
  campus: Pick<TerrainData['campus'], 'metadata'>;
};

// Assign a single candidate to each cell, then apply baked exclusions and density weights.
export function forestSites(data: PlacementData, clearings: readonly Point[] = []) {
  const { xMin, zMin, width, height, stepX, stepZ } = data.campus.metadata;
  const cell = 13,
    cols = Math.floor(((width - 1) * stepX) / cell),
    rows = Math.floor(((height - 1) * stepZ) / cell);
  const random = autumnRandom(1863);
  const sites = Array.from({ length: cols * rows }, (_, i) => ({
    x: xMin + ((i % cols) + 0.2 + random() * 0.6) * cell,
    z: zMin + (Math.floor(i / cols) + 0.2 + random() * 0.6) * cell,
    canopyHeight: 0,
    weight: 1,
    blocked: false,
    rank: -Math.log(1 - random()),
  }));
  function cellAt(x: number, z: number) {
    const col = Math.floor((x - xMin) / cell);
    const row = Math.floor((z - zMin) / cell);
    if (col >= 0 && col < cols && row >= 0 && row < rows) return sites[row * cols + col];
  }
  for (const [x, z, height] of data.canopyTrees ?? []) {
    const site = cellAt(x, z);
    if (site && height > site.canopyHeight) Object.assign(site, { x, z, canopyHeight: height });
  }
  for (const [x, z] of data.zones.mappedTrees ?? []) {
    const site = cellAt(x, z);
    if (!site) continue;
    // Keep mapped trunks; only borrow a nearby crown measurement.
    if (Math.hypot(x - site.x, z - site.z) > cell / 2) site.canopyHeight = 0;
    Object.assign(site, { x, z, rank: 0 });
  }
  type Site = (typeof sites)[number];
  function visit(left: number, top: number, right: number, bottom: number, fn: (s: Site) => void) {
    const firstRow = Math.max(0, Math.floor((top - zMin) / cell));
    const lastRow = Math.min(rows - 1, Math.floor((bottom - zMin) / cell));
    const firstCol = Math.max(0, Math.floor((left - xMin) / cell));
    const lastCol = Math.min(cols - 1, Math.floor((right - xMin) / cell));
    for (let row = firstRow; row <= lastRow; row++) {
      for (let col = firstCol; col <= lastCol; col++) fn(sites[row * cols + col]!);
    }
  }
  function segment(a: Point, b: Point, radius: number, fringe = 0) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      lengthSq = dx * dx + dz * dz;
    const span = radius + fringe;
    visit(
      Math.min(a[0], b[0]) - span,
      Math.min(a[1], b[1]) - span,
      Math.max(a[0], b[0]) + span,
      Math.max(a[1], b[1]) + span,
      (s) => {
        if (s.blocked) return;
        const t = lengthSq
          ? Math.max(0, Math.min(1, ((s.x - a[0]) * dx + (s.z - a[1]) * dz) / lengthSq))
          : 0;
        const distanceSq = (s.x - a[0] - t * dx) ** 2 + (s.z - a[1] - t * dz) ** 2;
        if (distanceSq < radius * radius) s.blocked = true;
        else if (fringe && distanceSq < span * span) s.weight = Math.max(s.weight, 5);
      },
    );
  }
  function polygon(shape: Polygon, woodland = false) {
    const [ring, ...holes] = shape;
    if (!ring?.length) return;
    const xs = ring.map((p) => p[0]),
      zs = ring.map((p) => p[1]);
    visit(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), (s) => {
      if (s.blocked || !inside(s.x, s.z, ring) || holes.some((h) => inside(s.x, s.z, h))) return;
      if (woodland) s.weight = 10;
      else s.blocked = true;
    });
    if (!woodland)
      for (const edge of shape) edge.forEach((p, i) => segment(p, edge[(i + 1) % edge.length]!, 4));
  }
  for (const zone of data.zones.zones) if (zone.kind === 'woodland') polygon(zone.polygon, true);
  for (const footprint of [...data.buildings, ...data.zones.landmarkFootprints])
    polygon(footprint.polygon);
  for (const clearing of data.zones.treeClearings ?? []) polygon(clearing);
  for (const pond of data.roadsPaths.pond) {
    polygon(pond);
    const shore = pond[0]!;
    shore.forEach((p, i) => segment(p, shore[(i + 1) % shore.length]!, 3, 28));
  }
  for (const way of data.roadsPaths.roads)
    for (let i = 1; i < way.points.length; i++)
      segment(
        way.points[i - 1]!,
        way.points[i]!,
        roadWidth(way.kind) / 2 + 2,
        way.name === 'North Pleasant Street' ? 10 : 0,
      );
  for (const p of clearings) segment(p, p, 7);
  // Prefer surveyed trunks and measured crowns across the whole map. Woodland
  // density weights guide the procedural fill where the survey has gaps.
  function priority(site: Site) {
    if (site.rank === 0) return 0;
    return site.canopyHeight > 0 ? 1 : 2;
  }
  return sites
    .filter(s => !s.blocked)
    .sort((a, b) => priority(a) - priority(b) ||
      (a.canopyHeight > 0 ? a.rank - b.rank : a.rank / a.weight - b.rank / b.weight))
    .slice(0, 3600);
}
