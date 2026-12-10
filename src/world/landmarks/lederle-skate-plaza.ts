import type { LandmarkBuilder, Paint, V3 } from './kit';
import { apron, flatbar, ledgeBox, maxGround, minGround } from './skate-kit';

/**
 * Lederle Brutalist Plaza — real courtyard pocket between Lederle Tower (-Z)
 * and Lederle Lowrise (+Z), just north of the elevated concrete skybridge.
 *
 * Local frame matches `lederle.ts` (anchor [-59.12, -601.67], rotY 1.972341):
 * -X points toward the skybridge & wooden loading-dock doorway (left clear),
 * -Z points toward Lederle Tower & its existing skateboard rack (left clear),
 * +Z points toward the Lowrise colonnade & open outer courtyard edge,
 * +X points north toward the red maple tree (kept unobstructed beyond X1).
 * No fake colonnade roof: the 5-stair + handrails tuck directly under the real
 * Lowrise cantilever, with a ~30 deg concrete bank along the open outer edge,
 * two staggered brutalist ledges, and a 5.0 m street flatbar.
 */

const CREAM: Paint = { surface: 'concrete', color: 0xe6e0d2 };
const WARM: Paint = { surface: 'concrete', color: 0xd4cdbe };
const FLOOR: Paint = { surface: 'concrete', color: 0xd8d2c4 };
const BANK: Paint = { surface: 'concrete', color: 0xcdc6b7 };
const STEEL: Paint = { surface: 'metalRoof', color: 0x2b3036 };
const UP: V3 = [0, 1, 0];

const X0 = -9.0, X1 = 9.0, Z0 = -8.4, Z1 = 8.6;
const DECK_X0 = -9.0, DECK_X1 = -4.2, DECK_Z0 = 6.6, DECK_Z1 = 9.6;
const STAIR_X0 = -8.6, STAIR_X1 = -4.6, RISE = 0.18, RUN = 0.36, STEPS = 5;

const build: LandmarkBuilder = (kit, site) => {
  const g = site.ground;
  // Sample main flat courtyard floor (excluding the slight rise under Lowrise's base) so slab sits flush.
  const floorY = maxGround(g, X0, Z0, X1, 6.2, 1) + 0.04;
  const footing = minGround(g, X0 - 1, Z0 - 1, X1 + 1, Z1 + 1, 2) - 1.0;
  const deckY = floorY + RISE * STEPS;
  const stairZ0 = DECK_Z0 - RUN * (STEPS - 1);

  // 1. Flat, flush courtyard concrete plaza with scored joints and subtle curb skirts.
  kit.box([X0, footing, Z0], [X1, floorY, Z1], WARM, { top: FLOOR });
  for (let x = X0 + 3; x < X1; x += 3) kit.box([x - 0.02, floorY, Z0], [x + 0.02, floorY + 0.004, Z1], WARM);
  for (let z = Z0 + 3; z < Z1; z += 3) kit.box([X0, floorY, z - 0.02], [X1, floorY + 0.004, z + 0.02], WARM);
  apron(kit, g, [X0, Z0], [X1, Z0], floorY, [0, -1], 0.55, FLOOR);
  apron(kit, g, [X1, Z0], [X1, Z1], floorY, [1, 0], 0.55, FLOOR);
  apron(kit, g, [X0, Z1], [X0, Z0], floorY, [-1, 0], 0.55, FLOOR);

  // 2. Long smooth ~30 deg concrete bank along the open outer courtyard edge (+Z = 6.6..8.6, X = -0.2..9.0).
  const bankH = 1.15, bx0 = -0.2, bx1 = X1, bBot = 6.6, bTop = 8.6, bBack = 9.05;
  const by = floorY + bankH;
  kit.poly([[bx0, floorY, bBot], [bx1, floorY, bBot], [bx1, by, bTop], [bx0, by, bTop]], BANK, UP);
  kit.box([bx0, footing, bTop], [bx1, by, bBack], CREAM, { top: WARM });
  kit.poly([[bx0, footing, bBot], [bx0, footing, bTop], [bx0, by, bTop], [bx0, floorY, bBot]], CREAM, [-1, 0, 0]);
  kit.poly([[bx1, footing, bBot], [bx1, floorY, bBot], [bx1, by, bTop], [bx1, footing, bTop]], CREAM, [1, 0, 0]);
  kit.box([bx0, by - 0.05, bTop - 0.05], [bx1, by + 0.01, bTop + 0.01], STEEL);
  kit.rail([bx0 + 0.1, by + 0.01, bTop - 0.02], [bx1 - 0.1, by + 0.01, bTop - 0.02], 'ledge', 'Lederle Bank Lip');

  // 3. Sleek street flatbar (5.0 m) and two staggered brutalist concrete ledges (6.5 m & 5.5 m).
  flatbar(kit, [-1.5, -5.0], [3.5, -5.0], floorY, 0.44, STEEL, 'Lederle Flatbar');
  ledgeBox(kit, -6.2, 0.4, 0.3, 1.05, floorY, 0.46, CREAM, WARM, STEEL, 'Lederle Ledge');
  ledgeBox(kit, 1.6, -2.5, 7.1, -1.85, floorY, 0.58, CREAM, WARM, STEEL, 'Lederle Ledge');

  // 4. Clean 5-stair set + steel handrails tucked into the real Lowrise colonnade base + low side ramp.
  kit.box([DECK_X0, footing, DECK_Z0], [DECK_X1, deckY, DECK_Z1], CREAM, { top: FLOOR });
  for (let k = 1; k < STEPS; k++) {
    kit.box([STAIR_X0, floorY - 0.1, stairZ0 + RUN * (k - 1)], [STAIR_X1, floorY + RISE * k, DECK_Z0], CREAM, { top: FLOOR });
  }
  const rampX1 = -0.8;
  kit.poly([[DECK_X1, deckY, DECK_Z0], [rampX1, floorY, DECK_Z0], [rampX1, floorY, Z1], [DECK_X1, deckY, Z1]], FLOOR, UP);
  kit.poly([[DECK_X1, floorY - 0.1, DECK_Z0], [rampX1, floorY - 0.1, DECK_Z0], [rampX1, floorY, DECK_Z0], [DECK_X1, deckY, DECK_Z0]], CREAM, [0, 0, -1]);

  const nose = (z: number) => floorY + RISE + (deckY - floorY - RISE) * (z - stairZ0) / (DECK_Z0 - stairZ0);
  for (const rx of [STAIR_X0 + 0.4, STAIR_X1 - 0.4]) {
    const z0 = stairZ0 - 0.25, z1 = DECK_Z0 + 0.35;
    const a: V3 = [rx, nose(z1) + 0.85, z1], b: V3 = [rx, nose(z0) + 0.85, z0];
    kit.beam([rx, a[1] - 0.04, z1], [rx, b[1] - 0.04, z0], 0.07, STEEL);
    for (const [pz, base] of [[z1 - 0.08, deckY], [z0 + 0.08, floorY]] as const) {
      kit.beam([rx, base - 0.15, pz], [rx, nose(pz) + 0.85 - 0.07, pz], 0.06, STEEL);
      kit.box([rx - 0.09, base, pz - 0.09], [rx + 0.09, base + 0.015, pz + 0.09], STEEL);
    }
    kit.rail(a, b, 'rail', 'Lederle Stair Rail');
  }
};

export default build;
