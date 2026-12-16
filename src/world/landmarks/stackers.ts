import { body, facade } from './downtown-kit';
import { clipRing, groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

/**
 * Stacker's Pub & North Pleasant Street Corner Block:
 * - Corner two-story white-clapboard New England house (north section z <= 5.8)
 *   with steep pitched gable roof, brick chimney, asymmetric residential windows,
 *   and a wraparound covered front/north porch + railing clear of ENTRANCES.
 * - Adjacent stepped-down dark-brick / navy commercial wing (south section z >= 5.8).
 *
 * Local frame: +X east, +Z south; the street front faces -X.
 */

const CLAPBOARD: Paint = { surface: 'clapboard', color: 0xf7f4ec };
const BRICK: Paint = { surface: 'oldBrick', color: 0xdab4a4 };
const NAVY: Paint = { surface: 'clapboard', color: 0x2c3442 };
const TRIM: Paint = { surface: 'plain', color: 0xf4f1ea };
const PORCH_DECK: Paint = { surface: 'concrete', color: 0x878076 };
const ROOF: Paint = { surface: 'slate', color: 0x4b4f56 };
const DARK_GLASS: Paint = { surface: 'storefront', color: 0x455560 };

const build: LandmarkBuilder = (kit, site) => {
  const ring: Ring = site.footprints['way/354595950']?.polygon[0] ?? [[-4.5, -4], [15.5, -4], [15.7, 27.5], [-4.6, 27]];
  const houseRing = clipRing(ring, 0, -1, -5.8);
  const southRing = clipRing(ring, 0, 1, 5.8);

  const range = groundRange(site.ground, samplePoints(ring, 2));
  const floor = range.max + 0.12;
  const footing = range.min - 1;

  // 1. Two-story white New England house at the corner (z <= 5.8)
  const houseEave = floor + 6.4;
  if (houseRing.length >= 3) {
    kit.prism([houseRing], footing, houseEave, CLAPBOARD, { top: ROOF });
    kit.roof({
      x0: -4.6,
      x1: 15.5,
      z0: -4.05,
      z1: 5.8,
      eave: houseEave,
      ridge: houseEave + 3.2,
      along: 'x',
      ends: ['gable', 'gable'],
      overhang: 0.4,
      surface: 'slate',
      color: 0x4b4f56,
      gableWall: CLAPBOARD,
    });
    // Brick chimney rising from the ridge
    kit.box([1.8, houseEave + 2.2, 0.3], [2.75, houseEave + 4.4, 1.25], BRICK, { top: TRIM });
  } else {
    body(kit, site, ring, 7.6, CLAPBOARD);
  }

  // 2. Stepped-down adjacent red-brick commercial wing (z >= 5.8)
  if (southRing.length >= 3) {
    kit.prism([southRing], footing, floor + 6.1, BRICK, { top: { surface: 'plain', color: 0x3b3835 } });
  }

  // Wraparound covered porch & street facade on the white corner house (-X facing North Pleasant St)
  facade(kit, [-4.6, -4], -Math.PI / 2, floor, f => {
    const porchD = 1.65;
    const porchFloor = 0.22;
    const porchEave = 3.05;
    const porchTop = 3.75;

    // Raised porch deck & solid foundation skirt (-X front x=0..9.8 and north wrap x=-1.1..0)
    kit.box([-1.1, -1.2, 0.0], [9.8, porchFloor, porchD], PORCH_DECK);
    // Walk-up step right at the Stacker's red door (x = 8.65 -> local z = 4.65)
    kit.box([7.85, -0.5, porchD], [9.45, 0.11, porchD + 0.55], PORCH_DECK);

    // Sloped covered porch roof along front + wraparound north return
    kit.poly([[0, porchEave, porchD + 0.15], [9.85, porchEave, porchD + 0.15], [9.85, porchTop, 0.05], [-1.15, porchTop, 0.05]], ROOF, [0, 1, 0]);
    kit.poly([[-1.15, porchEave, -0.05], [-1.15, porchEave, porchD + 0.15], [0, porchEave, porchD + 0.15], [-1.15, porchTop, 0.05]], ROOF, [0, 1, 0]);
    // Crisp white porch fascia beam
    kit.box([-1.15, porchEave - 0.22, porchD], [9.85, porchEave + 0.04, porchD + 0.16], TRIM);
    kit.box([-1.18, porchEave - 0.22, -0.1], [-1.06, porchEave + 0.04, porchD + 0.16], TRIM);

    // Porch posts & white railing (open gap from x=7.75 to x=9.55 so ENTRANCES door at 8.65 is completely clear)
    const posts = [-1.05, 1.4, 4.1, 6.8, 7.75, 9.55];
    for (const px of posts) {
      kit.box([px - 0.07, porchFloor, porchD - 0.02], [px + 0.07, porchEave, porchD + 0.12], TRIM);
    }
    // White porch railings between posts (skipping the door gap [7.75..9.55])
    kit.box([-1.05, porchFloor + 0.78, porchD + 0.01], [7.75, porchFloor + 0.87, porchD + 0.09], TRIM);
    kit.box([-1.05, porchFloor + 0.12, porchD + 0.01], [7.75, porchFloor + 0.20, porchD + 0.09], TRIM);
    for (let bx = -0.8; bx < 7.65; bx += 0.42) {
      kit.box([bx, porchFloor + 0.20, porchD + 0.03], [bx + 0.045, porchFloor + 0.78, porchD + 0.07], TRIM);
    }

    // Storefront glass & red door under the covered porch
    kit.wall(0.5, 0.08, 7.4, 0.08, 0.3, 2.75, { ...DARK_GLASS, fit: [3, 1], glow: 0.28 });
    f.decal('doorRed', 8.65, 1.32, 1.15, 2.2, 0, 0.11);
    f.decal('neonBeer', 2.2, 2.15, 1.2, 0.6, 1.1, 0.12);
    f.decal('stackersSign', 4.4, 2.94, 5.4, 0.34, 0.2, porchD + 0.18);

    // Asymmetric 2nd-floor residential windows & gable attic window
    for (const [wx, wy, ww, wh] of [
      [1.4, 5.05, 1.05, 1.55],
      [3.9, 5.05, 1.05, 1.55],
      [7.4, 5.05, 1.1, 1.55],
      [4.9, 7.65, 0.95, 1.25],
    ] as const) {
      f.decal('sashWindow', wx, wy, ww, wh, 0, 0.08);
    }
    f.blade('stackersSign', 9.3, 5.1, 0.55, 1.7);
    f.beerSpot(8.6);
  });

  // North side (-Z) wraparound porch continuation & residential windows (stays clear of Monkey Bar 1.9m north)
  facade(kit, [5.5, -4.05], Math.PI, floor, f => {
    kit.box([0, -1.2, 0], [10.1, 0.22, 1.1], PORCH_DECK);
    kit.poly([[0, 3.05, 1.15], [10.1, 3.05, 1.15], [10.1, 3.75, 0.05], [0, 3.75, 0.05]], ROOF, [0, 1, 0]);
    kit.box([0, 2.83, 1.0], [10.1, 3.09, 1.16], TRIM);
    for (const px of [2.5, 5.5, 8.8]) {
      kit.box([px - 0.06, 0.22, 0.98], [px + 0.06, 3.05, 1.12], TRIM);
    }
    kit.box([0, 0.95, 1.02], [9.9, 1.04, 1.09], TRIM);
    for (const wx of [1.8, 5.0, 8.2]) {
      f.decal('sashWindow', wx, 5.0, 1.0, 1.5, 0, 0.08);
    }
  });

  // Stepped-down south commercial wing (oyster bar / adjacent retail)
  facade(kit, [-3.05, 5.8], -Math.PI / 2, floor, f => {
    f.panel(0, 14.4, 0, 3.6, NAVY, 0.08);
    for (let x = 0.6; x < 13.5; x += 3.4) {
      kit.wall(x, 0.12, x + 2.6, 0.12, 0.6, 3.0, { ...DARK_GLASS, fit: [1, 1], glow: 0.22 });
    }
    for (let x = 0.1; x <= 14.4; x += 3.4) kit.box([x, 0, 0.1], [x + 0.35, 3.3, 0.4], { surface: 'plain', color: 0xc9925a });
    f.band(0, 14.4, 3.3, 3.85, 0.55, { surface: 'plain', color: 0x26324a });
    for (let x = 1.4; x < 13.6; x += 3.0) {
      f.decal('sashWindow', x, 4.95, 1.05, 1.5, 0, 0.06);
    }
  });
};

export default build;
