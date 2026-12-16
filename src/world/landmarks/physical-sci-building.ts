import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

/**
 * Physical Sciences Building — crisp off-white / light-grey stone cladding with
 * tall vertical curtain-glass window bays and dark mullions, paired with a stepped
 * entrance canopy and clean ground entry transition.
 */

const STONE: Paint = { surface: 'concrete', color: 0xe3e1da };
const STONE_TRIM: Paint = { surface: 'concrete', color: 0xd0cec6 };
const GLASS: Paint = { surface: 'curtain', color: 0x2c3f4d };
const WARM_GLASS: Paint = { surface: 'warmGlass', color: 0x354958, glow: -0.2 };
const DARK_METAL: Paint = { surface: 'metalRoof', color: 0x31363c };
const ROOF_MAT: Paint = { surface: 'metalRoof', color: 0xbac0c5 };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/678935094']!.polygon[0]!;
  const skyRing = site.footprints['way/719082383']?.polygon[0];
  const terrain = groundRange(site.ground, samplePoints(outer, 3));
  const floor = terrain.max;
  const eastDoorG = site.ground(10.2, 14.89);
  const footing = terrain.min - 1.2;

  const eastPeak = floor + 16.6;
  const westEave = floor + 12.2;

  // 1. Main Stepped Off-White Stone Massing
  kit.box([6.0, footing, -13.7], [31.5, eastPeak, 14.8], STONE, { top: ROOF_MAT });
  kit.box([-29.5, footing, -13.7], [6.0, floor + 14.0, 11.2], STONE, { top: ROOF_MAT });
  kit.box([-32.6, footing, -13.7], [-29.5, westEave, 11.2], STONE_TRIM, { top: ROOF_MAT });

  // Tall vertical glass window bays + crisp dark mullions along East (+X = 31.5) & South (+Z = 14.8)
  for (let i = 0; i < 5; i++) {
    const z = -10.4 + i * 5.2;
    kit.wall(31.58, z + 2.3, 31.58, z, floor + 0.5, floor + 13.0, { ...GLASS, fit: [1, 3] });
    kit.box([31.5, floor + 0.5, z - 0.08], [31.66, floor + 13.1, z + 0.08], DARK_METAL);
    const x = 17.2 + i * 2.85;
    kit.wall(x, 14.88, x + 1.25, 14.88, floor + 0.5, floor + 13.0, { ...GLASS, fit: [1, 3] });
    kit.box([x - 0.07, floor + 0.5, 14.8], [x + 0.07, floor + 13.1, 14.96], DARK_METAL);
  }
  kit.box([31.2, footing, 13.4], [31.65, eastPeak, 13.85], DARK_METAL);

  for (let i = 0; i < 7; i++) {
    const x = -22.0 + i * 7.6;
    kit.wall(x + 2.6, -13.76, x, -13.76, floor + 4.8, floor + 11.2, { ...GLASS, fit: [2, 2] });
  }

  // 2. Cantilevered 2-Story Glass Corner & Stepped Entrance Canopy at [10.2, 14.89]
  kit.box([5.5, footing, 11.2], [15.2, floor + 4.3, 14.8], WARM_GLASS);
  kit.box([5.6, eastDoorG + 3.85, 14.6], [15.0, eastDoorG + 4.3, 17.1], DARK_METAL, { skip: [] });
  kit.box([7.8, footing, 14.8], [12.6, eastDoorG + 0.08, 17.4], STONE_TRIM);
  kit.decal('door', [10.2, eastDoorG + 1.5, 14.85], [0, 0, 1], 2.8, 2.9);

  kit.box([5.5, floor + 4.3, 11.2], [15.2, floor + 13.6, 16.2], GLASS, { top: ROOF_MAT, skip: [] });
  kit.box([5.4, floor + 4.2, 11.2], [15.3, floor + 4.6, 16.3], DARK_METAL, { skip: [] });
  for (let x = 5.6; x <= 15.1; x += 1.58) {
    kit.box([x - 0.06, floor + 4.3, 16.12], [x + 0.06, floor + 13.6, 16.36], DARK_METAL);
  }
  for (let z = 11.6; z <= 16.0; z += 1.5) {
    kit.box([15.12, floor + 4.3, z - 0.06], [15.36, floor + 13.6, z + 0.06], DARK_METAL);
    kit.box([5.36, floor + 4.3, z - 0.06], [5.58, floor + 13.6, z + 0.06], DARK_METAL);
  }

  // 3. Stepped & Finned South-West Wing in Crisp Pale Stone
  const stepA: Ring = [[-8.4, 10.9], [5.5, 10.9], [5.5, 14.8], [-8.4, 11.6]];
  const stepB: Ring = [[-29.5, 11.2], [-8.4, 10.9], [-8.4, 11.6], [-29.5, 15.8]];
  kit.prism([stepA], footing, floor + 14.2, GLASS, { top: ROOF_MAT });
  kit.prism([stepB], footing, floor + 9.2, GLASS, { top: ROOF_MAT });
  for (let i = 0; i <= 11; i++) {
    const t = i / 11;
    const x = -28.5 + t * 32.5;
    const zBase = 15.6 - t * 3.8;
    const finTop = floor + (x < -8.4 ? 9.6 : 14.5);
    kit.box([x - 0.18, footing, zBase - 0.6], [x + 0.18, finTop, zBase + 0.85], STONE_TRIM);
  }
  kit.box([-20.5, footing, 18.2], [-4.5, floor + 1.0, 19.0], STONE_TRIM);

  // 4. Skyway & Roof Exhaust Stacks
  if (skyRing) {
    kit.prism([skyRing], floor + 4.8, floor + 8.6, GLASS, { top: ROOF_MAT, bottom: DARK_METAL });
  }
  for (const [sx, sz] of [[10, -4], [14, -4], [18, -4]] as const) {
    kit.box([sx - 0.6, eastPeak, sz - 0.6], [sx + 0.6, eastPeak + 2.2, sz + 0.6], ROOF_MAT);
  }
};

export default build;
