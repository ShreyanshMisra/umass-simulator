import { groundRange, samplePoints, type LandmarkBuilder, type Paint } from './kit';

/**
 * Worcester Commons — muted warm red-brown brick volumes, low brick ground knee
 * wall under recessed storefront glazing, denser upper window rhythm, and a
 * slimmer, sleeker cantilevered silver roof canopy over the 2nd-floor pavilion.
 */

const BRICK: Paint = { surface: 'terracottaBrick', color: 0xd6937e };
const DARK_STONE: Paint = { surface: 'granite', color: 0x5c6066 };
const TIMBER: Paint = { surface: 'massTimber', color: 0xb8804e };
const SILVER_FASCIA: Paint = { surface: 'concrete', color: 0xd4d8dd };
const GLASS: Paint = { surface: 'warmGlass', color: 0x567180, glow: -0.15 };
const DARK_GLASS: Paint = { surface: 'curtain', color: 0x324552 };
const STORE_GLASS: Paint = { surface: 'storefront' };
const ROOF_MAT: Paint = { surface: 'metalRoof', color: 0xc2c6ca };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/217056238']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 3));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  const groundTop = floor + 4.4;
  const cantTop = floor + 9.6;
  const roofTop = floor + 14.8;

  // 1. Main 3-Story Muted Brick Massing with Low Brick Knee Base (x = -32.4..37.1, z = -13.6..18.1)
  kit.box([-32.4, footing, -13.6], [37.1, floor + 1.35, 18.1], BRICK);
  kit.box([-32.4, floor + 1.35, -13.6], [37.1, groundTop, 18.1], DARK_STONE);
  kit.box([-32.4, groundTop, -13.6], [37.1, roofTop, 18.1], BRICK, { top: ROOF_MAT });
  kit.box([-32.6, roofTop - 0.3, -13.8], [37.3, roofTop + 0.12, 18.3], SILVER_FASCIA, { top: ROOF_MAT });
  kit.box([-30.7, footing, 18.1], [2.4, cantTop - 0.6, 21.7], BRICK, { top: ROOF_MAT });

  // Denser 2nd & 3rd floor vertical punched window rhythm across north & south flanks
  for (let i = 0; i < 11; i++) {
    const x = 5.4 + i * 2.85;
    kit.wall(x + 1.15, -13.66, x, -13.66, floor + 5.6, floor + 8.6, { ...DARK_GLASS, fit: [1, 1] });
    kit.wall(x + 1.15, -13.66, x, -13.66, floor + 10.6, floor + 13.6, { ...DARK_GLASS, fit: [1, 1] });
  }
  kit.wall(35.0, -13.66, 6.0, -13.66, floor + 1.4, floor + 3.8, STORE_GLASS);

  for (let i = 0; i < 14; i++) {
    const x = -31.0 + i * 2.5;
    kit.wall(x + 1.15, -13.66, x, -13.66, floor + 10.6, floor + 13.6, { ...DARK_GLASS, fit: [1, 1] });
  }
  for (let i = 0; i < 8; i++) {
    const z = -12.0 + i * 3.8;
    kit.wall(-32.46, z + 1.3, -32.46, z, floor + 10.6, floor + 13.6, { ...DARK_GLASS, fit: [1, 1] });
  }

  // 2. Low Brick Base + Recessed Storefront Glass under the Cantilever (x = -31.8..4.0)
  kit.box([-31.8, footing, -21.2], [3.8, floor + 1.25, -13.6], BRICK);
  kit.box([-31.8, floor + 1.25, -21.2], [3.8, groundTop, -13.6], STORE_GLASS);
  kit.box([-32.0, groundTop - 0.75, -21.4], [4.0, groundTop, -13.6], TIMBER);
  for (let x = -31.5; x <= 3.5; x += 6.9) {
    kit.box([x - 0.4, footing, -22.0], [x + 0.4, groundTop, -21.0], DARK_STONE);
  }
  kit.decal('door', [-9.8, floor + 1.5, -21.25], [0, 0, -1], 2.8, 2.9);

  // 3. Slimmed 2nd-Floor Glazed Pavilion & Roof Overhang (x = -32.4..4.2, z = -23.4..-13.6)
  kit.box([-32.4, groundTop, -23.4], [4.2, groundTop + 0.55, -13.5], SILVER_FASCIA);
  kit.box([-32.2, groundTop + 0.55, -23.2], [4.0, cantTop - 0.3, -13.6], GLASS);
  for (let x = -31.8; x <= 3.8; x += 2.2) {
    kit.box([x - 0.06, groundTop + 0.55, -23.32], [x + 0.06, cantTop - 0.3, -23.12], TIMBER);
  }
  for (let z = -22.8; z <= -14.2; z += 2.2) {
    kit.box([-32.32, groundTop + 0.55, z - 0.06], [-32.12, cantTop - 0.3, z + 0.06], TIMBER);
  }
  kit.box([-33.1, cantTop - 0.3, -24.1], [4.6, cantTop + 0.1, -13.5], SILVER_FASCIA, { top: ROOF_MAT });
  kit.box([-33.0, cantTop - 0.36, -24.0], [4.5, cantTop - 0.3, -13.6], TIMBER);

  kit.decal('worcesterSign', [-24.5, groundTop + 0.3, -23.44], [0, 0, -1], 9.2, 1.0);
  kit.decal('worcesterSign', [-9.8, groundTop - 0.3, -21.45], [0, 0, -1], 6.4, 0.72);
};

export default build;
