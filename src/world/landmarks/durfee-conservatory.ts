import { groundRange, samplePoints, type LandmarkBuilder, type LandmarkKit, type LandmarkSite, type Paint, type Ring, type V3 } from './kit';

/**
 * Durfee Conservatory: the white Lord & Burnham glasshouse range north of the
 * Durfee Garden. A tall central house turns its curved-eave glass gable south
 * to the garden, flanked by two lower glass wings. All three sit on a brick
 * knee wall; a small brick headhouse closes the north side and a glazed porch
 * opens onto the garden's dry-stone seating walls.
 *
 * Local frame: +X east along the range, +Z south toward the garden.
 */

const BRICK: Paint = { surface: 'oldBrick', color: 0xd9c6bc };
// Light stone knee walls under the glass; the headhouse is brick.
const BASE: Paint = { surface: 'granite', color: 0xe6e1d8 };
const CAP: Paint = { surface: 'concrete', color: 0xd9d4ca };
// Whitewashed roof glass and the clearer, plant-green side glazing.
const ROOF_GLASS: Paint = { surface: 'curtain', color: 0xffffff };
const WALL_GLASS: Paint = { surface: 'curtain', color: 0xe8f1e4 };
const BAR: Paint = { surface: 'plain', color: 0xfbfbf8 };
const STONE: Paint = { surface: 'granite', color: 0xa28c76 };
const WOOD: Paint = { surface: 'clapboard', color: 0xb59a7a };
const BEDS: Paint = { surface: 'foliage', color: 0xd8e6b8 };
const PATH: Paint = { surface: 'pavers', color: 0xd2c8b8 };

const KNEE = 0.6;
const BAR_W = 0.07;
const LIFT = 0.025;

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

/**
 * One glasshouse with its ridge along local x, from -length/2 to +length/2
 * and `half` either side of the ridge. `gables` says which ends get a glass
 * gable; an end that dies into the central house is left open.
 */
