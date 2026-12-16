import clip from 'polygon-clipping';
import type { BuildingFootprint, Point, Polygon, RoadsPathsData } from '../src/world/geodata';
import { roadWidth } from '../src/world/terrain-roads';
import type { Footprint } from './buildings';
import { centre, contains, rotation } from './geometry';
import { xMin, xMax, zMin, zMax } from './geography';

type Structure = NonNullable<BuildingFootprint['structure']>;
type Road = RoadsPathsData['roads'][number];

// Only these reviewed crossings are public passages. A path terminating at a
// doorway elsewhere must never cut an opening through the entire building.
const passages: Record<string, number[]> = {
  'way/147156703': [131281256, 1451255237, 1563606282], // Tobin
  'way/1458778019': [1458778021], // covered downtown walkway
  'way/217243052': [731143323], // bank drive-through
  'way/184350144': [1429362238, 1429362241, 1429362242, 1429362239, 1429362243, 1503641512, 1449568673], // Hampden
  'way/184350151': [1429370013, 1429370310, 1429370313, 1429370312], // MacKimmie
  'way/216996568': [1558650280], // Hamlin
  'way/266763173': [1457646018], // Crampton
};

export function boundarySliver([ring]: Polygon) {
  const xs = ring!.map((p) => p[0]),
    zs = ring!.map((p) => p[1]);
  return (
    [
      [xs, xMin, xMax],
      [zs, zMin, zMax],
    ] as const
  ).some(([coords, min, max]) => {
    const lo = Math.min(...coords),
      hi = Math.max(...coords);
    return hi - lo < 1 && (lo < min + 0.06 || hi > max - 0.06);
  });
}

function corridor(a: Point, b: Point, radius: number): Polygon {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    scale = radius / (Math.hypot(dx, dz) || 1);
  const u = dx * scale,
    v = dz * scale;
  return [
    [
      [a[0] - u + v, a[1] - v - u],
      [b[0] + u + v, b[1] + v - u],
      [b[0] + u - v, b[1] + v + u],
      [a[0] - u - v, a[1] - v + u],
    ],
  ];
}

function cutPassages(polygon: Polygon, roads: Road[], ids: number[]): Structure {
  const cuts: Polygon[] = [];
  for (const id of ids) {
    const road = roads.find((r) => r.id === 'way/' + id);
    if (!road) throw new Error('Missing crossing ' + id);
    road.points
      .slice(1)
      .forEach((p, i) => cuts.push(corridor(road.points[i]!, p, roadWidth(road.kind) / 2 + 0.55)));
  }
  const solids = clip.difference(polygon, ...cuts).map((poly) => poly.map((r) => r.slice(0, -1)));
  return { kind: 'passage', solids };
}

export function openStructure({ id, tags, polygon }: Footprint, roads: Road[]): Structure | undefined {
  if (passages[id]) return cutPassages(polygon, roads, passages[id]);
  if (tags.building === 'bridge' || Number(tags['building:min_level'] ?? tags.min_level) > 0)
    return { kind: 'bridge', solids: [] };
  const kind =
    tags['generator:source'] === 'solar'
      ? 'solar'
      : tags.shelter_type === 'public_transport'
        ? 'bus'
        : tags.shelter_type === 'dugout'
          ? 'dugout'
          : tags.name === 'Orchard Hill Pavilion'
            ? 'pavilion'
            : tags.building === 'roof'
              ? 'canopy'
              : undefined;
  if (!kind) return;
  const [x, z] = centre(polygon),
    angle = rotation(polygon),
    c = Math.cos(angle),
    s = Math.sin(angle);
  const u = ([px, pz]: Point) => (px - x) * c - (pz - z) * s;
  const v = ([px, pz]: Point) => (px - x) * s + (pz - z) * c;
  // Shelter outlines are slightly skewed. Fit the back and posts to the
  // narrowest corner instead of projecting beyond the eaves.
  const corners = polygon[0]!;
  const shelter = kind !== 'solar' && kind !== 'canopy';
  const extent = (axis: (p: Point) => number) =>
    shelter ? Math.min(...corners.map((p) => Math.abs(axis(p)))) : Math.max(...corners.map(axis));
  const a = extent(u),
    w = extent(v);
  const point = (i: number, j: number): Point => [
    +(x + c * i + s * j).toFixed(2),
    +(z - s * i + c * j).toFixed(2),
  ];
  const solids: Polygon[] = [];
  const box = (i: number, j: number, du: number, dv: number) => {
    solids.push([[point(i - du, j - dv), point(i + du, j - dv), point(i + du, j + dv), point(i - du, j + dv)]]);
  };
  if (kind === 'solar' || kind === 'canopy') {
    // Keep columns out of mapped aisles. Test nearby alternatives before skipping a post.
    const paths: Polygon[] = [];
    for (const road of roads)
      for (let k = 1; k < road.points.length; k++) {
        const p = road.points[k - 1]!,
          q = road.points[k]!;
        if (
          Math.min(p[0], q[0]) > x + a + 10 ||
          Math.max(p[0], q[0]) < x - a - 10 ||
          Math.min(p[1], q[1]) > z + a + 10 ||
          Math.max(p[1], q[1]) < z - a - 10
        )
          continue;
        paths.push(corridor(p, q, roadWidth(road.kind) / 2 + 0.6));
      }
    const count = Math.max(2, Math.ceil((2 * a) / 13));
    for (let i = 0; i < count; i++)
      for (const side of [-1, 1]) {
        const along = ((2 * (i + 0.5)) / count - 1) * a;
        for (const offset of [0, 2, -2, 4, -4]) {
          const px = along + offset,
            pz = side * w * 0.7,
            p = point(px, pz);
          if (Math.abs(px) > a - 0.3 || !contains(p, polygon) || paths.some((path) => contains(p, path))) continue;
          box(px, pz, 0.14, 0.14);
          break;
        }
      }
  } else {
    // The two dugouts face the infield. Bus benches face the nearest street.
    let back = id === 'way/213384186' ? -1 : 1;
    if (kind === 'bus') {
      let best = Infinity;
      for (const road of roads) {
        if (!['primary', 'secondary', 'tertiary', 'residential', 'service', 'unclassified'].includes(road.kind))
          continue;
        for (let i = 1; i < road.points.length; i++) {
          const p = road.points[i - 1]!,
            q = road.points[i]!,
            dx = q[0] - p[0],
            dz = q[1] - p[1];
          const t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz || 1)));
          const near: Point = [p[0] + dx * t, p[1] + dz * t],
            d = Math.hypot(x - near[0], z - near[1]);
          if (d < best) {
            best = d;
            back = v(near) > 0 ? -1 : 1;
          }
        }
      }
    }
    box(0, back * (w - 0.12), a - 0.15, 0.08);
    for (const side of [-1, 1]) box(side * (a - 0.18), -back * (w - 0.18), 0.09, 0.09);
    if (kind === 'pavilion') {
      for (const offset of [-0.5, 0, 0.5]) box(a * offset, -back * (w - 0.18), 0.1, 0.1);
    } else {
      const seatDepth = Math.min(0.22, w * 0.42);
      box(0, back * (w - 0.24 - seatDepth), Math.min(a * 0.72, 3.8), seatDepth);
    }
  }
  return { kind, solids };
}
