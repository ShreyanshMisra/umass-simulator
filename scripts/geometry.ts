import clip from 'polygon-clipping';
import type { Position } from 'geojson';
import type { Point, Polygon } from '../src/world/geodata';
import { project, xMax, xMin, zMax, zMin } from './geography';

const extent: Polygon = [[[xMin, zMin], [xMax, zMin], [xMax, zMax], [xMin, zMax]]];
export const round = (n: number) => Math.round(n * 10) / 10;
const rounded = ([x, z]: Point): Point => [round(x), round(z)];
const equal = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1];
const inside = ([x, z]: Point) => x >= xMin && x <= xMax && z >= zMin && z <= zMax;
const local = (p: Position) => project(p[0]!, p[1]!);

function openRing(raw: Point[]): Point[] {
  const ring = raw.map(rounded).filter((p, i, all) => i === 0 || !equal(p, all[i - 1]!));
  if (ring.length && equal(ring[0]!, ring[ring.length - 1]!)) ring.pop();
  return ring;
}

export function clipPolygon(rings: Position[][]): Polygon[] {
  const polygon = rings.map(r => r.map(local));
  const pieces = polygon.every(r => r.every(inside)) ? [polygon] : clip.intersection(polygon, extent);
  return pieces.flatMap(piece => {
    const [outer, ...holes] = piece.map(openRing);
    if (!outer || outer.length < 3) return [];
    return [[outer, ...holes.filter(h => h.length >= 3)]];
  });
}

// Clip each line segment against the rectangle before rounding. A way can leave
// and re-enter the map several times, producing disconnected paths.
export function clipLine(coords: Position[]): Point[][] {
  const points = coords.map(local);
  const runs: Point[][] = [];
  let run: Point[] = [];
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1]!, [bx, bz] = points[i]!;
    const dx = bx - ax, dz = bz - az;
    let enter = 0, leave = 1;
    const edges: Point[] = [[-dx, ax - xMin], [dx, xMax - ax], [-dz, az - zMin], [dz, zMax - az]];
    for (const [p, q] of edges) {
      if (p < 0) enter = Math.max(enter, q / p);
      else if (p > 0) leave = Math.min(leave, q / p);
      else if (q < 0) leave = -1;
    }
    if (enter >= leave) { run = []; continue; }
    const start = rounded([ax + dx * enter, az + dz * enter]);
    const end = rounded([ax + dx * leave, az + dz * leave]);
    if (equal(start, end)) continue;
    if (!run.length || !equal(run[run.length - 1]!, start)) { run = [start]; runs.push(run); }
    run.push(end);
  }
  return runs;
}

function insideRing([x, z]: Point, ring: Point[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i]!, [bx, bz] = ring[j]!;
    if ((az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az)) hit = !hit;
  }
  return hit;
}

export function contains(p: Point, polygon: Polygon): boolean {
  return insideRing(p, polygon[0]!) && !polygon.slice(1).some(hole => insideRing(p, hole));
}

/** Area-weighted footprint centroid, subtracting holes independent of winding. */
export function centre(polygon: Polygon): Point {
  let x = 0, z = 0, area = 0;
  for (const [index, ring] of polygon.entries()) {
    let twiceArea = 0, sumX = 0, sumZ = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
      const cross = a[0] * b[1] - b[0] * a[1];
      twiceArea += cross;
      sumX += (a[0] + b[0]) * cross;
      sumZ += (a[1] + b[1]) * cross;
    }
    const weight = Math.sign(twiceArea) * (index === 0 ? 1 : -1);
    x += weight * sumX; z += weight * sumZ; area += weight * twiceArea;
  }
  return area > 0 ? rounded([x / (3 * area), z / (3 * area)]) : polygon[0]![0]!;
}

/** Three.js Y rotation aligning a model's +X axis with the longest exterior wall, modulo pi. */
export function rotation(polygon: Polygon): number {
  const ring = polygon[0]!;
  let longest = 0, angle = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    const dx = b[0] - a[0], dz = b[1] - a[1];
    if (dx * dx + dz * dz > longest) {
      longest = dx * dx + dz * dz;
      angle = (Math.atan2(-dz, dx) + Math.PI) % Math.PI;
    }
  }
  return Math.round(angle * 1e6) / 1e6;
}
