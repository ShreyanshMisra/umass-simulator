import { groundRange, samplePoints, type LandmarkBuilder, type Paint } from './kit';

const brick: Paint = { surface: 'terracottaBrick', color: 0xc26348 };
const darkStone: Paint = { surface: 'granite', color: 0x5c6066 };
const timber: Paint = { surface: 'massTimber', color: 0xc98d56 };
const silverFascia: Paint = { surface: 'concrete', color: 0xd9dde2 };
const glass: Paint = { surface: 'warmGlass', color: 0x7a96a3 };
const darkGlass: Paint = { surface: 'curtain', color: 0x4b6270 };
const storeGlass: Paint = { surface: 'storefront' };
const roofMat: Paint = { surface: 'metalRoof', color: 0xc8ccd0 };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/217056238']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 3));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  const groundTop = floor + 4.4;
  const cantTop = floor + 9.8;
  const roofTop = floor + 14.8;

  // 1. Main 3-story Red-Brick Massing (x = -32.4..37.1, z = -13.6..18.1)
  kit.box([-32.4, footing, -13.6], [37.1, groundTop, 18.1], darkStone);
  kit.box([-32.4, groundTop, -13.6], [37.1, roofTop, 18.1], brick, { top: roofMat });
  // Thin silver coping parapet trim at roofline.
  kit.box([-32.6, roofTop - 0.35, -13.8], [37.3, roofTop + 0.15, 18.3], silverFascia, { top: roofMat });
  // East low service wing projection (x = -30.7..2.4, z = 18.1..21.7).
  kit.box([-30.7, footing, 18.1], [2.4, cantTop - 0.6, 21.7], brick, { top: roofMat });

  // North brick wing west wall (x = 4.3..37.1, z = -13.65, facing East Experiment Station).
  for (let i = 0; i < 8; i++) {
    const x = 6.2 + i * 3.85;
    kit.wall(x + 1.3, -13.66, x, -13.66, floor + 5.6, floor + 8.6, { ...darkGlass, fit: [1, 1] });
    kit.wall(x + 1.3, -13.66, x, -13.66, floor + 10.7, floor + 13.5, { ...darkGlass, fit: [1, 1] });
  }
  kit.wall(35.0, -13.66, 6.0, -13.66, floor + 0.7, floor + 3.6, storeGlass);

  // 3rd floor continuous punched window strip above the cantilevered canopy (x = -31..4).
  for (let i = 0; i < 11; i++) {
    const x = -30.5 + i * 3.2;
    kit.wall(x + 1.3, -13.66, x, -13.66, floor + 10.9, floor + 13.6, { ...darkGlass, fit: [1, 1] });
  }
  // South brick gable/end wall windows (x = -32.45).
  for (let i = 0; i < 6; i++) {
    const z = -11.5 + i * 5.2;
    kit.wall(-32.46, z + 1.4, -32.46, z, floor + 10.9, floor + 13.6, { ...darkGlass, fit: [1, 1] });
  }

  // 2. Ground-Floor Recessed Storefront + Dark Stone Piers under the Cantilever (x = -31.8..4.0, z = -22.2..-13.6).
  kit.box([-31.8, footing, -21.2], [3.8, groundTop, -13.6], storeGlass);
  // Warm wood soffit header & dark masonry piers along the ground colonnade.
  kit.box([-32.0, groundTop - 0.9, -21.4], [4.0, groundTop, -13.6], timber);
  for (let x = -31.5; x <= 3.5; x += 6.9) {
    kit.box([x - 0.45, footing, -22.2], [x + 0.45, groundTop, -21.0], darkStone);
  }
  kit.decal('door', [-9.8, floor + 1.5, -21.25], [0, 0, -1], 2.8, 2.9);

  // 3. Iconic Cantilevered 2nd-Floor Glass Dining Pavilion (x = -32.4..4.2, z = -23.4..-13.6).
  // Bottom silver fascia beam.
  kit.box([-32.5, groundTop, -23.5], [4.3, groundTop + 0.75, -13.5], silverFascia);
  // Floor-to-ceiling wraparound glazing.
  kit.box([-32.3, groundTop + 0.75, -23.3], [4.1, cantTop - 0.55, -13.6], glass);
  // Timber vertical mullions around the west & south glazed pavilion.
  for (let x = -31.8; x <= 3.8; x += 2.2) {
    kit.box([x - 0.06, groundTop + 0.75, -23.42], [x + 0.06, cantTop - 0.55, -23.22], timber);
  }
  for (let z = -22.8; z <= -14.2; z += 2.2) {
    kit.box([-32.42, groundTop + 0.75, z - 0.06], [-32.22, cantTop - 0.55, z + 0.06], timber);
  }
  // Deep cantilevered white/silver roof canopy with warm timber soffit.
  kit.box([-33.8, cantTop - 0.55, -24.8], [5.0, cantTop + 0.15, -13.5], silverFascia, { top: roofMat });
  kit.box([-33.6, cantTop - 0.62, -24.6], [4.8, cantTop - 0.55, -13.6], timber);

  // WORCESTER COMMONS signs on the west cantilever fascia & lower entry.
  kit.decal('worcesterSign', [-24.5, groundTop + 0.42, -23.54], [0, 0, -1], 9.2, 1.1);
  kit.decal('worcesterSign', [-9.8, groundTop - 0.35, -21.45], [0, 0, -1], 6.4, 0.75);
};

export default build;
