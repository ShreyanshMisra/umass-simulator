import { clipRing, groundRange, samplePoints, type LandmarkBuilder, type LandmarkKit, type LandmarkSite, type Paint, type Ring, type V3 } from './kit';

/**
 * Durfee Conservatory: the white Lord & Burnham glasshouse range north of the
 * Durfee Garden. A tall central house turns its curved-eave glass gable south
 * to the garden, flanked by two lower glass wings. All three sit on a light
 * stone knee wall; a small brick headhouse closes the north side and a glazed
 * porch opens onto the garden's dry-stone seating walls.
 *
 * The porch doors stand open and the central palm house is walkable: a paved
 * path runs past raised beds and potting benches to a round lily pool, under
 * palms, bananas, ferns and a line of hanging baskets. The planting is part of
 * this mesh (one atlas, no extra draw calls); the whitewashed glass hides it
 * from outside, as on the real house.
 *
 * Local frame: +X east along the range, +Z south toward the garden.
 */

const BRICK: Paint = { surface: 'oldBrick', color: 0xd9c6bc };
// Light stone knee walls under the glass; the headhouse is brick.
const BASE: Paint = { surface: 'granite', color: 0xe6e1d8 };
const CAP: Paint = { surface: 'concrete', color: 0xd9d4ca };
// Whitewashed shade glass: milky roof panes, walls a shade clearer and only
// faintly green. The near-white `plain` tile takes the tint; a little glow
// keeps the whitewash luminous on the shaded slopes.
const ROOF_GLASS: Paint = { surface: 'plain', color: 0xe3e9ec, glow: 0.1 };
const WALL_GLASS: Paint = { surface: 'plain', color: 0xd3ddd8, glow: 0.06 };
const BAR: Paint = { surface: 'plain', color: 0xffffff, glow: 0.4 };
// Seen from inside, daylight through the whitewash. The standing-seam tile's
// fine lines stand in for the glazing bars, one per bay.
const ROOF_INSIDE: Paint = { surface: 'metalRoof', color: 0xfbfcf8, glow: 0.62 };
const WALL_INSIDE: Paint = { surface: 'metalRoof', color: 0xdfe9df, glow: 0.42 };
const STONE: Paint = { surface: 'granite', color: 0xa28c76 };
const WOOD: Paint = { surface: 'clapboard', color: 0xb59a7a };
const BEDS: Paint = { surface: 'foliage', color: 0xd8e6b8 };
const PATH: Paint = { surface: 'pavers', color: 0xd2c8b8 };

const KNEE = 0.6;
const BAR_W = 0.03;
const LIFT = 0.025;
const WALL_T = 0.25;
/** Interior deck above the house floor, clear of the sloping terrain. */
const DECK = 0.2;

type P2 = [number, number];

/** Right half of a curved-eave glasshouse section, from the knee wall up to the ridge. */
function section(half: number, eave: number, ridge: number, radius: number): P2[] {
  // The eave arc swings in from the wall top until it is tangent to the straight roof slope.
  let phi = Math.PI / 4;
  for (let i = 0; i < 8; i++) {
    const px = half - radius + radius * Math.cos(phi), py = eave + radius * Math.sin(phi);
    phi = Math.PI / 2 - Math.atan2(ridge - py, px);
  }
  const arc: P2[] = [1, 2, 3].map(k => {
    const a = phi * k / 3;
    return [half - radius + radius * Math.cos(a), eave + radius * Math.sin(a)];
  });
  return [[half, KNEE], [half, eave], ...arc, [0, ridge]];
}

/** A doorway through a gable: centre `w` across the house, `half` width, `height` above the deck. */
interface Door { w: number; half: number; height: number }

interface House {
  length: number; half: number; eave: number; ridge: number; radius: number;
  /** Which ends get a glass gable; an end that dies into another house is left open. */
  gables: [boolean, boolean];
  bay?: number;
  /** Walkable: hollow knee walls, inside faces on the glass, optional doorways per gable. */
  hollow?: { doors: [Door | undefined, Door | undefined] };
}

