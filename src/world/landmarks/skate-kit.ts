import type { LandmarkKit, Paint, V3 } from './kit';

/**
 * Shared street-skate helpers for the plaza/park builders. Every grindable edge
 * is rendered and registered with `kit.rail` from the same numbers.
 */

type Ground = (x: number, z: number) => number;

/**
 * Ground-hugging concrete skirt along a polyline edge at height `y`, sloping out to
 * the terrain `width` metres away along the outward normal. Sampled every ~1.5 m so
 * uneven lawn never pokes through and the far edge always tucks under the turf.
 */
export function apron(kit: LandmarkKit, g: Ground, a: [number, number], b: [number, number], y: number,
  out: [number, number], width: number, paint: Paint) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.ceil(len / 1.5));
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    const p0: [number, number] = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
    const p1: [number, number] = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
    const q0: [number, number] = [p0[0] + out[0] * width, p0[1] + out[1] * width];
    const q1: [number, number] = [p1[0] + out[0] * width, p1[1] + out[1] * width];
    kit.poly([[p0[0], y, p0[1]], [p1[0], y, p1[1]], [q1[0], g(...q1) - 0.04, q1[1]], [q0[0], g(...q0) - 0.04, q0[1]]], paint, [0, 1, 0]);
  }
}

/** Highest terrain over a local rectangle (sampled every `step` m). */
export function maxGround(g: Ground, x0: number, z0: number, x1: number, z1: number, step = 1): number {
  let m = -Infinity;
  for (let x = x0; x <= x1 + 1e-6; x += step) for (let z = z0; z <= z1 + 1e-6; z += step) m = Math.max(m, g(x, z));
  return m;
}

/** Lowest terrain over a local rectangle. */
export function minGround(g: Ground, x0: number, z0: number, x1: number, z1: number, step = 1): number {
  let m = Infinity;
  for (let x = x0; x <= x1 + 1e-6; x += step) for (let z = z0; z <= z1 + 1e-6; z += step) m = Math.min(m, g(x, z));
  return m;
}

/**
 * Round-tube street flatbar along X or Z: tube top at `y + height`, two grounded
 * square posts with welded foot plates set in from the ends. Registers the rail.
 */
export function flatbar(kit: LandmarkKit, a: [number, number], b: [number, number], y: number, height: number,
  steel: Paint, label: string) {
  const top = y + height;
  const tube = 0.065;
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  const ux = dx / len, uz = dz / len;
  kit.beam([a[0], top - tube / 2, a[1]], [b[0], top - tube / 2, b[1]], tube, steel);
  for (const t of [0.35, len - 0.35]) {
    const px = a[0] + ux * t, pz = a[1] + uz * t;
    kit.beam([px, y - 0.25, pz], [px, top - tube, pz], 0.06, steel);
    kit.box([px - 0.16, y, pz - 0.16], [px + 0.16, y + 0.018, pz + 0.16], steel);
  }
  for (const [ex, ez] of [a, b]) kit.box([ex - 0.04, top - tube, ez - 0.04], [ex + 0.04, top, ez + 0.04], steel);
  kit.rail([a[0], top, a[1]], [b[0], top, b[1]], 'rail', label);
}

/**
 * Rectangular ledge / manual pad from (x0,z0)-(x1,z1) standing `height` above `y`,
 * with angle-iron coping on the two long edges (both registered as ledges).
 */
export function ledgeBox(kit: LandmarkKit, x0: number, z0: number, x1: number, z1: number, y: number, height: number,
  body: Paint, top: Paint, coping: Paint, label: string, sinkTo = y - 0.3) {
  const h = y + height;
  kit.box([x0, sinkTo, z0], [x1, h, z1], body, { top });
  const alongX = x1 - x0 >= z1 - z0;
  const c = 0.06;
  if (alongX) {
    for (const z of [z0, z1]) {
      kit.box([x0, h - c, z - 0.012], [x1, h + 0.006, z + 0.012], coping);
      const zi = z === z0 ? z0 + 0.04 : z1 - 0.04;
      kit.rail([x0 + 0.05, h + 0.006, zi], [x1 - 0.05, h + 0.006, zi], 'ledge', label);
    }
  } else {
    for (const x of [x0, x1]) {
      kit.box([x - 0.012, h - c, z0], [x + 0.012, h + 0.006, z1], coping);
      const xi = x === x0 ? x0 + 0.04 : x1 - 0.04;
      kit.rail([xi, h + 0.006, z0 + 0.05], [xi, h + 0.006, z1 - 0.05], 'ledge', label);
    }
  }
}

/** Point on segment helper. */
export function lerp3(a: V3, b: V3, t: number): V3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
