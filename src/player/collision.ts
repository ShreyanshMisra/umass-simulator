import type { Point, Polygon } from '../world/geodata';
import { ringDistance } from '../world/terrain-sampler';

type Edge = { a: Point; b: Point };
const cellSize = 20;
const skin = 0.002;

/** Static footprint edges are shared across buckets. Ring winding is immaterial. */
export class SpatialHash {
  private cells = new Map<string, Edge[]>();
  private areas = new Map<string, Polygon[]>();
  constructor(
    polygons: Polygon[],
    private boundary?: Point[],
  ) {
    for (const polygon of polygons) {
      const outer = polygon[0];
      if (!outer?.length) continue;
      const xs = outer.map(p => p[0]), zs = outer.map(p => p[1]);
      this.visit([Math.min(...xs),Math.min(...zs)], [Math.max(...xs),Math.max(...zs)], 0, key => {
        const bucket = this.areas.get(key);
        if (bucket) bucket.push(polygon); else this.areas.set(key,[polygon]);
      });
    }
    const rings = polygons.flat();
    if (boundary) rings.push(boundary);
    for (const ring of rings)
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length]!;
        if (a[0] === b[0] && a[1] === b[1]) return;
        const edge = { a, b };
        this.visit(a, b, 0, (key) => {
          const bucket = this.cells.get(key);
          if (bucket) bucket.push(edge);
          else this.cells.set(key, [edge]);
        });
      });
  }
  private visit(a: Point, b: Point, radius: number, fn: (key: string) => void) {
    for (
      let i = Math.floor((Math.min(a[0], b[0]) - radius) / cellSize);
      i <= (Math.max(a[0], b[0]) + radius) / cellSize;
      i++
    )
      for (
        let j = Math.floor((Math.min(a[1], b[1]) - radius) / cellSize);
        j <= (Math.max(a[1], b[1]) + radius) / cellSize;
        j++
      )
        fn(i + ',' + j);
  }
  canStand(x: number, z: number, radius: number) {
    if (this.boundary && ringDistance(x, z, this.boundary) < radius) return false;
    let clear = true;
    this.visit([x,z],[x,z],radius,key => {
      if (!clear) return;
      clear = !(this.areas.get(key) ?? []).some(([outer,...holes]) => outer &&
        ringDistance(x,z,outer) >= -radius && !holes.some(ring => ringDistance(x,z,ring) > radius));
    });
    return clear;
  }
  hit(x: number, z: number, dx: number, dz: number, radius: number) {
    let t = 1,
      nx = 0,
      nz = 0;
    const length2 = dx * dx + dz * dz;
    const seen = new Set<Edge>();
    const record = (time: number, normalX: number, normalZ: number) => {
      if (time >= -1e-8 && time < t && dx * normalX + dz * normalZ < -1e-9) {
        t = Math.max(0, time);
        nx = normalX;
        nz = normalZ;
      }
    };
    if (length2 > 0)
      this.visit([x, z], [x + dx, z + dz], radius, (key) => {
        for (const edge of this.cells.get(key) ?? []) {
          if (seen.has(edge)) continue;
          seen.add(edge);
          const { a, b } = edge,
            ex = b[0] - a[0],
            ez = b[1] - a[1],
            length = Math.hypot(ex, ez);
          const ux = -ez / length,
            uz = ex / length,
            approach = dx * ux + dz * uz;
          const separation = (x - a[0]) * ux + (z - a[1]) * uz;
          if (Math.abs(approach) > 1e-10) {
            const side = approach < 0 ? 1 : -1;
            const time = (side * radius - separation) / approach;
            const along = (x + dx * time - a[0]) * ex + (z + dz * time - a[1]) * ez;
            if (along >= 0 && along <= length * length) record(time, side * ux, side * uz);
          }
          for (const [cx, cz] of [a, b]) {
            const ox = x - cx,
              oz = z - cz,
              dot = ox * dx + oz * dz;
            const disc = dot * dot - length2 * (ox * ox + oz * oz - radius * radius);
            if (disc < 0) continue;
            const time = (-dot - Math.sqrt(disc)) / length2;
            record(time, (ox + dx * time) / radius, (oz + dz * time) / radius);
          }
        }
      });
    return { t, nx, nz };
  }
  move(x: number, z: number, dx: number, dz: number, radius: number): Point {
    for (let i = 0; i < 4 && Math.hypot(dx, dz) > 1e-7; i++) {
      const { t, nx, nz } = this.hit(x, z, dx, dz, radius);
      if (t === 1) return [x + dx, z + dz];
      const advance = Math.max(0, t - skin / Math.hypot(dx, dz));
      x += dx * advance;
      z += dz * advance;
      const normal = dx * nx + dz * nz;
      dx = (dx - normal * nx) * (1 - t);
      dz = (dz - normal * nz) * (1 - t);
    }
    return [x, z];
  }
}