function glasshouse(kit: LandmarkKit, floor: number, footing: number, length: number, half: number,
  eave: number, ridge: number, radius: number, gables: [boolean, boolean], bay = 1.1) {
  const l0 = -length / 2, l1 = length / 2;
  const right = section(half, eave, ridge, radius);
  // Closed gable outline: up the west side to the ridge, then down the east side.
  const profile: P2[] = [...right.map(([w, y]): P2 => [-w, y]), ...right.slice(0, -1).reverse()];
  const lift = (p: P2): P2 => [p[0], p[1] + floor];

  kit.prism([[[l0, -half], [l1, -half], [l1, half], [l0, half]]], footing, floor + KNEE, BASE, { top: CAP });
  kit.box([l0 - 0.08, floor + KNEE, -half - 0.08], [l1 + 0.08, floor + KNEE + 0.1, half + 0.08], CAP,
    { skip: ['bottom', ...(gables[0] ? [] : ['west' as const]), ...(gables[1] ? [] : ['east' as const])] });

  // Glass skin, one strip per profile segment and side. Wall panels get the green glazing.
  const bays = Math.max(1, Math.round(length / bay));
  for (const side of [-1, 1]) {
    for (let i = 0; i + 1 < right.length; i++) {
      const [w0, y0] = lift(right[i]!), [w1, y1] = lift(right[i + 1]!);
      const paint = i === 0 ? { ...WALL_GLASS, fit: [bays, 1] as [number, number] } : { ...ROOF_GLASS, fit: [bays, 1] as [number, number] };
      const n = normal2(right[i]!, right[i + 1]!);
      kit.poly([[l0, y0, side * w0], [l1, y0, side * w0], [l1, y1, side * w1], [l0, y1, side * w1]], paint,
        [0, n[1], side * n[0]]);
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
    kit.box([l0, he - 0.12, side > 0 ? hw - 0.02 : -hw - 0.16], [l1, he + 0.02, side > 0 ? hw + 0.16 : -hw + 0.02], BAR);
    const mid = floor + KNEE + (eave - KNEE) * 0.55;
    kit.poly([[l0, mid - 0.04, side * (half + LIFT)], [l1, mid - 0.04, side * (half + LIFT)], [l1, mid + 0.04, side * (half + LIFT)], [l0, mid + 0.04, side * (half + LIFT)]],
      BAR, [0, 0, side]);
  }
  // Ridge vent cap.
  kit.box([l0, floor + ridge - 0.05, -0.16], [l1, floor + ridge + 0.18, 0.16], BAR, { skip: ['bottom', 'west', 'east'] });

  // Glass gables with vertical mullions that stop under the roof line.
  gables.forEach((on, i) => {
    if (!on) return;
    const u = i ? l1 : l0, dir = i ? 1 : -1;
    const ring = profile.map(([w, y]): V3 => [u, y + floor, w]);
    kit.poly(ring, WALL_GLASS, [dir, 0, 0]);
    const n = Math.max(2, Math.round((2 * half) / 1.2));
    for (let k = 1; k < n; k++) {
      const w = -half + (2 * half * k) / n;
      const top = heightAt(right, Math.abs(w)) + floor;
      const x = u + dir * LIFT;
      kit.poly([[x, floor + KNEE, w - BAR_W / 2], [x, floor + KNEE, w + BAR_W / 2], [x, top, w + BAR_W / 2], [x, top, w - BAR_W / 2]], BAR, [dir, 0, 0]);
    }
    // Bargeboard trim following the curved verge.
    for (const side of [-1, 1]) {
      for (let s = 1; s + 1 < right.length; s++) {
        const [w0, y0] = right[s]!, [w1, y1] = right[s + 1]!;
        const x = u + dir * (LIFT + 0.005);
        kit.poly([[x, y0 + floor - 0.14, side * w0], [x, y1 + floor - 0.14, side * w1], [x, y1 + floor + 0.02, side * w1], [x, y0 + floor + 0.02, side * w0]],
          BAR, [dir, 0, 0]);
      }
    }
    kit.poly([[u + dir * (LIFT + 0.005), floor + KNEE + (eave - KNEE) * 0.55 - 0.04, -half], [u + dir * (LIFT + 0.005), floor + KNEE + (eave - KNEE) * 0.55 - 0.04, half],
      [u + dir * (LIFT + 0.005), floor + KNEE + (eave - KNEE) * 0.55 + 0.04, half], [u + dir * (LIFT + 0.005), floor + KNEE + (eave - KNEE) * 0.55 + 0.04, -half]], BAR, [dir, 0, 0]);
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

const build: LandmarkBuilder = (kit, site) => {
  const outline: Ring = site.footprints['way/217243405']?.polygon[0] ?? [[-23.9, -3.85], [24.2, -3.85], [24.2, 3.85], [-23.9, 3.85]];
  const range = groundRange(site.ground, samplePoints(outline, 3));
  const footing = range.min - 1;
  // Each house steps with the slope so the knee wall stays low all round.
  const floorOver = (x0: number, z0: number, x1: number, z1: number) =>
    groundRange(site.ground, samplePoints([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], 2)).max - 0.15;
  const floor = floorOver(-8.4, -6, 9.6, 6.1);

  // Central palm house: ridge north-south so its tall gable faces the garden.
  const cx = 0.6, cz = 0.04;
  kit.at(cx, 0, cz, Math.PI / 2, () => glasshouse(kit, floor, footing, 12.1, 9.0, 4.4, 9.6, 1.6, [true, true], 1.2));
  // West and east wings, ridges along the range, dying into the central house.
  kit.at(-16.15, 0, 0, 0, () => glasshouse(kit, floorOver(-23.9, -3.8, -8.4, 3.8), footing, 15.4, 3.8, 2.9, 5.5, 0.9, [true, false]));
  kit.at(16.9, 0, -0.12, 0, () => glasshouse(kit, floorOver(9.6, -3.7, 24.2, 3.5), footing, 14.5, 3.58, 2.9, 5.5, 0.9, [false, true]));

  // North headhouse: brick, flat roofed, with the service door.
  kit.prism([[[-0.62, -8.33], [1.77, -8.33], [1.77, -6.04], [-0.62, -6.04]]], footing, floor + 3.3, BRICK, { top: { surface: 'plain', color: 0x5d5853 } });
  kit.box([-0.72, floor + 3.3, -8.43], [1.87, floor + 3.55, -5.98], CAP);
  kit.decal('door', [0.57, floor + 1.15, -8.33], [0, 0, -1], 1.1, 2.3);

  // South porch: a small glass gable over the garden doors.
  kit.at(0.28, 0, 6.97, Math.PI / 2, () => glasshouse(kit, floor, footing, 1.9, 1.3, 2.5, 3.6, 0.35, [true, false], 0.95));
  // Pair of glazed garden doors in a white frame.
  kit.wall(-0.42, 7.98, 0.98, 7.98, floor + KNEE - 0.8, floor + 2.3, BAR);
  kit.wall(-0.32, 8.0, 0.88, 8.0, floor, floor + 2.2, { surface: 'storefront', fit: [1, 1], color: 0xe8f2e4, glow: -0.4 });

  // Durfee Garden: a paver walk to curved dry-stone seat walls with timber benches.
  const walk = (z0: number, z1: number) => {
    const g0 = site.ground(0.28, z0), g1 = site.ground(0.28, z1);
    kit.quad([-0.9, g1 + 0.04, z1], [1.46, g1 + 0.04, z1], [1.46, g0 + 0.04, z0], [-0.9, g0 + 0.04, z0], PATH);
  };
  for (let z = 7.9; z < 17; z += 2.3) walk(z, z + 2.3);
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