/** One glasshouse with its ridge along local x, from -length/2 to +length/2 and `half` either side of the ridge. */
function glasshouse(kit: LandmarkKit, floor: number, footing: number, h: House) {
  const { length, half, eave, ridge, radius, gables } = h;
  const l0 = -length / 2, l1 = length / 2;
  const right = section(half, eave, ridge, radius);
  // Closed gable outline: up the west side to the ridge, then down the east side.
  const profile: P2[] = [...right.map(([w, y]): P2 => [-w, y]), ...right.slice(0, -1).reverse()];
  const lift = (p: P2): P2 => [p[0], p[1] + floor];
  const top = floor + KNEE;

  if (h.hollow) {
    // Knee walls as a ring of thick walls, broken by any doorway.
    kit.box([l0, footing, -half], [l1, top, -half + WALL_T], BASE, { top: CAP });
    kit.box([l0, footing, half - WALL_T], [l1, top, half], BASE, { top: CAP });
    gables.forEach((on, i) => {
      if (!on) return;
      const u0 = i ? l1 - WALL_T : l0, u1 = i ? l1 : l0 + WALL_T;
      const door = h.hollow!.doors[i];
      const spans: P2[] = door
        ? [[-half + WALL_T, door.w - door.half], [door.w + door.half, half - WALL_T]]
        : [[-half + WALL_T, half - WALL_T]];
      for (const [a, b] of spans) kit.box([u0, footing, a], [u1, top, b], BASE, { top: CAP });
    });
  } else {
    kit.prism([[[l0, -half], [l1, -half], [l1, half], [l0, half]]], footing, top, BASE, { top: CAP });
    kit.box([l0 - 0.08, top, -half - 0.08], [l1 + 0.08, top + 0.1, half + 0.08], CAP,
      { skip: ['bottom', ...(gables[0] ? [] : ['west' as const]), ...(gables[1] ? [] : ['east' as const])] });
  }

  // Glass skin, one strip per profile segment and side.
  const bays = Math.max(1, Math.round(length / (h.bay ?? 1.1)));
  for (const side of [-1, 1]) {
    for (let i = 0; i + 1 < right.length; i++) {
      const [w0, y0] = lift(right[i]!), [w1, y1] = lift(right[i + 1]!);
      const paint = i === 0 ? WALL_GLASS : ROOF_GLASS;
      const n = normal2(right[i]!, right[i + 1]!);
      const quad: V3[] = [[l0, y0, side * w0], [l1, y0, side * w0], [l1, y1, side * w1], [l0, y1, side * w1]];
      kit.poly(quad, paint, [0, n[1], side * n[0]]);
      if (h.hollow) kit.poly(quad, { ...(i === 0 ? WALL_INSIDE : ROOF_INSIDE), fit: [bays / 6, 1] }, [0, -n[1], -side * n[0]]);
      // Glazing bars run up every bay over the wall, eave curve and roof.
      for (let b = 0; b <= bays; b++) {
        const u = l0 + (length * b) / bays;
        const u0 = Math.max(l0, u - BAR_W / 2), u1 = Math.min(l1, u + BAR_W / 2);
        const ox = n[0] * LIFT * side, oy = n[1] * LIFT;
        kit.poly([[u0, y0 + oy, side * w0 + ox], [u1, y0 + oy, side * w0 + ox], [u1, y1 + oy, side * w1 + ox], [u0, y1 + oy, side * w1 + ox]],
          BAR, [0, n[1], side * n[0]]);
      }
    }
    // Eave gutter and a transom bar across the side glass.
    const [hw, he] = lift(right[1]!);
    kit.box([l0, he - 0.06, side > 0 ? hw - 0.02 : -hw - 0.07], [l1, he + 0.02, side > 0 ? hw + 0.07 : -hw + 0.02], BAR);
    const mid = floor + KNEE + (eave - KNEE) * 0.55;
    kit.poly([[l0, mid - 0.018, side * (half + LIFT)], [l1, mid - 0.018, side * (half + LIFT)], [l1, mid + 0.018, side * (half + LIFT)], [l0, mid + 0.018, side * (half + LIFT)]],
      BAR, [0, 0, side]);
  }
  // Ridge vent cap.
  kit.box([l0, floor + ridge - 0.05, -0.13], [l1, floor + ridge + 0.15, 0.13], BAR, { skip: ['bottom', 'west', 'east'] });

  // Glass gables with vertical mullions that stop under the roof line.
  gables.forEach((on, i) => {
    if (!on) return;
    const u = i ? l1 : l0, dir = i ? 1 : -1;
    const door = h.hollow?.doors[i];
    const doorTop = door ? DECK + door.height : 0;
    // A doorway splits the gable into convex pieces around the opening.
    const pieces: Ring[] = door
      ? [clipRing(profile, -1, 0, -(door.w - door.half)), clipRing(profile, 1, 0, door.w + door.half),
        clipRing(clipRing(clipRing(profile, 1, 0, door.w - door.half), -1, 0, -(door.w + door.half)), 0, 1, doorTop)]
      : [profile];
    for (const piece of pieces) {
      if (piece.length < 3) continue;
      const ring = piece.map(([w, y]): V3 => [u, y + floor, w]);
      kit.poly(ring, WALL_GLASS, [dir, 0, 0]);
      if (h.hollow) kit.poly(ring, WALL_INSIDE, [-dir, 0, 0]);
    }
    const n = Math.max(2, Math.round((2 * half) / 1.2));
    const x = u + dir * LIFT;
    for (let k = 1; k < n; k++) {
      const w = -half + (2 * half * k) / n;
      const roof = heightAt(right, Math.abs(w)) + floor;
      const inDoor = door && Math.abs(w - door.w) < door.half + BAR_W;
      const from = inDoor ? floor + doorTop : floor + KNEE;
      kit.poly([[x, from, w - BAR_W / 2], [x, from, w + BAR_W / 2], [x, roof, w + BAR_W / 2], [x, roof, w - BAR_W / 2]], BAR, [dir, 0, 0]);
    }
    // Bargeboard trim following the curved verge.
    for (const side of [-1, 1]) {
      for (let s = 1; s + 1 < right.length; s++) {
        const [w0, y0] = right[s]!, [w1, y1] = right[s + 1]!;
        const xb = u + dir * (LIFT + 0.005);
        kit.poly([[xb, y0 + floor - 0.06, side * w0], [xb, y1 + floor - 0.06, side * w1], [xb, y1 + floor + 0.02, side * w1], [xb, y0 + floor + 0.02, side * w0]],
          BAR, [dir, 0, 0]);
      }
    }
    // Transom bar, broken by a doorway that rises through it.
    const ty = floor + KNEE + (eave - KNEE) * 0.55, xt = u + dir * (LIFT + 0.005);
    const runs: P2[] = door && floor + doorTop > ty - 0.03
      ? [[-half, door.w - door.half], [door.w + door.half, half]]
      : [[-half, half]];
    for (const [a, b] of runs) {
      kit.poly([[xt, ty - 0.018, a], [xt, ty - 0.018, b], [xt, ty + 0.018, b], [xt, ty + 0.018, a]], BAR, [dir, 0, 0]);
    }
    // White door frame round the opening.
    if (door) {
      const d0 = door.w - door.half, d1 = door.w + door.half, yb = floor + DECK, yt = floor + doorTop, f = 0.06;
      kit.poly([[xt, yb, d0 - f], [xt, yb, d0], [xt, yt, d0], [xt, yt, d0 - f]], BAR, [dir, 0, 0]);
      kit.poly([[xt, yb, d1], [xt, yb, d1 + f], [xt, yt, d1 + f], [xt, yt, d1]], BAR, [dir, 0, 0]);
      kit.poly([[xt, yt, d0 - f], [xt, yt, d1 + f], [xt, yt + f, d1 + f], [xt, yt + f, d0 - f]], BAR, [dir, 0, 0]);
    }
  });
}

