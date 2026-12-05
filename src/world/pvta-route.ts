import { PVTA_CENTERLINE, PVTA_STOPS } from './pvta-route-data';
import type { Point } from './geodata';

const DWELL = 5;
const CRUISE = 13;
const ACCEL = 2.2;
const LANE_OFFSET = 1.75;
const wrap = (value: number, total: number) => ((value % total) + total) % total;
const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const span = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Rounded intersections over the baked OSM centerline, with distance-based sampling. */
export function createPvtaRoute() {
  const points: Point[] = [];
  const stopSamples = new Map<number, number>();
  PVTA_CENTERLINE.forEach((vertex, i, vertices) => {
    const prev = vertices[wrap(i - 1, vertices.length)]!;
    const next = vertices[wrap(i + 1, vertices.length)]!;
    const trim = Math.min(4.5, span(vertex, prev) * 0.28, span(vertex, next) * 0.28);
    const begin = lerp(vertex, prev, trim / span(vertex, prev));
    const end = lerp(vertex, next, trim / span(vertex, next));
    for (let tick = 0; tick <= 4; tick++) {
      const t = tick / 4;
      if (tick === 2) stopSamples.set(i, points.length);
      points.push(lerp(lerp(begin, vertex, t), lerp(vertex, end, t), t));
    }
  });
  const lengths = [0];
  for (let i = 0; i < points.length; i++) lengths.push(lengths[i]! + span(points[i]!, points[(i + 1) % points.length]!));
  const length = lengths[lengths.length - 1]!;
  const stops = PVTA_STOPS.map(({ name, vertex }) => ({ name, distance: lengths[stopSamples.get(vertex)!]! }));

  function centerAt(distance: number) {
    const d = wrap(distance, length);
    let lo = 0, hi = points.length;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (lengths[mid]! <= d) lo = mid;
      else hi = mid;
    }
    return lerp(points[lo]!, points[(lo + 1) % points.length]!, (d - lengths[lo]!) / (lengths[hi]! - lengths[lo]!));
  }

  function positionAt(distance: number) {
    const [cx, cz] = centerAt(distance);
    const [ax, az] = centerAt(distance - 2.8);
    const [bx, bz] = centerAt(distance + 2.8);
    const norm = Math.hypot(bx - ax, bz - az) || 1;
    const fx = (bx - ax) / norm, fz = (bz - az) / norm;
    return { x: cx - fz * LANE_OFFSET, z: cz + fx * LANE_OFFSET, fx, fz };
  }

  let cycle = 0;
  const legs = stops.map((stop, i) => {
    const next = stops[(i + 1) % stops.length]!;
    const distance = wrap(next.distance - stop.distance, length);
    const speed = Math.min(CRUISE, Math.sqrt(distance * ACCEL));
    const ramp = speed / ACCEL;
    const cruise = Math.max(0, (distance - speed * ramp) / speed);
    const drive = ramp * 2 + cruise;
    const start = cycle;
    cycle += DWELL + drive;
    return { stop, start, distance, speed, ramp, cruise, drive };
  });

  function atTime(seconds: number) {
    const time = wrap(seconds, cycle);
    let lo = 0, hi = legs.length;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (time >= legs[mid]!.start) lo = mid;
      else hi = mid;
    }
    const leg = legs[lo]!;
    const t = time - leg.start - DWELL;
    if (t < 0) return { distance: leg.stop.distance, speed: 0, stop: leg.stop.name };
    if (t < leg.ramp) return { distance: leg.stop.distance + 0.5 * ACCEL * t ** 2, speed: ACCEL * t };
    if (t >= leg.ramp + leg.cruise) {
      const remaining = leg.drive - t;
      return { distance: leg.stop.distance + leg.distance - 0.5 * ACCEL * remaining ** 2, speed: ACCEL * remaining };
    }
    return { distance: leg.stop.distance + leg.speed * (t - leg.ramp / 2), speed: leg.speed };
  }

  // Begin half a lap apart. Both buses then run the identical timetable.
  const midpoint = wrap(stops[0]!.distance + length / 2, length);
  const opposite = legs.reduce((last, leg) => leg.stop.distance <= midpoint ? leg : last, legs[0]!);
  const fromStop = midpoint - opposite.stop.distance;
  const rampDistance = opposite.speed * opposite.ramp / 2;
  const secondPhase = opposite.start + DWELL + (fromStop < rampDistance
    ? Math.sqrt(2 * fromStop / ACCEL)
    : fromStop > opposite.distance - rampDistance
      ? opposite.drive - Math.sqrt(2 * (opposite.distance - fromStop) / ACCEL)
      : opposite.ramp + (fromStop - rampDistance) / opposite.speed);

  return { length, cycle, stops, positionAt, atTime, secondPhase };
}
