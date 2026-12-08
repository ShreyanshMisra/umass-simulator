import { clipRing, groundRange, ringArea, samplePoints, type LandmarkBuilder, type Paint, type Ring, type V3 } from './kit';

/**
 * Fine Arts Center / Bromery Center for the Arts (Kevin Roche, 1974). A
 * 200 m concrete "bridge" bar raised on paired piers along the south side,
 * crowned by a sawtooth of tilted (now solar) panels, with the beige concrete
 * masses of the concert hall, theatre fly towers and galleries stepping down
 * toward Campus Pond on the north.
 *
 * Local frame: +X east along the bar, +Z south. The pond lies toward -Z.
 */

const CONCRETE: Paint = { surface: 'concrete', color: 0xf4efe4 };
const ROOF: Paint = { surface: 'concrete', color: 0xb5ad9f };
const SHADOW: Paint = { surface: 'plain', color: 0x6f6a62 };
const PANEL: Paint = { surface: 'curtain', color: 0x4a5a86 };
const GLASS: Paint = { surface: 'curtain', color: 0x7d8a92 };
const UP: V3 = [0, 1, 0];

const BAR = { x0: -98, x1: 98.5, z0: 19.6, z1: 32.6, under: 8.6, top: 15.6, peak: 18.4 };

const build: LandmarkBuilder = (kit, site) => {
  const outline: Ring = site.footprints['way/30698359']?.polygon[0] ?? [[-100, -40], [100, -40], [100, 32], [-100, 32]];
  const range = groundRange(site.ground, samplePoints(outline, 6));
  const footing = range.min - 1;

  // --- Masses north of the bar: a two-storey concrete base following the mapped outline.
  const masses = clipRing(outline, 0, -1, -BAR.z0);
  const base = 9.5;
  kit.prism([masses], footing, base, CONCRETE, { top: ROOF });
  kit.solidRing(masses);

  // Taller blocks over the base: concert hall, fly towers, east theatre, west galleries.
  const block = (x0: number, x1: number, z0: number, z1: number, h: number, slope = 0, paint: Paint = CONCRETE) => {
    kit.box([x0, base - 0.5, z0], [x1, h - slope, z1], paint, { skip: ['top', 'bottom'] });
    if (slope) {
      // Roof rising toward the bar, as the hall's raked seating does.
      kit.poly([[x0, h - slope, z0], [x0, h, z1], [x1, h, z1], [x1, h - slope, z0]], ROOF, UP);
      kit.poly([[x0, h - slope, z0], [x0, h - slope, z1], [x0, h, z1]], paint, [-1, 0, 0]);
      kit.poly([[x1, h - slope, z0], [x1, h, z1], [x1, h - slope, z1]], paint, [1, 0, 0]);
      kit.wall(x0, z1, x1, z1, h - slope, h, paint);
    } else {
      kit.poly([[x0, h, z0], [x0, h, z1], [x1, h, z1], [x1, h, z0]], ROOF, UP);
    }
  };
  block(-20, 30, -26, 14, 23, 6);          // concert hall
  block(33, 54, -18, 6, 29.5);              // concert hall fly tower
  block(-8, 16, 14, BAR.z0, 15.5);          // lobby link under the bar
  block(70, 101, -57, -18, 17.5);           // east theatre wing
  block(73, 88, -46, -26, 25.5);            // theatre fly tower
  block(-100, -76, -41, -8, 15, 3.5);       // west gallery wing
  block(-58, -30, -26, -6, 13.5, 2.5);      // studio block
  // Gallery glazing and deep recessed bays on every pond-facing wall of the base.
  const ccw = ringArea(masses) > 0 ? masses.slice().reverse() : masses;
  for (let i = 0; i < ccw.length; i++) {
    const [ax, az] = ccw[i]!, [bx, bz] = ccw[(i + 1) % ccw.length]!;
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 9) continue;
    const ux = (bx - ax) / length, uz = (bz - az) / length, nx = -uz, nz = ux;
    if (nz > -0.7) continue;
    const at = (t: number, out: number): [number, number] => [ax + ux * t + nx * out, az + uz * t + nz * out];
    // Seat the gallery glazing on the ground in front of each wall, which falls toward the pond.
    const g = Math.max(site.ground(ax, az), site.ground(bx, bz));
    const [p0, p1] = [at(1.5, 0.05), at(length - 1.5, 0.05)];
    kit.wall(p0[0], p0[1], p1[0], p1[1], g + 0.5, g + 3.6, { ...GLASS, fit: [Math.round(length / 1.6), 1] });
    kit.wall(p0[0], p0[1], p1[0], p1[1], g + 3.6, g + 4.3, SHADOW);
  }
  kit.wall(-19, -26.1, 29, -26.1, 10, 12.5, GLASS);
  kit.wall(70.5, -57.1, 100.5, -57.1, 2, 6, { surface: 'storefront', fit: [10, 1], glow: 0.15 });

  // Vertical concrete pilasters framing the concert hall & fly tower so afternoon light carves relief.
  for (const px of [-16, -4, 8, 20]) {
    kit.box([px, base, -26.9], [px + 1.3, 18.2, -25.8], CONCRETE);
  }
  kit.box([-20.8, 15.8, -27.2], [30.8, 17.0, -25.6], CONCRETE);
  kit.box([-20.8, 15.2, -27.1], [30.8, 15.8, -25.7], SHADOW);

  // Cantilevered upper studio brow & north gallery overhang + terraced amphitheater steps toward Campus Pond.
  kit.box([-59, 10.6, -28.0], [-29, 11.4, -25.8], CONCRETE);
  kit.box([-59, 9.6, -27.6], [-29, 10.6, -25.8], SHADOW);
  const pg = site.ground(4, -36);
  for (let step = 0; step < 6; step++) {
    const zNear = -26.2 - step * 2.5;
    const zFar = zNear - 2.5;
    const topY = pg + 2.8 - step * 0.48;
    kit.box([-24, footing, zFar], [32, topY, zNear], CONCRETE, { top: ROOF });
  }
  kit.box([-26.5, footing, -41.2], [-24.0, pg + 3.2, -26.0], CONCRETE, { top: ROOF });
  kit.box([32.0, footing, -41.2], [34.5, pg + 3.2, -26.0], CONCRETE, { top: ROOF });

  // --- The bar, raised on paired piers with deeper cantilevered soffit shadow.
  const { x0, x1, z0, z1, under, top, peak } = BAR;
  kit.box([x0, under, z0], [x1, top, z1], CONCRETE, { skip: ['top', 'bottom'] });
  kit.poly([[x0, under, z0], [x1, under, z0], [x1, under, z1], [x0, under, z1]], SHADOW, [0, -1, 0]);
  // Shaded soffit band under both bridge lips.
  kit.wall(x0, z1 + 0.04, x1, z1 + 0.04, under, under + 0.85, SHADOW);
  kit.wall(x1, z0 - 0.04, x0, z0 - 0.04, under, under + 0.85, SHADOW);
  const bays = 16, bay = (x1 - x0) / bays;
  for (let i = 0; i <= bays; i++) {
    const x = x0 + i * bay;
    for (const z of [z0 + 1.2, z1 - 2.6]) {
      if (i > 0 && i < bays && i % 2) continue;
      kit.box([x - (i === 0 ? 0 : 0.8), footing, z], [x + (i === bays ? 0 : 0.8), under, z + 1.4], CONCRETE);
    }
  }
  // Sawtooth: one south-facing panel per bay between concrete fins.
  for (let i = 0; i < bays; i++) {
    const a = x0 + i * bay + 0.6, b = x0 + (i + 1) * bay - 0.6;
    kit.poly([[a, top, z1 - 0.4], [b, top, z1 - 0.4], [b, peak, z0 + 0.6], [a, peak, z0 + 0.6]], PANEL, UP);
  }
  for (let i = 0; i <= bays; i++) {
    const x = x0 + i * bay;
    const xa = i === 0 ? x : x - 0.6, xb = i === bays ? x : x + 0.6;
    for (const [fx, n] of [[xa, -1], [xb, 1]] as const) {
      kit.poly([[fx, top, z1 - 0.4], [fx, top, z0], [fx, peak + 0.3, z0]], CONCRETE, [n, 0, 0]);
    }
    kit.poly([[xa, peak + 0.3, z0], [xb, peak + 0.3, z0], [xb, top, z1 - 0.4], [xa, top, z1 - 0.4]], CONCRETE, UP);
  }
  kit.wall(x1, z0, x0, z0, top, peak + 0.3, CONCRETE);
  // Glazed lobbies tucked under the bar, with the sign on the south face.
  kit.box([-30, footing, z0 + 3], [14, under, z1 - 3.5], { surface: 'curtain', color: 0xbfc7cb }, { skip: ['bottom', 'top'] });
  kit.box([42, footing, z0 + 3], [60, under, z1 - 3.5], { surface: 'curtain', color: 0xbfc7cb }, { skip: ['bottom', 'top'] });
  kit.solidBox(-30, z0 + 3, 14, z1 - 3.5);
  kit.solidBox(42, z0 + 3, 60, z1 - 3.5);
  kit.decal('facSign', [-8, under + 2.6, z1], [0, 0, 1], 15, 1.6);

  // Sloped concrete entry ramp & cantilevered upper gallery brow on the west end (photo 03).
  const rw = site.ground(-70, -8);
  const rampLoY = Math.min(site.ground(-92, 12), rw) + 0.1;
  const rampHiY = base - 2.2;
  kit.poly([[-92, rampLoY, 13.5], [-66, rampHiY, 13.5], [-66, rampHiY, 16.5], [-92, rampLoY, 16.5]], ROOF, UP);
  kit.poly([[-92, rampLoY, 16.5], [-66, rampHiY, 16.5], [-66, rampHiY + 1.1, 16.5], [-92, rampLoY + 1.1, 16.5]], CONCRETE, [0, 0, 1]);
  kit.poly([[-92, rampLoY, 13.5], [-92, rampLoY + 1.1, 13.5], [-66, rampHiY + 1.1, 13.5], [-66, rampHiY, 13.5]], CONCRETE, [0, 0, -1]);
  kit.box([-78, footing, 13.6], [-76.8, (rampLoY + rampHiY) * 0.5, 16.4], CONCRETE);

  // Reflecting pools, south plaza skate apron, "The Pants" Corten sculpture, Bromery 10-stair & 6-stair promenade.
  const g = site.ground(-14, 38);
  const poolWater: Paint = { surface: 'plain', color: 0x37474d };
  const plazaDeck: Paint = { surface: 'concrete', color: 0xe6e0d4 };
  const darkSteel: Paint = { surface: 'metalRoof', color: 0x22262b };
  const waxEdge: Paint = { surface: 'metalRoof', color: 0x2b3036 };
  const corten: Paint = { surface: 'terracottaBrick', color: 0xb63923 };
  const cortenShade: Paint = { surface: 'terracottaBrick', color: 0x8f2918 };

  // Helper: smooth sloped concrete transition apron between two heights along X.
  const rampX = (xA: number, yA: number, xB: number, yB: number, zA: number, zB: number) => {
    const bot = Math.min(yA, yB, footing) - 0.5;
    kit.poly([[xA, yA, zA], [xB, yB, zA], [xB, yB, zB], [xA, yA, zB]], plazaDeck, UP);
    kit.poly([[xA, bot, zB], [xA, yA, zB], [xB, yB, zB], [xB, bot, zB]], CONCRETE, [0, 0, 1]);
    kit.poly([[xA, bot, zA], [xB, bot, zA], [xB, yB, zA], [xA, yA, zA]], CONCRETE, [0, 0, -1]);
    if (xA < xB) {
      kit.wall(xA, zB, xA, zA, bot, yA, CONCRETE);
      kit.wall(xB, zA, xB, zB, bot, yB, CONCRETE);
    } else {
      kit.wall(xB, zB, xB, zA, bot, yB, CONCRETE);
      kit.wall(xA, zA, xA, zB, bot, yA, CONCRETE);
    }
  };

  // West triangular reflecting pool + concrete curb.
  kit.poly([[-66, g + 0.08, 33.5], [-20, g + 0.08, 33.5], [-26, g + 0.08, 43.0]], poolWater, UP);
  kit.box([-66, g - 0.15, 33.2], [-20, g + 0.28, 33.6], CONCRETE);
  // East rectangular reflecting pool (trimmed cleanly at x = 53.5 so the Bromery 10-stair plaza sits east of it).
  kit.box([14, g - 0.4, 33.5], [53.5, g + 0.25, 42.5], CONCRETE, { top: poolWater });
  kit.poly([[14, g + 0.26, 33.5], [53.5, g + 0.26, 33.5], [53.5, g + 0.26, 33.9], [14, g + 0.26, 33.9]], CONCRETE, UP);

  // Clean concrete skate plaza apron on the central south plaza around "The Pants" (clear of both pools & underpass x=26).
  const apronY = g + 0.06;
  kit.box([-20, footing, 32.6], [14, apronY, 44.0], CONCRETE, { top: plazaDeck });
  rampX(-21.8, site.ground(-22, 38) - 0.05, -20.0, apronY, 32.6, 44.0);
  // South Plaza Edge Ledge beside "The Pants" (low waxed skate ledge, clear of walk-through path).
  kit.box([3.0, apronY, 41.2], [11.5, apronY + 0.42, 42.2], CONCRETE, { top: plazaDeck });
  kit.box([3.0, apronY + 0.39, 41.18], [11.5, apronY + 0.43, 41.28], waxEdge);
  kit.rail([3.05, apronY + 0.43, 41.24], [11.45, apronY + 0.43, 41.24], 'ledge', 'Bromery Ledge');

  // "The Pants" — folded red Corten steel asymmetric arch sculpture (UMass FAC south plaza).
  // Built as two wide inward-leaning folded legs opening an arch underneath, with wallrideable outer flanks.
  const py = apronY;
  // West leg (angled inward toward bridge apex).
  const wLeg0: V3[] = [[-10.2, py - 0.05, 36.8], [-7.4, py - 0.05, 36.8], [-7.2, py - 0.05, 40.2], [-10.0, py - 0.05, 40.2]];
  const wLeg1: V3[] = [[-8.9, py + 1.85, 37.0], [-6.5, py + 1.85, 37.0], [-6.4, py + 1.85, 40.1], [-8.8, py + 1.85, 40.1]];
  const wLeg2: V3[] = [[-7.5, py + 3.6, 37.3], [-4.8, py + 3.6, 37.3], [-4.7, py + 3.6, 39.8], [-7.4, py + 3.6, 39.8]];
  kit.loft(wLeg0, wLeg1, corten, [-8.3, py + 1.0, 38.5]);
  kit.loft(wLeg1, wLeg2, cortenShade, [-7.1, py + 2.7, 38.5]);
  // East leg (asymmetrical counterbalance plane leaning west).
  const eLeg0: V3[] = [[-2.8, py - 0.05, 36.8], [-0.2, py - 0.05, 36.8], [-0.4, py - 0.05, 40.2], [-3.0, py - 0.05, 40.2]];
  const eLeg1: V3[] = [[-4.0, py + 1.9, 37.0], [-1.3, py + 1.9, 37.0], [-1.5, py + 1.9, 40.1], [-4.1, py + 1.9, 40.1]];
  const eLeg2: V3[] = [[-5.4, py + 3.6, 37.3], [-2.5, py + 3.6, 37.3], [-2.6, py + 3.6, 39.8], [-5.5, py + 3.6, 39.8]];
  kit.loft(eLeg0, eLeg1, corten, [-2.1, py + 1.0, 38.5]);
  kit.loft(eLeg1, eLeg2, cortenShade, [-3.3, py + 2.7, 38.5]);
  // Folded saddle crest joining both legs on top with high asymmetric fin + top cap.
  const saddle0: V3[] = [[-7.5, py + 3.55, 37.3], [-2.5, py + 3.55, 37.3], [-2.6, py + 3.55, 39.8], [-7.4, py + 3.55, 39.8]];
  const saddle1: V3[] = [[-6.8, py + 5.15, 37.6], [-2.9, py + 5.35, 37.7], [-3.1, py + 5.35, 39.5], [-6.9, py + 4.95, 39.5]];
  kit.loft(saddle0, saddle1, corten, [-5.0, py + 4.4, 38.5]);
  kit.poly([saddle1[0]!, saddle1[3]!, saddle1[2]!, saddle1[1]!], cortenShade, UP);
  kit.poly([saddle0[0]!, saddle0[1]!, saddle0[2]!, saddle0[3]!], cortenShade, [0, -1, 0]);
  // Register wallride surfaces along the front (+Z), back (-Z), and outer angled Corten flanks.
  kit.rail([-9.6, py + 1.05, 40.30], [-0.8, py + 1.05, 40.30], 'wallride', 'The Pants');
  kit.rail([-9.6, py + 1.05, 36.70], [-0.8, py + 1.05, 36.70], 'wallride', 'The Pants');
  kit.rail([-10.0, py + 0.85, 37.0], [-8.4, py + 1.85, 40.1], 'wallride', 'The Pants');
  kit.rail([-0.4, py + 0.85, 37.0], [-2.0, py + 1.85, 40.1], 'wallride', 'The Pants');

  // --- Iconic Bromery 10-Stair Plaza (East end of south terrace, x = 54.5..98.5, z = 33.0..44.0)
  const tenLoY = 1.45;
  const tenHiY = 3.25;
  const tenX0 = 73.5;
  const tenX1 = 77.1; // 10 steps * 0.36m run = 3.6m, 10 * 0.18m rise = 1.80m drop
  // Lower run-out deck (16.5m flat apron x = 57..73.5 + smooth entry slope from x = 54.0).
  kit.box([57.0, footing, 33.2], [tenX0, tenLoY, 43.8], CONCRETE, { top: plazaDeck });
  rampX(53.8, Math.max(g + 0.25, site.ground(54, 38) - 0.05), 57.0, tenLoY, 33.2, 43.8);
  // 10 concrete steps spanning z = 34.2..42.8.
  for (let s = 0; s < 10; s++) {
    const sx0 = tenX0 + s * 0.36;
    const stepTop = tenLoY + (s + 1) * 0.18;
    kit.box([sx0, footing, 34.2], [tenX1 + 0.05, stepTop, 42.8], CONCRETE, { top: plazaDeck });
  }
  // Flanking sloped concrete cheek walls (z = 33.2..34.2 and 42.8..43.8) + upper deck (16.5m flat run-up).
  kit.poly([[tenX0, tenLoY, 33.2], [tenX1, tenHiY, 33.2], [tenX1, tenHiY, 34.2], [tenX0, tenLoY, 34.2]], plazaDeck, UP);
  kit.poly([[tenX0, tenLoY, 42.8], [tenX1, tenHiY, 42.8], [tenX1, tenHiY, 43.8], [tenX0, tenLoY, 43.8]], plazaDeck, UP);
  kit.wall(tenX0, 43.8, tenX1, 43.8, footing, tenHiY, CONCRETE);
  kit.box([tenX1, footing, 33.2], [93.6, tenHiY, 43.8], CONCRETE, { top: plazaDeck });
  rampX(93.6, tenHiY, 98.2, site.ground(98, 38) - 0.02, 33.2, 43.8);
  // South return kicker bank along x = 62..71 so skaters can roll up from the south grass too.
  kit.poly([[62.0, site.ground(66, 44.5) - 0.05, 45.0], [71.0, site.ground(66, 44.5) - 0.05, 45.0], [71.0, tenLoY, 43.8], [62.0, tenLoY, 43.8]], plazaDeck, UP);

  // Signature Center Tubular Handrail + Two Side Rails on the Bromery 10-Stair.
  const railDrop = 0.72;
  for (const rz of [34.65, 38.5, 42.35]) {
    kit.beam([tenX0 - 0.25, tenLoY + railDrop, rz], [tenX1 + 0.25, tenHiY + railDrop, rz], 0.08, darkSteel);
    kit.box([tenX0 + 0.08, tenLoY, rz - 0.04], [tenX0 + 0.16, tenLoY + railDrop, rz + 0.04], darkSteel);
    kit.box([tenX1 - 0.16, tenHiY, rz - 0.04], [tenX1 - 0.08, tenHiY + railDrop, rz + 0.04], darkSteel);
    kit.box([75.26, tenLoY + 0.85, rz - 0.04], [75.34, tenLoY + 0.90 + railDrop, rz + 0.04], darkSteel);
    kit.rail([tenX1 + 0.25, tenHiY + railDrop, rz], [tenX0 - 0.25, tenLoY + railDrop, rz], 'rail', 'Bromery 10-Stair');
  }

  // --- North Pond-Facing Promenade: Bromery 6-Stair & Brutalist Waxed Ledges (x = 28..62, z = -44..-31.5)
  const sixLoY = 0.02;
  const sixHiY = 1.07;
  const sixX0 = 46.8;
  const sixX1 = 48.96; // 6 steps * 0.36m = 2.16m run, 6 * 0.175m = 1.05m drop
  // Lower promenade concrete plaza apron (18.8m clear flat run-out overlooking Campus Pond).
  kit.box([28.0, footing, -43.5], [sixX0, sixLoY, -31.8], CONCRETE, { top: plazaDeck });
  rampX(25.2, site.ground(25, -37) - 0.05, 28.0, sixLoY, -43.5, -31.8);
  // 6 concrete steps + angled concrete cheek wall on the north edge + south handrail.
  for (let s = 0; s < 6; s++) {
    const sx0 = sixX0 + s * 0.36;
    const stepTop = sixLoY + (s + 1) * 0.175;
    kit.box([sx0, footing, -41.4], [sixX1 + 0.05, stepTop, -33.8], CONCRETE, { top: plazaDeck });
  }
  kit.poly([[sixX0, sixLoY, -43.5], [sixX1, sixHiY, -43.5], [sixX1, sixHiY, -41.4], [sixX0, sixLoY, -41.4]], plazaDeck, UP);
  kit.wall(sixX0, -43.5, sixX1, -43.5, footing, sixHiY, CONCRETE);
  kit.box([sixX1, footing, -43.5], [61.5, sixHiY, -31.8], CONCRETE, { top: plazaDeck });
  rampX(61.5, sixHiY, 64.8, site.ground(65, -37) - 0.04, -43.5, -31.8);
  // Bromery 6-Stair side handrail + north concrete hubba edge.
  kit.beam([sixX0 - 0.2, sixLoY + 0.68, -34.25], [sixX1 + 0.2, sixHiY + 0.68, -34.25], 0.075, darkSteel);
  kit.box([sixX0 + 0.05, sixLoY, -34.29], [sixX0 + 0.13, sixLoY + 0.68, -34.21], darkSteel);
  kit.box([sixX1 - 0.13, sixHiY, -34.29], [sixX1 - 0.05, sixHiY + 0.68, -34.21], darkSteel);
  kit.rail([sixX1 + 0.2, sixHiY + 0.68, -34.25], [sixX0 - 0.2, sixLoY + 0.68, -34.25], 'rail', 'Bromery 6-Stair');
  // Pond-facing brutalist plaza ledges (clear of center runway z = -41..-34).
  for (const [lx0, lx1, lz0, lz1, lyTop, lBase] of [
    [29.5, 42.5, -42.9, -41.8, sixLoY + 0.42, sixLoY],
    [30.5, 41.5, -33.2, -32.2, sixLoY + 0.48, sixLoY],
    [50.2, 59.5, -42.9, -41.9, sixHiY + 0.42, sixHiY],
  ] as const) {
    kit.box([lx0, lBase, lz0], [lx1, lyTop, lz1], CONCRETE, { top: plazaDeck });
    kit.box([lx0, lyTop - 0.04, lz0 - 0.01], [lx1, lyTop + 0.01, lz1 + 0.01], waxEdge);
    kit.rail([lx0 + 0.05, lyTop + 0.01, (lz0 + lz1) * 0.5], [lx1 - 0.05, lyTop + 0.01, (lz0 + lz1) * 0.5], 'ledge', 'Bromery Ledge');
  }
};

export default build;
