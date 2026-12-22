import type { Point, Polygon } from '../geodata';
import type { TerrainData } from '../load-terrain';
import { entranceAprons } from '../landmarks';
import { PLAZAS } from '../terrain-landcover';
import { roadWidth } from '../terrain-roads';

/** Marks which 2 m cells of the campus grow grass: everything clear of buildings, paths, water, courts and props. */
export function buildLawnMask(data: Pick<TerrainData, 'buildings' | 'zones' | 'roadsPaths'> & { campus: Pick<TerrainData['campus'], 'metadata'> },
  clearings: readonly Point[], hardscape: readonly Polygon[]) {
  const { xMin, zMin, width, height, stepX, stepZ } = data.campus.metadata;
  const cell = 2;
  const cols = Math.ceil(((width - 1) * stepX) / cell) + 1;
  const rows = Math.ceil(((height - 1) * stepZ) / cell) + 1;
  const mask = new Uint8Array(cols * rows).fill(1);

  const blockSegment = (a: Point, b: Point, radius: number) => {
    const [ax, az] = a, dx = b[0] - ax, dz = b[1] - az, lenSq = dx * dx + dz * dz, rSq = radius * radius;
    const c0 = Math.max(0, Math.floor((Math.min(ax, b[0]) - radius - xMin) / cell));
    const c1 = Math.min(cols - 1, Math.ceil((Math.max(ax, b[0]) + radius - xMin) / cell));
    const r0 = Math.max(0, Math.floor((Math.min(az, b[1]) - radius - zMin) / cell));
    const r1 = Math.min(rows - 1, Math.ceil((Math.max(az, b[1]) + radius - zMin) / cell));
    for (let row = r0; row <= r1; row++) {
      const pz = zMin + row * cell - az;
      for (let col = c0, i = row * cols + c0; col <= c1; col++, i++) {
        if (!mask[i]) continue;
        const px = xMin + col * cell - ax;
        const t = lenSq ? Math.max(0, Math.min(1, (px * dx + pz * dz) / lenSq)) : 0;
        const ex = px - t * dx, ez = pz - t * dz;
        if (ex * ex + ez * ez < rSq) mask[i] = 0;
      }
    }
  };

  // One row at a time: the outline's crossings, sorted, bound the filled spans. Holes toggle the span off again.
  const blockPolygon = (poly: Polygon, pad = 0) => {
    const outer = poly[0];
    if (!outer?.length) return;
    let top = Infinity, bottom = -Infinity;
    for (const p of outer) { top = Math.min(top, p[1]); bottom = Math.max(bottom, p[1]); }
    const r0 = Math.max(0, Math.floor((top - zMin) / cell)), r1 = Math.min(rows - 1, Math.ceil((bottom - zMin) / cell));
    const crossings: number[] = [];
    for (let row = r0; row <= r1; row++) {
      const z = zMin + row * cell;
      crossings.length = 0;
      for (const ring of poly) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [ax, az] = ring[i]!, [bx, bz] = ring[j]!;
        if ((az > z) !== (bz > z)) crossings.push(ax + ((bx - ax) * (z - az)) / (bz - az));
      }
      crossings.sort((a, b) => a - b);
      for (let i = 0; i + 1 < crossings.length; i += 2) {
        const from = Math.max(0, Math.ceil((crossings[i]! - xMin) / cell));
        const to = Math.min(cols, Math.ceil((crossings[i + 1]! - xMin) / cell));
        if (to > from) mask.fill(0, row * cols + from, row * cols + to);
      }
    }
    if (pad > 0) for (const ring of poly) ring.forEach((p, i) => blockSegment(p, ring[(i + 1) % ring.length]!, pad));
  };

  for (const b of [...data.buildings, ...data.zones.landmarkFootprints]) blockPolygon(b.polygon, 2.2);
  for (const c of data.zones.treeClearings ?? []) blockPolygon(c, 0);
  for (const shape of hardscape) blockPolygon(shape, 0.55);
  for (const p of data.roadsPaths.pond) blockPolygon(p, 1.8);
  for (const field of Object.values(data.zones.athleticFields ?? {})) blockPolygon(field, 1.1);
  for (const zone of data.zones.discoveryZones ?? []) {
    const plaza = PLAZAS[zone.id];
    if (plaza) for (const ring of zone.polygon) ring.forEach((p, i) => blockSegment(p, ring[(i + 1) % ring.length]!, plaza.width / 2 + 1.2));
    if (zone.id === 'southwest-basketball-court') blockPolygon(zone.polygon, 0.6);
  }
  for (const [from, to] of entranceAprons(data.zones)) blockSegment(from, to, 2.8);
  const dt = data.zones.discoveryZones?.find(z => z.id === 'downtown-strip');
  if (dt) blockPolygon(dt.polygon, 8);
  for (const r of data.roadsPaths.roads) {
    const extra = r.kind === 'pedestrian' ? 4.2 : 1.0;
    const radius = roadWidth(r.kind) / 2 + extra;
    for (let i = 1; i < r.points.length; i++) blockSegment(r.points[i - 1]!, r.points[i]!, radius);
  }
  for (const [cx, cz] of clearings) blockSegment([cx, cz], [cx, cz], 3.4);

  return (x: number, z: number) => {
    const col = Math.round((x - xMin) / cell);
    const row = Math.round((z - zMin) / cell);
    if (col < 0 || col >= cols || row < 0 || row >= rows) return false;
    return mask[row * cols + col] === 1;
  };
}
