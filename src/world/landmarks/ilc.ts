import type { LandmarkBuilder, Paint, Ring } from './kit';
import { groundRange, samplePoints, scaleRing } from './kit';

/**
 * Integrative Learning Center (ILC) — lighter warm tan-salmon brick lower wing
 * with wrap-around horizontal ribbon glazing and brick piers, paired with pale
 * limestone/concrete upper stepped classroom volumes, recessed ground lobby,
 * and rooftop mechanical penthouse/gantry screen.
 */

const BRICK: Paint = { surface: 'terracottaBrick', color: 0xe2b4a0 };
const BRICK_DARK: Paint = { surface: 'terracottaBrick', color: 0xc99680 };
const LIMESTONE: Paint = { surface: 'buffLimestone', color: 0xdcd7cd };
const CONCRETE_TRIM: Paint = { surface: 'concrete', color: 0xcbc6bc };
const RIBBON_GLASS: Paint = { surface: 'curtain', color: 0x2b3e4c };
const LOBBY_GLASS: Paint = { surface: 'warmGlass', color: 0x334857 };
const PENTHOUSE: Paint = { surface: 'metalRoof', color: 0xb6bbc2 };
const ROOF: Paint = { surface: 'metalRoof', color: 0xbec2c6 };

const build: LandmarkBuilder = (kit, site) => {
  const ring = site.footprints['way/292876549']!.polygon[0]!;
  const { min } = groundRange(site.ground, samplePoints(ring, 5));
  const floor = Math.min(0, site.ground(0, 0));
  const doorG = site.ground(-24.8, 38.84);
  const soffitBase = Math.max(floor, doorG) + 4.1;
  const footing = min - 1.5;

  // Flush ground foundation skirt (strictly below terrain so entrances walk on natural grade).
  kit.prism([ring], footing, min - 0.15, CONCRETE_TRIM, { top: ROOF });
  kit.solidRing(ring);

  // 1. East stepped tan-brick wing (visible from N Pleasant / Machmer courtyard).
  const eastWing: Ring = [[3.2, -29.1], [48.8, -29.1], [48.8, 4.4], [3.2, 4.4]];
  kit.prism([eastWing], floor + 0.4, floor + 13.6, BRICK, { top: ROOF });
  kit.prism([scaleRing(eastWing, 1.01)], floor + 13.5, floor + 14.0, CONCRETE_TRIM, { top: ROOF });

  // Horizontal ribbon glazing strips + brick vertical piers on east wing faces (+Z & +X & -Z).
  for (const [y0, y1] of [[floor + 4.8, floor + 6.9], [floor + 9.2, floor + 11.4]] as const) {
    kit.box([6.0, y0, 4.28], [47.2, y1, 4.55], RIBBON_GLASS);
    kit.box([48.62, y0, -27.2], [48.95, y1, 3.8], RIBBON_GLASS);
    kit.box([6.0, y0, -29.25], [47.2, y1, -28.98], RIBBON_GLASS);
  }
  // Ground-floor recessed lobby bay + brick piers along east wing +Z & +X corners.
  kit.box([7.5, floor + 0.4, 3.6], [42.0, floor + 3.9, 4.35], LOBBY_GLASS);
  for (let x = 8; x <= 44; x += 9) {
    kit.box([x - 0.65, floor + 0.4, 4.05], [x + 0.65, floor + 4.5, 4.65], BRICK_DARK);
  }

  // 2. Stepped pale limestone central/north-east upper massing (floor + 13.8..18.6)
  // creating the staggered roof height & vertical slit glazing seen in Street View.
  const midUpper: Ring = [[1.2, -26.5], [34.5, -26.5], [34.5, 2.8], [1.2, 2.8]];
  kit.prism([midUpper], floor + 13.6, floor + 18.6, LIMESTONE, { top: ROOF });
  kit.box([10.5, floor + 14.6, 2.7], [31.5, floor + 17.5, 2.95], RIBBON_GLASS);
  kit.box([34.35, floor + 14.6, -22.5], [34.65, floor + 17.5, 1.5], RIBBON_GLASS);

  // West angled limestone & glass main academic bar (x -38.7..6.6, z -29.1..41.9).
  const westWing: Ring = [
    [-27.2, -28.9], [6.6, -29.1], [6.6, 4.4], [1.2, 35.6],
    [0.1, 41.9], [-27.8, 39.8], [-38.7, 37.9], [-34.2, 9.9],
  ];
  kit.prism([westWing], footing, floor + 16.4, LIMESTONE, { top: ROOF });
  kit.prism([scaleRing(westWing, 1.01)], floor + 16.2, floor + 16.8, CONCRETE_TRIM, { top: ROOF });

  // Horizontal window bands & chamfered glass corner projecting cleanly above soffitBase.
  for (const [y0, y1] of [[floor + 4.8, floor + 6.9], [floor + 9.0, floor + 11.3], [floor + 13.2, floor + 15.2]] as const) {
    kit.box([-33.0, Math.max(y0, soffitBase), 39.5], [-0.4, Math.max(y1, soffitBase + 2.0), 42.05], RIBBON_GLASS);
    kit.box([-26.0, y0, -29.25], [5.8, y1, -28.95], RIBBON_GLASS);
  }
  // Projecting glass corner beacon overhanging high above the recessed entrance lobby.
  kit.box([-31.0, soffitBase, 37.2], [-18.5, floor + 16.2, 40.8], RIBBON_GLASS, { top: CONCRETE_TRIM });

  // Ground-floor recessed lobby flanking the clear [-27.2..-22.4] entrance bay at [-24.8, 38.8].
  kit.box([-30.6, footing, 37.2], [-27.2, doorG + 3.8, 38.7], LOBBY_GLASS);
  kit.box([-22.4, footing, 37.2], [-18.2, doorG + 3.8, 38.7], LOBBY_GLASS);
  kit.box([-30.4, soffitBase - 0.3, 38.5], [-17.8, soffitBase + 0.15, 41.6], CONCRETE_TRIM);
  for (const px of [-29.6, -20.2]) {
    kit.box([px - 0.35, footing, 40.4], [px + 0.35, soffitBase - 0.3, 41.2], CONCRETE_TRIM);
  }
  kit.decal('door', [-24.8, doorG + 1.4, 38.8], [0, 0, 1], 4.2, 2.7);

  // West sloping brick/glass atrium flank.
  kit.box([-36.2, floor + 0.4, -18.0], [-28.0, floor + 14.5, 28.0], BRICK);
  for (const [y0, y1] of [[floor + 4.8, floor + 6.9], [floor + 9.4, floor + 11.5]] as const) {
    kit.box([-36.35, y0, -16.0], [-36.05, y1, 26.0], RIBBON_GLASS);
  }

  // Rooftop mechanical penthouse & angled steel gantry louver screen.
  const mech: Ring = [[-16.0, -14.0], [18.0, -14.0], [18.0, 10.0], [-16.0, 10.0]];
  kit.prism([mech], floor + 16.8, floor + 19.8, PENTHOUSE, { top: ROOF });
  for (const x of [-10, 0, 10]) {
    kit.box([x - 0.2, floor + 16.8, 9.8], [x + 0.2, floor + 21.4, 10.4], PENTHOUSE);
  }
  kit.box([-10.2, floor + 21.1, 9.8], [10.2, floor + 21.5, 10.4], PENTHOUSE);
};

export default build;
