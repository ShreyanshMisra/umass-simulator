import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

/**
 * Lederle Graduate Research Center — pale off-white precast concrete tower &
 * 3-story L-shaped lowrise with pronounced horizontal precast spandrel bands,
 * continuous vertical tower core strip, and muted recessed window groupings.
 * (Building geometry only — surrounding walkways & racks untouched.)
 */

const OFF_WHITE: Paint = { surface: 'concrete', color: 0xf1eee6 };
const TRIM_PRECAST: Paint = { surface: 'concrete', color: 0xe3dfd5 };
const WAFFLE: Paint = { surface: 'lederleWaffle', color: 0xf5f2eb };
const PANEL: Paint = { surface: 'panelGrid', color: 0xeeebe2 };
const RECESSED_GLASS: Paint = { surface: 'curtain', color: 0x263440 };
const DARK_SLIT: Paint = { surface: 'slit', color: 0xd8d3c6 };
const ROOF_MAT: Paint = { surface: 'concrete', color: 0xd4d0c6 };
const METAL_STACK: Paint = { surface: 'metalRoof', color: 0xc2c7cc };

const build: LandmarkBuilder = (kit, site) => {
  const towerRing = site.footprints['way/122196717']!.polygon[0]!;
  const lowRing = site.footprints['way/122196721']!.polygon[0]!;
  const skyRing = site.footprints['way/719082384']?.polygon[0];
  const terrain = groundRange(site.ground, [...samplePoints(towerRing, 4), ...samplePoints(lowRing, 5)]);
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  // 1. Tower Podium Base
  kit.prism([towerRing], footing, floor + 12.8, OFF_WHITE, { top: ROOF_MAT });
  kit.box([-21.6, floor + 7.2, -23.6], [40.8, floor + 11.2, 14.6], PANEL);

  // 2. Main Lederle Tower Core
  const eastTop = floor + 79.5;
  const westTop = floor + 73.5;

  kit.box([-29.6, floor + 12.8, -4.5], [-5.0, eastTop, 21.6], OFF_WHITE, { top: ROOF_MAT });
  kit.box([-5.0, floor + 12.8, -4.5], [11.0, eastTop, 14.4], OFF_WHITE, { top: ROOF_MAT });
  kit.wall(-26.5, 21.66, -8.2, 21.66, floor + 15.0, eastTop - 4.0, { ...WAFFLE, fit: [6, 15] });
  kit.wall(8.8, 14.46, -4.5, 14.46, floor + 15.0, eastTop - 4.0, { ...WAFFLE, fit: [5, 15] });
  kit.wall(-29.66, 2.5, -29.66, 19.0, floor + 15.0, eastTop - 4.0, { ...WAFFLE, fit: [5, 15] });

  kit.box([-21.5, floor + 12.8, -23.4], [11.0, westTop, -4.5], OFF_WHITE, { top: ROOF_MAT });
  kit.wall(8.2, -23.46, -18.5, -23.46, floor + 15.0, westTop - 3.0, { ...PANEL, fit: [10, 14] });
  kit.wall(-21.56, -21.5, -21.56, -6.5, floor + 15.0, westTop - 3.0, { ...PANEL, fit: [6, 14] });

  // Vertical concrete core spine + pronounced horizontal concrete spandrel bands across both wings.
  kit.box([-16.2, floor + 12.8, 21.5], [-12.8, eastTop, 22.1], TRIM_PRECAST);
  kit.box([-8.4, floor + 12.8, -23.9], [-5.2, westTop, -23.3], TRIM_PRECAST);
  for (let sy = floor + 14.6; sy <= westTop - 2.0; sy += 4.2) {
    kit.box([-21.65, sy, -23.62], [11.15, sy + 0.48, -4.4], TRIM_PRECAST);
    kit.box([-29.75, sy, -4.5], [-4.9, sy + 0.48, 21.78], TRIM_PRECAST);
  }

  // Monumental brutalist stair & elevator shear shafts + penthouse machinery.
  kit.box([-2.4, footing, -30.5], [7.8, westTop + 3.2, -23.3], OFF_WHITE, { top: ROOF_MAT });
  kit.wall(1.8, -30.56, 0.8, -30.56, floor + 14.0, westTop + 1.5, DARK_SLIT);
  kit.box([-36.5, footing, 5.4], [-29.5, eastTop - 2.0, 14.8], OFF_WHITE, { top: ROOF_MAT });
  kit.box([10.5, floor + 12.8, -5.0], [14.2, eastTop + 1.8, 4.2], TRIM_PRECAST, { top: ROOF_MAT });

  kit.box([-23.0, eastTop, 1.0], [-9.0, eastTop + 3.4, 15.5], TRIM_PRECAST, { top: ROOF_MAT });
  for (const [sx, sz] of [[-21, 5], [-17, 5], [-13, 5], [-21, 11], [-17, 11], [-13, 11]] as const) {
    kit.box([sx - 0.65, eastTop + 3.4, sz - 0.65], [sx + 0.65, eastTop + 6.4, sz + 0.65], METAL_STACK);
  }
  kit.box([-15.0, westTop, -18.0], [2.0, westTop + 3.0, -9.0], TRIM_PRECAST, { top: ROOF_MAT });

  // 3. Lederle Lowrise (way/122196721) — Pale Precast Horizontal Spandrels + Deeply Recessed Dark Windows
  const lowBaseTop = floor + 4.8;
  const lowRoof = floor + 12.4;
  const insetLow: Ring = lowRing.map(([x, z]) => [
    x + (x > 25 ? -1.1 : 1.1),
    z + (z > 62 ? -1.1 : 1.1),
  ]);
  kit.prism([insetLow], footing, lowBaseTop, RECESSED_GLASS);
  kit.prism([lowRing], lowBaseTop, lowRoof, OFF_WHITE, { top: ROOF_MAT, bottom: TRIM_PRECAST });

  // Recessed darker window groupings between sharp protruding white concrete floor spandrel bands.
  for (const [wy0, wy1] of [[lowBaseTop + 0.9, lowBaseTop + 3.1], [lowBaseTop + 4.4, lowRoof - 0.8]] as const) {
    kit.wall(-20.0, 93.48, -2.5, 93.48, wy0, wy1, { ...RECESSED_GLASS, fit: [8, 1] });
    kit.wall(5.5, 55.58, 54.0, 55.58, wy0, wy1, { ...RECESSED_GLASS, fit: [18, 1] });
    kit.wall(64.0, 55.38, 91.5, 55.38, wy0, wy1, { ...RECESSED_GLASS, fit: [10, 1] });
    kit.wall(-21.58, 36.0, -21.58, 91.5, wy0, wy1, { ...RECESSED_GLASS, fit: [20, 1] });
  }
  for (const by of [lowBaseTop, lowBaseTop + 3.4, lowRoof - 0.55]) {
    kit.box([-21.75, by, 35.5], [-21.3, by + 0.5, 93.6], OFF_WHITE);
    kit.box([5.0, by, 55.1], [92.0, by + 0.5, 55.75], OFF_WHITE);
    kit.box([-21.5, by, 93.1], [-2.0, by + 0.5, 93.68], OFF_WHITE);
  }
  kit.box([-2.7, footing, 85.0], [4.6, lowRoof + 2.6, 94.7], OFF_WHITE, { top: ROOF_MAT });
  kit.box([55.0, footing, 53.0], [63.2, lowRoof + 2.4, 56.2], OFF_WHITE, { top: ROOF_MAT });
  kit.box([16.0, lowRoof, 64.0], [42.0, lowRoof + 2.6, 82.0], TRIM_PRECAST, { top: ROOF_MAT });

  // 4. Elevated Concrete Skybridge (way/719082384)
  if (skyRing) {
    kit.prism([skyRing], floor + 5.0, floor + 9.2, OFF_WHITE, { top: ROOF_MAT, bottom: TRIM_PRECAST });
  } else {
    kit.box([-3.9, floor + 5.0, 14.4], [-0.6, floor + 9.2, 33.6], OFF_WHITE, { top: ROOF_MAT });
  }
};

export default build;