/** Outward unit normal (w, y) of a right-half profile segment. */
function normal2(a: P2, b: P2): P2 {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
  return [dy / len, -dx / len];
}

/** Height of a right-half profile at distance w from the ridge. */
function heightAt(right: P2[], w: number): number {
  for (let i = right.length - 1; i > 0; i--) {
    const [w0, y0] = right[i]!, [w1, y1] = right[i - 1]!;
    if (w >= Math.min(w0, w1) && w <= Math.max(w0, w1) && w1 !== w0) return y0 + ((w - w0) / (w1 - w0)) * (y1 - y0);
  }
  return right[1]![1];
}

/** Box resting on sloping ground: from below the lowest corner up `height` above the highest. */
function grounded(kit: LandmarkKit, site: LandmarkSite, x0: number, z0: number, x1: number, z1: number, height: number, paint: Paint,
  top?: Paint) {
  const { min, max } = groundRange(site.ground, [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [(x0 + x1) / 2, (z0 + z1) / 2]]);
  kit.box([x0, min - 0.4, z0], [x1, max + height, z1], paint, top ? { top } : {});
  return max + height;
}

// Planting inside the palm house.
const SOIL: Paint = { surface: 'foliage', color: 0x8cc474, glow: 0.14 };
const CURB: Paint = { surface: 'granite', color: 0xcfc5b5 };
const FLOOR_IN: Paint = { surface: 'concrete', color: 0xb3a792 };
const PAVERS_IN: Paint = { surface: 'pavers', color: 0xe0d6c4 };
const STAGING: Paint = { surface: 'massTimber', color: 0xc9b08e };
const TRUNK: Paint = { surface: 'clapboard', color: 0x9c8565, glow: 0.12 };
const STEM: Paint = { surface: 'plain', color: 0x7f8f4c, glow: 0.12 };
const POT: Paint = { surface: 'plain', color: 0xb76a43, glow: 0.1 };
const WATER: Paint = { surface: 'plain', color: 0x4c7a80, glow: 0.12 };
const SPRAY: Paint = { surface: 'plain', color: 0xf2fafb, glow: 0.45 };
const VEIL: Paint = { surface: 'plain', color: 0xbcd6da, glow: 0.3 };
const WIRE: Paint = { surface: 'plain', color: 0x5a5a56 };
const GREENS = [0x4f8f3a, 0x5f9d40, 0x3f7f36, 0x6aa848, 0x478a45];
const BLOOMS = [0xd94f6e, 0xf0c43c, 0xf2f0ea, 0xe0663a, 0xb45cc0];
const leafPaint = (c: number, glow = 0.16): Paint => ({ surface: 'plain', color: c, glow });

