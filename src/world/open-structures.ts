import { Color, ShapeUtils, Vector2 } from 'three';
import type { BuildingFootprint, Point, Polygon } from './geodata';

type Vertex = (p: Vector2, y: number, u: number, v: number, row: number, shade?: number, color?: Color) => void;
const steel = new Color('#586675'),
  panel = new Color('#405883'),
  trim = new Color('#e2e5e9');
const maroon = new Color('#a62546'),
  wood = new Color('#d89359'),
  white = new Color('#ffffff');

/** Emit into the ordinary building batch. Coordinates are in world space. */
export function emitStructure(
  b: BuildingFootprint,
  base: number,
  high: number,
  ground: (x: number, z: number) => number,
  vertex: Vertex,
  glass: number[] = [],
) {
  const { kind, solids } = b.structure!;
  const passage = kind === 'passage',
    solar = kind === 'solar',
    bus = kind === 'bus';
  const pavilion = kind === 'pavilion',
    bridge = kind === 'bridge';
  const clearance = {
    solar: 4.4,
    bus: b.height - 0.24,
    dugout: 2.35,
    pavilion: 3.5,
    bridge: 3.35,
    canopy: b.height > 8 ? 8 : 3.05,
    passage: b.id === 'way/217243052' ? 3.8 : 3.05,
  }[kind];
  const bottom = high + clearance;
  const thickness = bridge ? Math.max(3, b.height - clearance) : solar ? 0.34 : 0.24;
  const outline = b.polygon[0]!;
  const [ox, oz] = outline[0]!,
    [ex, ez] = outline[1]!;
  const length = Math.hypot(ex - ox, ez - oz) || 1,
    c = (ex - ox) / length,
    s = (ez - oz) / length;
  const along = (p: Vector2) => (p.x - ox) * c + (p.y - oz) * s;
  const across = (p: Vector2) => (p.y - oz) * c - (p.x - ox) * s;
  const slope = (p: Vector2) => (pavilion ? Math.abs(along(p)) * 0.09 : 0);

  function prism(poly: Polygon, lo: number, hi: number, tile: number, color: Color, deck = false, cap = false) {
    const rings = poly.map((ring, i) => {
      const pts = ring.map(([x, z]) => new Vector2(x, z));
      return ShapeUtils.area(pts) > 0 === (i === 0) ? pts : pts.reverse();
    });
    for (const ring of rings)
      for (const [i, p] of ring.entries()) {
        const q = ring[(i + 1) % ring.length]!,
          repeats = Math.max(1, Math.round(p.distanceTo(q) / 3));
        for (const [pt, top] of [
          [p, false],
          [p, true],
          [q, true],
          [p, false],
          [q, true],
          [q, false],
        ] as const) {
          const y = top ? hi + slope(pt) : lo + (deck ? slope(pt) : 0);
          vertex(pt, y, pt === q ? repeats : 0, top ? 1 : 0, tile, top ? 1 : 0.8, color);
        }
      }
    if (!deck && !cap) return;
    const points = rings.flat();
    for (const [a, d, e] of ShapeUtils.triangulateShape(rings[0]!, rings.slice(1))) {
      if (deck)
        for (const i of [a, d, e]) {
          const p = points[i!]!;
          vertex(p, lo + slope(p), p.x / 4, p.y / 4, 7, 0.85, trim);
        }
      if (cap)
        for (const i of [a, e, d]) {
          const p = points[i!]!;
          vertex(p, hi + slope(p), along(p) / 8, across(p) / 4, deck ? 14 : 7, 1, solar ? panel : color);
        }
    }
  }

  // Passages keep the original upper facade and roof, with a new underside.
  if (passage) {
    const rings = b.polygon.map((r) => r.map(([x, z]) => new Vector2(x, z))),
      points = rings.flat();
    for (const tri of ShapeUtils.triangulateShape(rings[0]!, rings.slice(1)))
      for (const i of tri) vertex(points[i]!, bottom, points[i]!.x / 4, points[i]!.y / 4, 7, 0.8, trim);
  } else {
    prism(
      b.polygon,
      bottom,
      bottom + thickness,
      bridge ? 11 : 7,
      bridge ? white : bus ? maroon : steel,
      true,
      true,
    );
  }
  for (const [i, poly] of solids.entries()) {
    const ring = poly[0]!;
    if (passage) {
      prism(poly, base - 1, bottom, 7, trim);
    } else if (bus && i === 0) {
      // One transparent back pane per stop, all submitted in one draw.
      const [a, d] = ring as [Point, Point, ...Point[]];
      for (const [p, y] of [
        [a, base - 0.2],
        [a, bottom],
        [d, bottom],
        [a, base - 0.2],
        [d, bottom],
        [d, base - 0.2],
      ] as const)
        glass.push(p[0], y, p[1]);
      for (const [x, z] of [a, d])
        prism(
          [
            [
              [x - 0.07, z - 0.07],
              [x + 0.07, z - 0.07],
              [x + 0.07, z + 0.07],
              [x - 0.07, z + 0.07],
            ],
          ],
          base - 1,
          bottom,
          7,
          steel,
        );
    } else if ((bus || kind === 'dugout') && i === 3) {
      const seatY = Math.max(...ring.map(([x, z]) => ground(x, z))) + 0.47;
      prism(poly, base - 0.5, seatY, 7, wood, false, true);
    } else if (pavilion && i === 0) {
      // White concrete frontage with small coloured lights. The park side stays open.
      prism(poly, base - 1, bottom, 7, white);
      const accents = [new Color('#f0a832'), new Color('#3f94a9'), maroon];
      for (const edge of [0, 2]) {
        const [x, z] = ring[edge]!,
          [x1, z1] = ring[edge + 1]!;
        const dx = x1 - x,
          dz = z1 - z,
          length = Math.hypot(dx, dz);
        for (let n = 1; n <= 10; n++) {
          const t = n / 11,
            h = high + 1.7 + (n % 3) * 0.35;
          for (const [u, v] of [
            [-1, -1],
            [-1, 1],
            [1, 1],
            [-1, -1],
            [1, 1],
            [1, -1],
          ] as const) {
            const f = t + (u * 0.34) / length;
            vertex(
              new Vector2(x + dx * f + (dz * 0.035) / length, z + dz * f - (dx * 0.035) / length),
              h + v * 0.34,
              0.5,
              0.5,
              14,
              1,
              accents[n % 3]!,
            );
          }
        }
      }
    } else {
      prism(poly, base - 1, bottom, 7, pavilion ? white : steel);
    }
  }
  return bottom;
}
