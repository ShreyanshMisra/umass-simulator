import { RAIL_JAM_COURSE } from '../../player/rail-jam-course';
import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type V3 } from './kit';

/**
 * Southwest Beach Ski & Snowboard Rail Jam (inspired by the annual UMass Ski & Board Club Rail Jam).
 *
 * Local frame around (-288.5, 638.0), +X east, +Z south:
 * - Drop-in scaffolding tower + truss overhead lights (z = -31.5..-25.2, +6.45m high)
 * - Steep trucked-in packed-snow in-run with orange safety fencing & UMSBC banner (z = -25.2..-10.0)
 * - Curved big-air snow kicker ramp + hay bale cushions (z = -10.0..-3.5, +2.35m lip)
 * - Clean 10m gap over groomed snow pad (z = -3.5..+6.5, open clearSpot center)
 * - Sloped snow landing deck (z = +6.5..+15.5) feeding onto an 11m tubular steel rail (z = +13.5..+24.5)
 * - Blue / silver / red inflatable "UMASS RAIL JAM" finish arch + DJ speaker stacks (z = +26.5..+29.0)
 */

const SNOW: Paint = { surface: 'concrete', color: 0xf4f8fc };
const SNOW_PACK: Paint = { surface: 'concrete', color: 0xdce6f0 };
const TIMBER: Paint = { surface: 'massTimber', color: 0x7b5b3a };
const TRUSS_METAL: Paint = { surface: 'metalRoof', color: 0xb9c2cc };
const DARK_RAIL: Paint = { surface: 'metalRoof', color: 0x1d232b };
const SAFETY_ORANGE: Paint = { surface: 'terracottaBrick', color: 0xe6641c };
const HAY_BALE: Paint = { surface: 'massTimber', color: 0xd5ab54 };
const MAROON_BANNER: Paint = { surface: 'endzoneMaroon', color: 0x881c1c };
const ARCH_BLUE: Paint = { surface: 'plain', color: 0x1a4a94 };
const ARCH_SILVER: Paint = { surface: 'plain', color: 0xdde3eb };
const ARCH_RED: Paint = { surface: 'terracottaBrick', color: 0xc82a2a };
const SPEAKER_BLACK: Paint = { surface: 'plain', color: 0x1e2024 };
const SPOTLIGHT: Paint = { surface: 'plain', color: 0xfff3d4, glow: -0.65 };
const UP: V3 = [0, 1, 0];

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['custom/southwest-rail-jam']?.polygon[0] ?? [
    [-7.5, -32.5], [7.5, -32.5], [7.5, 32.5], [-7.5, 32.5],
  ];
  const terrain = groundRange(site.ground, samplePoints(outer, 4));
  const footing = Math.min(-1.0, terrain.min - 1.2);
  const floorY = terrain.max - 0.12; // Flush with Southwest Beach central lawn (~0.1m above center anchor).

  // 1. Groomed Snow Gap & Run-Out Base Pad (x = -4.8..+4.8, z = -30.5..+30.5).
  kit.box([-4.8, footing, -30.5], [4.8, floorY + 0.08, 30.5], SNOW_PACK, { top: SNOW });
  // Smooth perimeter bevel down into lawn so players can walk or skate right onto the snow bed.
  kit.poly([[-6.0, site.ground(-6, 0) - 0.03, -30.5], [-6.0, site.ground(-6, 0) - 0.03, 30.5], [-4.8, floorY + 0.08, 30.5], [-4.8, floorY + 0.08, -30.5]], SNOW_PACK, UP);
  kit.poly([[4.8, floorY + 0.08, -30.5], [4.8, floorY + 0.08, 30.5], [6.0, site.ground(6, 0) - 0.03, 30.5], [6.0, site.ground(6, 0) - 0.03, -30.5]], SNOW_PACK, UP);
  kit.poly([[-4.8, floorY + 0.08, 30.5], [-4.8, site.ground(0, 32) - 0.03, 32.0], [4.8, site.ground(0, 32) - 0.03, 32.0], [4.8, floorY + 0.08, 30.5]], SNOW_PACK, UP);

  // 2. Drop-In Scaffolding Tower + Overhead Truss Light Bar (z = -31.5..-25.2, top +6.48m).
  const deckY = floorY + RAIL_JAM_COURSE.dropInY;
  kit.box([-3.4, deckY - 0.25, -31.4], [3.4, deckY, -25.2], TIMBER, { top: SNOW });
  for (const px of [-3.2, 0, 3.2]) {
    for (const pz of [-31.2, -28.4, -25.4]) {
      kit.box([px - 0.14, footing, pz - 0.14], [px + 0.14, deckY - 0.22, pz + 0.14], TRUSS_METAL);
    }
  }
  // Cross braces + drop-in safety rails + UMSBC maroon start banner backdrop.
  kit.beam([-3.2, floorY + 0.5, -28.4], [3.2, deckY - 0.5, -28.4], 0.10, TRUSS_METAL);
  kit.beam([3.2, floorY + 0.5, -28.4], [-3.2, deckY - 0.5, -28.4], 0.10, TRUSS_METAL);
  kit.box([-3.3, deckY, -31.3], [-3.18, deckY + 1.0, -25.2], TRUSS_METAL);
  kit.box([3.18, deckY, -31.3], [3.3, deckY + 1.0, -25.2], TRUSS_METAL);
  kit.box([-3.2, deckY, -31.3], [3.2, deckY + 1.4, -31.1], MAROON_BANNER);
  kit.decal('umassRailJamSign', [0, deckY + 0.85, -31.02], [0, 0, 1], 4.8, 0.95);
  // Overhead Truss Rig with 4 stadium light cans at z = -26.2.
  const trussY = deckY + 2.35;
  kit.box([-3.65, floorY, -26.4], [-3.45, trussY, -26.15], TRUSS_METAL);
  kit.box([3.45, floorY, -26.4], [3.65, trussY, -26.15], TRUSS_METAL);
  kit.box([-3.65, trussY - 0.28, -26.42], [3.65, trussY + 0.12, -26.12], TRUSS_METAL);
  for (const lx of [-2.4, -0.8, 0.8, 2.4]) {
    kit.box([lx - 0.22, trussY - 0.48, -26.38], [lx + 0.22, trussY - 0.26, -26.14], DARK_RAIL);
    kit.box([lx - 0.16, trussY - 0.50, -26.32], [lx + 0.16, trussY - 0.45, -26.18], SPOTLIGHT);
  }

  // 3. Steep Snow In-Run (z = -25.2..-10.0) descending from deckY to troughY (+0.52m).
  const troughY = floorY + 0.52;
  const rw = 2.6;
  kit.poly([[-rw, deckY, -25.2], [-rw, troughY, -10.0], [rw, troughY, -10.0], [rw, deckY, -25.2]], SNOW, UP);
  kit.poly([[-rw, footing, -25.2], [-rw, footing, -10.0], [-rw, troughY, -10.0], [-rw, deckY, -25.2]], SNOW_PACK, [-1, 0, 0]);
  kit.poly([[rw, footing, -10.0], [rw, footing, -25.2], [rw, deckY, -25.2], [rw, troughY, -10.0]], SNOW_PACK, [1, 0, 0]);

  // 4. Curved Big-Air Snow Kicker Ramp (z = -10.0..-3.5, rising to +2.38m lip) + Hay-Bale Core.
  const kickLipY = floorY + RAIL_JAM_COURSE.kickerLipY;
  const kSegs = 5;
  for (let i = 0; i < kSegs; i++) {
    const t0 = i / kSegs;
    const t1 = (i + 1) / kSegs;
    const z0 = -10.0 + t0 * 6.5;
    const z1 = -10.0 + t1 * 6.5;
    const y0 = troughY + t0 * t0 * (kickLipY - troughY);
    const y1 = troughY + t1 * t1 * (kickLipY - troughY);
    kit.poly([[-rw, y0, z0], [-rw, y1, z1], [rw, y1, z1], [rw, y0, z0]], SNOW, UP);
    kit.poly([[-rw, floorY, z0], [-rw, floorY, z1], [-rw, y1, z1], [-rw, y0, z0]], SNOW_PACK, [-1, 0, 0]);
    kit.poly([[rw, floorY, z1], [rw, floorY, z0], [rw, y0, z0], [rw, y1, z1]], SNOW_PACK, [1, 0, 0]);
  }
  // Vertical south face of kicker showing packed hay bales beneath snow cap.
  kit.wall(-rw, -3.5, rw, -3.5, floorY, kickLipY - 0.35, HAY_BALE);
  kit.wall(-rw, -3.5, rw, -3.5, kickLipY - 0.35, kickLipY, SNOW_PACK);

  // 5. Sloped Snow Landing Deck (z = +6.5..+15.5, sloping smoothly +2.32m -> +0.16m).
  const landHiY = floorY + RAIL_JAM_COURSE.landingStartY;
  const landLoY = floorY + 0.16;
  const lw = 3.5;
  kit.poly([[-lw, landHiY, 6.5], [-lw, landLoY, 15.5], [lw, landLoY, 15.5], [lw, landHiY, 6.5]], SNOW, UP);
  kit.wall(lw, 6.5, -lw, 6.5, floorY, landHiY, HAY_BALE);
  kit.poly([[-lw, floorY, 6.5], [-lw, floorY, 15.5], [-lw, landLoY, 15.5], [-lw, landHiY, 6.5]], SNOW_PACK, [-1, 0, 0]);
  kit.poly([[lw, floorY, 15.5], [lw, floorY, 6.5], [lw, landHiY, 6.5], [lw, landLoY, 15.5]], SNOW_PACK, [1, 0, 0]);

  // 6. Long Down/Flat Metal Jam Rail (11.0m total: z = +13.5..+17.5 down, +17.5..+24.5 flat).
  const rTopY = floorY + RAIL_JAM_COURSE.railTopY;
  const rFlatY = floorY + RAIL_JAM_COURSE.railFlatY;
  kit.beam([0, rTopY, RAIL_JAM_COURSE.railStartZ], [0, rFlatY, RAIL_JAM_COURSE.railBendZ], 0.11, DARK_RAIL);
  kit.beam([0, rFlatY, RAIL_JAM_COURSE.railBendZ], [0, rFlatY, RAIL_JAM_COURSE.railEndZ], 0.11, DARK_RAIL);
  // 4 cylindrical vertical stanchions + painted UMSBC blue rail endcaps.
  for (const [pz, py] of [
    [13.9, rTopY - 0.04],
    [17.5, rFlatY],
    [20.9, rFlatY],
    [24.2, rFlatY],
  ] as const) {
    kit.box([-0.055, floorY, pz - 0.055], [0.055, py, pz + 0.055], DARK_RAIL);
  }
  kit.box([-0.07, rFlatY - 0.06, RAIL_JAM_COURSE.railEndZ - 0.12], [0.07, rFlatY + 0.06, RAIL_JAM_COURSE.railEndZ + 0.04], ARCH_BLUE);
  kit.rail([0, rTopY, RAIL_JAM_COURSE.railStartZ], [0, rFlatY, RAIL_JAM_COURSE.railBendZ], 'rail', 'Southwest Rail Jam');
  kit.rail([0, rFlatY, RAIL_JAM_COURSE.railBendZ], [0, rFlatY, RAIL_JAM_COURSE.railEndZ], 'rail', 'Southwest Rail Jam');

  // 7. Blue / Silver / Red Inflatable "UMASS RAIL JAM" Finish Arch (z = +27.6).
  const az = RAIL_JAM_COURSE.archZ;
  for (const side of [-1, 1] as const) {
    const legLo = side * 4.05;
    const legMid = side * 3.85;
    const legHi = side * 2.55;
    kit.box([Math.min(legLo, legMid) - 0.55, floorY, az - 0.65], [Math.max(legLo, legMid) + 0.55, floorY + 2.25, az + 0.65], ARCH_BLUE);
    kit.beam([legMid, floorY + 2.15, az], [legHi, floorY + 4.35, az], 1.15, ARCH_SILVER);
  }
  kit.box([-2.75, floorY + 4.05, az - 0.7], [2.75, floorY + 5.25, az + 0.7], ARCH_RED);
  kit.decal('umassRailJamSign', [0, floorY + 4.65, az - 0.71], [0, 0, -1], 5.1, 0.92);
  kit.decal('umassRailJamSign', [0, floorY + 4.65, az + 0.71], [0, 0, 1], 5.1, 0.92);

  // 8. Spectator Hay-Bale Barricades, Orange Safety Fencing & Dual DJ Speaker Stacks.
  for (const side of [-1, 1] as const) {
    const fx = side * 4.95;
    for (let pz = -22; pz <= 28; pz += 6) {
      kit.box([fx - 0.06, floorY, pz - 0.06], [fx + 0.06, floorY + 1.05, pz + 0.06], DARK_RAIL);
    }
    kit.box([fx - 0.04, floorY + 0.25, -22], [fx + 0.04, floorY + 0.95, 28], SAFETY_ORANGE);
    // Hay bales along landing gap edge + DJ speaker stacks beside finish arch.
    kit.box([side * 4.1 - 0.45, floorY, -1.5], [side * 4.1 + 0.45, floorY + 0.72, 3.5], HAY_BALE);
    kit.box([side * 5.6 - 0.55, floorY, az - 1.4], [side * 5.6 + 0.55, floorY + 1.95, az - 0.3], SPEAKER_BLACK);
    kit.box([side * 5.6 - 0.4, floorY + 0.3, az - 1.42], [side * 5.6 + 0.4, floorY + 1.75, az - 1.38], DARK_RAIL);
  }
};

export default build;