type Vec = [number, number, number];
const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Deterministic jitter so the planting is the same every load. */
function rng(seed: number) {
  let t = seed >>> 0;
  return () => ((t = (t * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** A planar leaf facing up; `both` adds the underside for leaves seen from below. */
function leaf(kit: LandmarkKit, pts: Vec[], paint: Paint, both: boolean) {
  let n = cross(sub(pts[1]!, pts[0]!), sub(pts[pts.length - 1]!, pts[0]!));
  if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
  kit.poly(pts, paint, n);
  if (both) kit.poly(pts, paint, [-n[0], -n[1], -n[2]]);
}

/** An arching frond or blade: rises from `base` along `yaw`, then droops to a point. */
function frond(kit: LandmarkKit, base: Vec, yaw: number, len: number, width: number, rise: number, droop: number,
  paint: Paint, both: boolean) {
  const dir: Vec = [Math.sin(yaw), 0, Math.cos(yaw)], side: Vec = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const p1 = add(add(base, dir, len * 0.45), [0, rise, 0]);
  const p2 = add(add(base, dir, len), [0, rise - droop, 0]);
  leaf(kit, [add(base, side, -width * 0.12), add(base, side, width * 0.12), add(p1, side, width / 2), add(p1, side, -width / 2)], paint, both);
  leaf(kit, [add(p1, side, -width / 2), add(p1, side, width / 2), p2], paint, both);
}

/** Square tapered column (trunk, stem or pot) from `a` up to `b`. */
function column(kit: LandmarkKit, a: Vec, b: Vec, r0: number, r1: number, paint: Paint) {
  const ring = (c: Vec, r: number): V3[] => [[c[0] - r, c[1], c[2] - r], [c[0] + r, c[1], c[2] - r], [c[0] + r, c[1], c[2] + r], [c[0] - r, c[1], c[2] + r]];
  kit.loft(ring(a, r0), ring(b, r1), paint, [(a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2]);
}

/** Glasshouse interior: the path, beds, staging, pool and planting of the central palm house. */
function palmHouse(kit: LandmarkKit, deck: number, roofAt: (x: number) => number) {
  const X0 = -8.15, X1 = 9.35, Z0 = -5.76, Z1 = 5.84, PX = 0.28;
  const r = rng(217243405);
  // Longest run from a point toward `yaw` before the glass, less a margin.
  const reach = (x: number, z: number, yaw: number, want: number) => {
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    let t = want;
    if (dx > 1e-3) t = Math.min(t, (X1 - 0.35 - x) / dx);
    if (dx < -1e-3) t = Math.min(t, (X0 + 0.35 - x) / dx);
    if (dz > 1e-3) t = Math.min(t, (Z1 - 0.35 - z) / dz);
    if (dz < -1e-3) t = Math.min(t, (Z0 + 0.35 - z) / dz);
    return Math.max(0.4, t);
  };
  const crown = (top: Vec, n: number, len: number, width: number, rise: number, droop: number, colour: number, both: boolean) => {
    const turn = r() * Math.PI * 2;
    for (let k = 0; k < n; k++) {
      const yaw = turn + (k / n) * Math.PI * 2 + (r() - 0.5) * 0.5;
      const l = reach(top[0], top[2], yaw, len * (0.85 + r() * 0.3));
      frond(kit, top, yaw, l, width, rise, droop * l / len, leafPaint(colour), both);
    }
  };
  const palm = (x: number, z: number, y0: number, h: number, len: number) => {
    const lean = (r() - 0.5) * 0.6;
    const top: Vec = [x + lean, y0 + h, z + (r() - 0.5) * 0.4];
    column(kit, [x, y0 - 0.1, z], top, 0.14, 0.085, TRUNK);
    crown(top, 8, len, 0.55, 0.55, 1.5, GREENS[Math.floor(r() * GREENS.length)]!, true);
  };
  const banana = (x: number, z: number, y0: number, h: number) => {
    const top: Vec = [x, y0 + h, z];
    column(kit, [x, y0 - 0.1, z], top, 0.11, 0.07, STEM);
    crown(top, 5, 1.5, 0.75, 0.55, 0.75, 0x6aac46, true);
  };
  const fern = (x: number, z: number, y0: number, size: number) =>
    crown([x, y0 + 0.08, z], 5, size, 0.42, 0.34, 0.42, GREENS[Math.floor(r() * GREENS.length)]!, false);
  const pot = (x: number, z: number, y0: number, size: number) => {
    const h = size * 1.1;
    column(kit, [x, y0, z], [x, y0 + h, z], size * 0.36, size * 0.5, POT);
    const top: Vec = [x, y0 + h - 0.02, z];
    if (r() < 0.45) {
      const c = BLOOMS[Math.floor(r() * BLOOMS.length)]!;
      kit.pyramid(x, z, size * 1.1, size * 1.1, y0 + h - 0.02, y0 + h + size * 0.55, leafPaint(c, 0.2));
      frond(kit, top, r() * 6.3, size * 1.4, size * 0.7, size * 0.3, size * 0.5, leafPaint(GREENS[1]!), false);
    } else {
      crown(top, 3, size * 1.8, size * 0.8, size * 0.7, size * 0.9, GREENS[Math.floor(r() * GREENS.length)]!, false);
    }
  };

  // Gravel floor, the paved central path, and the porch threshold.
  kit.poly([[X0, deck, Z0], [X0, deck, Z1], [X1, deck, Z1], [X1, deck, Z0]], FLOOR_IN, [0, 1, 0]);
  kit.poly([[PX - 0.9, deck + 0.015, Z0], [PX - 0.9, deck + 0.015, Z1], [PX + 0.9, deck + 0.015, Z1], [PX + 0.9, deck + 0.015, Z0]], PAVERS_IN, [0, 1, 0]);

  // Raised beds either side of the path, with cross aisles round the pool. The
  // curbs stand above the player's step-up so the beds block like walls.
  const beds: [number, number, number, number][] = [
    [-6.3, 2.2, PX - 1.05, 5.25], [PX + 1.05, 2.2, 7.5, 5.25],
    [-6.3, -1.95, -2.35, 1.1], [2.9, -1.95, 7.5, 1.1],
    [-6.3, -5.35, PX - 1.05, -3.05], [PX + 1.05, -5.35, 7.5, -3.05],
  ];
  const bedTop = deck + 0.75;
  for (const [x0, z0, x1, z1] of beds) {
    kit.box([x0, deck - 0.1, z0], [x1, bedTop, z1], CURB, { top: SOIL });
    // Ferns crowd the edges; the far ones are larger.
    let row = 0;
    for (let x = x0 + 0.55; x < x1 - 0.3; x += 0.95) {
      const z = row++ % 2 ? z1 - 0.45 : z0 + 0.45;
      fern(x + (r() - 0.5) * 0.3, z + (r() - 0.5) * 0.2, bedTop, 1.0 + r() * 0.45);
    }
  }
  // Broad-leaved clumps fill the middle of each bed.
  for (const [x0, z0, x1, z1] of beds) {
    const n = x1 - x0 > 4.5 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const x = x0 + (x1 - x0) * (n === 1 ? 0.3 : 0.28 + 0.44 * k) + (r() - 0.5) * 0.4;
      crown([x, bedTop + 0.05, (z0 + z1) / 2 + (r() - 0.5) * 0.4], 4, 1.05, 0.62, 0.55, 0.35, 0x5a9a3c, false);
    }
  }
  // Palms under the high ridge, bananas lower down toward the eaves.
  palm(PX - 2.0, 3.3, bedTop, 5.6, 2.5);
  palm(PX + 2.2, 3.6, bedTop, 6.3, 2.5);
  palm(PX - 2.1, -4.1, bedTop, 6.0, 2.4);
  palm(PX + 2.4, -4.3, bedTop, 5.2, 2.4);
  palm(-4.2, -0.4, bedTop, 4.0, 2.0);
  palm(5.2, -0.5, bedTop, 4.3, 2.0);
  banana(-4.6, 3.7, bedTop, 1.9);
  banana(5.6, 3.6, bedTop, 2.1);
  banana(-4.4, -4.2, bedTop, 1.8);
  banana(5.4, -4.1, bedTop, 2.0);

  // Potting benches along the side glass, crowded with pots.
  const benchTop = deck + 0.82;
  for (const [x0, x1] of [[X0 + 0.02, X0 + 0.82], [X1 - 0.82, X1 - 0.02]] as const) {
    kit.box([x0, deck - 0.1, -5.2], [x1, benchTop, 5.2], STAGING, { skip: ['bottom', 'north', 'south'] });
    for (let z = -4.85; z < 4.95; z += 0.78) pot((x0 + x1) / 2 + (r() - 0.5) * 0.2, z + (r() - 0.5) * 0.16, benchTop, 0.2 + r() * 0.1);
  }

  // Round lily pool with a small jet at the crossing.
  const pz = -0.42, R = 1.45, rim = 0.22, rimTop = deck + 0.42, water = deck + 0.3;
  const ring = (rad: number, y: number) => Array.from({ length: 8 }, (_, k): V3 => {
    const a = (k + 0.5) * Math.PI / 4;
    return [PX + rad * Math.cos(a), y, pz + rad * Math.sin(a)];
  });
  const outerLo = ring(R, deck - 0.05), outerHi = ring(R, rimTop), innerHi = ring(R - rim, rimTop), innerLo = ring(R - rim, water - 0.05);
  for (let k = 0; k < 8; k++) {
    const j = (k + 1) % 8;
    const mid = (p: V3[]): V3 => [(p[k]![0] + p[j]![0]) / 2 - PX, 0, (p[k]![2] + p[j]![2]) / 2 - pz];
    kit.poly([outerLo[k]!, outerLo[j]!, outerHi[j]!, outerHi[k]!], CURB, mid(outerLo));
    kit.poly([outerHi[k]!, outerHi[j]!, innerHi[j]!, innerHi[k]!], CURB, [0, 1, 0]);
    const inward = mid(innerLo);
    kit.poly([innerLo[k]!, innerLo[j]!, innerHi[j]!, innerHi[k]!], CURB, [-inward[0], 0, -inward[2]]);
  }
  kit.poly(ring(R - rim, water), WATER, [0, 1, 0]);
  const bowl = deck + 0.86;
  kit.box([PX - 0.12, water - 0.1, pz - 0.12], [PX + 0.12, bowl - 0.1, pz + 0.12], CURB);
  kit.box([PX - 0.4, bowl - 0.1, pz - 0.4], [PX + 0.4, bowl, pz + 0.4], CURB, { top: WATER });
  // The jet: a bright tapered core in three crossed planes, crowned by six
  // pale sheets that fan out and thin away before they reach the bowl. The gaps
  // between them let the planting show through, so it reads as spray.
  const plane = (yaw: number, pts: P2[], paint: Paint) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const ring = pts.map(([u, v]): V3 => [PX + u * c, bowl + v, pz - u * s]);
    kit.poly(ring, paint, [s, 0, c]);
    kit.poly(ring, paint, [-s, 0, -c]);
  };
  for (let k = 0; k < 3; k++) {
    plane((k * Math.PI) / 3, [[0, 0.8], [-0.03, 0.66], [-0.05, 0.36], [-0.012, 0], [0.012, 0], [0.05, 0.36], [0.03, 0.66]], SPRAY);
  }
  for (let k = 0; k < 6; k++) {
    // Upper and lower edges of one falling sheet, from the crown out and down.
    const top: P2[] = [[0.03, 0.76], [0.22, 0.7], [0.38, 0.3]];
    const low: P2[] = [[0.02, 0.68], [0.16, 0.6], [0.23, 0.22]];
    const yaw = (k * Math.PI) / 3 + Math.PI / 6;
    for (let i = 0; i < 2; i++) plane(yaw, [low[i]!, low[i + 1]!, top[i + 1]!, top[i]!], VEIL);
  }
  // A low white hoop rail round the rim keeps walkers out of the pool.
  const rail = (k: number): V3 => {
    const a = (k + 0.5) * Math.PI / 4, rr = R - 0.04;
    return [PX + rr * Math.cos(a), 0, pz + rr * Math.sin(a)];
  };
  const r0 = rimTop + 0.33, r1 = rimTop + 0.37;
  for (let k = 0; k < 8; k++) {
    const p = rail(k), q = rail(k + 1);
    const band: V3[] = [[p[0], r0, p[2]], [q[0], r0, q[2]], [q[0], r1, q[2]], [p[0], r1, p[2]]];
    const out: V3 = [(p[0] + q[0]) / 2 - PX, 0, (p[2] + q[2]) / 2 - pz];
    kit.poly(band, BAR, out);
    kit.poly(band, BAR, [-out[0], 0, -out[2]]);
    kit.box([p[0] - 0.015, rimTop, p[2] - 0.015], [p[0] + 0.015, r1, p[2] + 0.015], BAR, { skip: ['bottom', 'top'] });
  }
  // Lily pads: rough discs, each with the notch cut to its centre.
  for (const [dx, dz, s, turn] of [[-0.75, 0.35, 0.3, 0.6], [0.6, -0.65, 0.26, 2.4], [0.7, 0.55, 0.22, 4.4]] as const) {
    const pts: V3[] = [[PX + dx, water + 0.01, pz + dz]];
    // Clockwise from above, so the fan stays anchored on the centre point.
    for (let k = 7; k >= 0; k--) {
      const a = turn + 0.4 + (k / 7) * (Math.PI * 2 - 0.8), rr = s * (0.88 + 0.12 * ((k * 7) % 3) / 2);
      pts.push([PX + dx + rr * Math.cos(a), water + 0.01, pz + dz + rr * Math.sin(a)]);
    }
    kit.poly(pts, leafPaint(0x5d9a3e), [0, 1, 0]);
  }

  // A young palm in a big pot closes the view at the north end of the path.
  column(kit, [PX, deck, -4.75], [PX, deck + 0.75, -4.75], 0.38, 0.5, POT);
  palm(PX, -4.75, deck + 0.7, 2.6, 1.7);

  // Hanging baskets on long wires, a line along each side of the path.
  for (const x of [PX - 1.25, PX + 1.25]) {
    for (const z of [4.5, 2.25, 0, -2.25, -4.5]) {
      const yb = deck + 2.15 + r() * 0.25, top = roofAt(x) - 0.05;
      kit.box([x - 0.012, yb + 0.28, z - 0.012], [x + 0.012, top, z + 0.012], WIRE, { skip: ['bottom', 'top'] });
      const rimPts: V3[] = [[x - 0.17, yb + 0.26, z - 0.17], [x + 0.17, yb + 0.26, z - 0.17], [x + 0.17, yb + 0.26, z + 0.17], [x - 0.17, yb + 0.26, z + 0.17]];
      for (let k = 0; k < 4; k++) {
        const a = rimPts[k]!, b = rimPts[(k + 1) % 4]!;
        kit.poly([a, b, [x, yb + 0.02, z]], { surface: 'clapboard', color: 0x7a5c3e, glow: 0.1 }, [(a[0] + b[0]) / 2 - x, -0.4, (a[2] + b[2]) / 2 - z]);
      }
      const bloom = r() < 0.4;
      kit.pyramid(x, z, 0.42, 0.42, yb + 0.24, yb + 0.56, leafPaint(bloom ? BLOOMS[Math.floor(r() * BLOOMS.length)]! : GREENS[Math.floor(r() * GREENS.length)]!, 0.2));
      for (let k = 0; k < 2; k++) frond(kit, [x, yb + 0.3, z], k * Math.PI + r() * 1.5, 0.6, 0.28, 0.05, 0.85, leafPaint(GREENS[3]!), true);
    }
  }
}

const build: LandmarkBuilder = (kit, site) => {
  const outline: Ring = site.footprints['way/217243405']?.polygon[0] ?? [[-23.9, -3.85], [24.2, -3.85], [24.2, 3.85], [-23.9, 3.85]];
  const range = groundRange(site.ground, samplePoints(outline, 3));
  const footing = range.min - 1;
  // Each house steps with the slope so the knee wall stays low all round.
  const floorOver = (x0: number, z0: number, x1: number, z1: number) =>
    groundRange(site.ground, samplePoints([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], 2)).max - 0.15;
  const floor = floorOver(-8.4, -6, 9.6, 6.1);

  const deck = floor + DECK;

  // Central palm house: ridge north-south so its tall gable faces the garden.
  // It is walkable, entered from the porch through a doorway in the gable.
  const cx = 0.6, cz = 0.04;
  const central: House = { length: 12.1, half: 9.0, eave: 4.4, ridge: 9.6, radius: 1.6, gables: [true, true], bay: 1.2,
    hollow: { doors: [{ w: 0.28 - cx, half: 0.9, height: 2.4 }, undefined] } };
  kit.at(cx, 0, cz, Math.PI / 2, () => glasshouse(kit, floor, footing, central));
  const right = section(central.half, central.eave, central.ridge, central.radius);
  palmHouse(kit, deck, x => floor + heightAt(right, Math.min(central.half, Math.abs(x - cx))));
  // West and east wings, ridges along the range, dying into the central house.
  kit.at(-16.15, 0, 0, 0, () => glasshouse(kit, floorOver(-23.9, -3.8, -8.4, 3.8), footing,
    { length: 15.4, half: 3.8, eave: 2.9, ridge: 5.5, radius: 0.9, gables: [true, false] }));
  kit.at(16.9, 0, -0.12, 0, () => glasshouse(kit, floorOver(9.6, -3.7, 24.2, 3.5), footing,
    { length: 14.5, half: 3.58, eave: 2.9, ridge: 5.5, radius: 0.9, gables: [false, true] }));

  // North headhouse: brick, flat roofed, with the service door.
  kit.prism([[[-0.62, -8.33], [1.77, -8.33], [1.77, -6.04], [-0.62, -6.04]]], footing, floor + 3.3, BRICK, { top: { surface: 'plain', color: 0x5d5853 } });
  kit.box([-0.72, floor + 3.3, -8.43], [1.87, floor + 3.55, -6.07], CAP);
  kit.decal('door', [0.57, floor + 1.15, -8.33], [0, 0, -1], 1.1, 2.3);

  // South porch: a small glass gable over the garden doors, which stand open.
  kit.at(0.28, 0, 6.97, Math.PI / 2, () => glasshouse(kit, floor, footing,
    { length: 1.9, half: 1.3, eave: 2.5, ridge: 3.6, radius: 0.35, gables: [true, false], bay: 0.95,
      hollow: { doors: [{ w: 0, half: 0.75, height: 2.3 }, undefined] } }));
  kit.poly([[-0.77, deck, 5.84], [-0.77, deck, 7.92], [1.33, deck, 7.92], [1.33, deck, 5.84]], PAVERS_IN, [0, 1, 0]);
  const leafDoor: Paint = { surface: 'storefront', fit: [1, 1], color: 0xe8f2e4, glow: -0.4 };
  for (const x of [-0.5, 1.06]) {
    const q: V3[] = [[x, deck, 7.88], [x, deck, 7.16], [x, deck + 2.2, 7.16], [x, deck + 2.2, 7.88]];
    kit.poly(q, leafDoor, [1, 0, 0]);
    kit.poly(q, leafDoor, [-1, 0, 0]);
  }
  // Two stone steps down from the threshold to the garden walk.
  const foot = site.ground(0.28, 9.0), rise = (deck - foot) / 3;
  kit.box([-0.62, foot - 0.4, 7.92], [1.18, foot + 2 * rise, 8.47], CAP);
  kit.box([-0.62, foot - 0.4, 8.47], [1.18, foot + rise, 9.02], CAP);

  // Durfee Garden: a paver walk to curved dry-stone seat walls with timber benches.
  const walk = (z0: number, z1: number) => {
    const g0 = site.ground(0.28, z0), g1 = site.ground(0.28, z1);
    kit.quad([-0.9, g1 + 0.04, z1], [1.46, g1 + 0.04, z1], [1.46, g0 + 0.04, z0], [-0.9, g0 + 0.04, z0], PATH);
  };
  for (let z = 9.02; z < 17; z += 2.0) walk(z, z + 2.0);
  for (const side of [-1, 1]) {
    // Each seat wall curves away from the walk like the stone benches in front of the range.
    for (let k = 0; k < 5; k++) {
      const a0 = (k / 5) * 1.1, a1 = ((k + 1) / 5) * 1.1;
      const r = 6.2, ox = 0.28 + side * 2.2, oz = 17.5;
      const p0: P2 = [ox + side * r * Math.sin(a0), oz - r * Math.cos(a0) * 0.55];
      const p1: P2 = [ox + side * r * Math.sin(a1), oz - r * Math.cos(a1) * 0.55];
      const mx = (p0[0] + p1[0]) / 2, mz = (p0[1] + p1[1]) / 2, len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + 0.08;
      const yaw = Math.atan2(-(p1[1] - p0[1]), p1[0] - p0[0]);
      const g = site.ground(mx, mz);
      kit.at(mx, g, mz, yaw, () => {
        kit.box([-len / 2, -0.4, -0.25], [len / 2, 0.5, 0.25], STONE, { top: { surface: 'granite', color: 0x8f7d6c } });
        if (k > 0 && k < 4) {
          kit.box([-len / 2 + 0.25, 0.5, -0.24], [len / 2 - 0.25, 0.58, 0.2], WOOD);
          kit.seat(0, 0.58, 0, Math.PI);
        }
      });
    }
    // Planting beds behind the seat walls, against the glass.
    grounded(kit, site, side > 0 ? 2.4 : -9.6, 8.3, side > 0 ? 10.2 : -1.8, 10.6, 0.35, BEDS);
  }
};

export default build;
