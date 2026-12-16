import type { Point, Polygon, RoadsPathsData } from '../src/world/geodata';
import { ringDistance } from '../src/world/terrain-sampler';
import { roadWidth } from '../src/world/terrain-roads';

type Segment = { a: Point; b: Point; width: number; road: string };
type Parked = { x: number; z: number; sin: number; cos: number };
function overlaps(a: Parked, b: Parked) {
  // Project both car rectangles onto their width and length axes (separating axis test).
  for (const [ux, uz] of [[a.cos, -a.sin], [a.sin, a.cos], [b.cos, -b.sin], [b.sin, b.cos]] as const) {
    const extent = (v: Parked) => Math.abs(ux * v.cos - uz * v.sin) + 2.35 * Math.abs(ux * v.sin + uz * v.cos);
    if (Math.abs((a.x - b.x) * ux + (a.z - b.z) * uz) >= extent(a) + extent(b)) return false;
  }
  return true;
}
type Grid<T> = Map<string, T[]>;
const cell = 20;
function register<T>(grid: Grid<T>, points: Point[], value: T, pad = 0) {
  const xs = points.map(p => p[0]), zs = points.map(p => p[1]);
  for (let i = Math.floor((Math.min(...xs) - pad) / cell); i <= Math.floor((Math.max(...xs) + pad) / cell); i++)
    for (let j = Math.floor((Math.min(...zs) - pad) / cell); j <= Math.floor((Math.max(...zs) + pad) / cell); j++) {
      const key = i + ',' + j;
      const items = grid.get(key);
      if (items) items.push(value); else grid.set(key, [value]);
    }
}
function nearby<T>(grid: Grid<T>, x: number, z: number) {
  return grid.get(Math.floor(x / cell) + ',' + Math.floor(z / cell)) ?? [];
}
function dist(x: number, z: number, { a, b }: Segment) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}
function inside(x: number, z: number, polygon: Polygon, margin = 0) {
  return ringDistance(x, z, polygon[0]!) > margin && !polygon.slice(1).some(h => ringDistance(x, z, h) >= -margin);
}

/** Fill parking bays in pairs of facing rows with a driving aisle between pairs. */
export function parkCars(lots: Polygon[], roads: RoadsPathsData['roads'], blockers: Polygon[]) {
  const streets: Grid<Segment> = new Map(), obstacles: Grid<Polygon> = new Map(), occupied: Grid<Parked> = new Map();
  for (const polygon of blockers) register(obstacles, polygon[0]!, polygon, 3);
  for (const road of roads) for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1]!, b = road.points[i]!, width = roadWidth(road.kind) / 2;
    register(streets, [a, b], { a, b, width, road: road.id }, width + 4);
  }
  const cars: [number, number, number][] = [];
  function park(x: number, z: number, yaw: number, lot?: Polygon, curb?: string) {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const car = { x, z, sin: s, cos: c };
    if (nearby(occupied, x, z).some(other => overlaps(car, other))) return;
    // A slim canopy post can fall entirely between the six perimeter samples.
    if (nearby(obstacles,x,z).some(p => p[0]!.some(([px,pz]) =>
      Math.abs((px-x)*c-(pz-z)*s) < 1.14 && Math.abs((px-x)*s+(pz-z)*c) < 2.5))) return;
    for (const u of [-0.98, 0.98]) for (const v of [-2.35, 0, 2.35]) {
      const px = x + c * u + s * v, pz = z - s * u + c * v;
      if (lot && !inside(px, pz, lot, 0.15)) return;
      if (nearby(streets, px, pz).some(r => r.road !== curb && dist(px, pz, r) < r.width + 0.25)) return;
      if (nearby(obstacles, px, pz).some(p => inside(px, pz, p, -0.3))) return;
    }
    register(occupied, [[x, z]], car, 5.2);
    cars.push([Math.round(x * 10) / 10, Math.round(z * 10) / 10, Math.round(yaw * 1000) / 1000]);
  }
  for (const lot of lots) {
    const ring = lot[0]!;
    let angle = 0, longest = 0;
    ring.forEach(([x, z], i) => {
      const [bx, bz] = ring[(i + 1) % ring.length]!;
      const length = Math.hypot(bx - x, bz - z);
      if (length > longest) { longest = length; angle = Math.atan2(bz - z, bx - x); }
    });
    const c = Math.cos(angle), s = Math.sin(angle);
    const us = ring.map(([x, z]) => x * c + z * s), vs = ring.map(([x, z]) => -x * s + z * c);
    const hi = Math.max(...us), top = Math.max(...vs);
    for (let u = Math.min(...us) + 1.45; u <= hi - 1.25; u += 2.85)
      for (let v = Math.min(...vs) + 2.65; v <= top - 2.5; v += 16.4) {
        park(u * c - v * s, u * s + v * c, -angle, lot);
        park(u * c - (v + 5.15) * s, u * s + (v + 5.15) * c, Math.PI - angle, lot);
      }
  }
  for (const road of roads) {
    if (!road.name || !['residential', 'tertiary', 'secondary', 'unclassified'].includes(road.kind)) continue;
    for (let i = 1; i < road.points.length; i++) {
      const [x, z] = road.points[i - 1]!, [bx, bz] = road.points[i]!;
      const length = Math.hypot(bx - x, bz - z), yaw = Math.atan2(bx - x, bz - z);
      const offset = roadWidth(road.kind) / 2 + 0.55;
      for (let t = 8; t < length - 7; t += 14) {
        const side = (i + Math.floor(t / 14)) % 2 ? 1 : -1;
        park(x + (bx - x) * t / length + side * Math.cos(yaw) * offset,
          z + (bz - z) * t / length - side * Math.sin(yaw) * offset, yaw + (side > 0 ? 0 : Math.PI), undefined, road.id);
      }
    }
  }
  return cars;
}
