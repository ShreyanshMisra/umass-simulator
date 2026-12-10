import type { LandmarkBuilder, Paint, V3 } from './kit';
import { apron, flatbar, ledgeBox, maxGround, minGround } from './skate-kit';

/**
 * Lederle Brutalist Plaza — the north courtyard between Lederle Tower (west) and
 * the Lowrise wing (east), north of the skybridge.
 *
 * Local frame is rotated to the courtyard (anchor rotY ~0.408): +Z runs SSE along
 * the Lowrise's west facade toward the skybridge, +X points at the Lowrise. The
 * tower's east face is at x ~ -30.6, the Lowrise facade at x ~ 10.3.
 * Board-formed cream precast matches lederle.ts. Lines: a 12 m bank along the west
 * edge drops riders east onto a flatbar, then two staggered ledges, toward a
 * covered colonnade deck reached by a 5-stair with twin handrails (and a ramp).
 */

const CREAM: Paint = { surface: 'concrete', color: 0xe6e0d2 };
const WARM: Paint = { surface: 'concrete', color: 0xd4cdbe };
const FLOOR: Paint = { surface: 'concrete', color: 0xd8d2c4 };
const BANK: Paint = { surface: 'concrete', color: 0xcdc6b7 };
const STEEL: Paint = { surface: 'metalRoof', color: 0x2b3036 };
const UP: V3 = [0, 1, 0];

const X0 = -11.9, X1 = 10.1, Z0 = -18, Z1 = 9;
const DECK_X0 = 5.6, DECK_Z0 = -14, DECK_Z1 = 4;
const STAIR_Z0 = -5.5, STAIR_Z1 = 0.5, RISE = 0.18, RUN = 0.4, STEPS = 5;

const build: LandmarkBuilder = (kit, site) => {
  const g = site.ground;
  const floorY = maxGround(g, X0 - 2.8, Z0, X1, Z1, 1) + 0.04;
  const footing = minGround(g, X0 - 3, Z0, X1, Z1, 3) - 1.0;
  const deckY = floorY + RISE * STEPS;
  const stairX0 = DECK_X0 - RUN * (STEPS - 1);

  // 1. Courtyard floor: one clean precast slab with scored joints, skirts on the open sides.
  kit.box([X0, footing, Z0], [X1, floorY, Z1], WARM, { top: FLOOR });
  for (let x = X0 + 3; x < X1; x += 3) kit.box([x - 0.02, floorY, Z0], [x + 0.02, floorY + 0.004, Z1], WARM);
  for (let z = Z0 + 3; z < Z1; z += 3) kit.box([X0, floorY, z - 0.02], [X1, floorY + 0.004, z + 0.02], WARM);
  apron(kit, g, [X0, Z0], [X1, Z0], floorY, [0, -1], 1.8, FLOOR);
  apron(kit, g, [X1, Z1], [X0, Z1], floorY, [0, 1], 1.6, FLOOR);
  apron(kit, g, [X0, Z1], [X0, 1], floorY, [-1, 0], 1.8, FLOOR);
  apron(kit, g, [X0, -16], [X0, Z0], floorY, [-1, 0], 1.8, FLOOR);

  // 2. Long brutalist bank along the west edge (x -14.0 .. -11.9, z -16 .. -4): 1.15 m at ~29.9 deg.
  const bankH = 1.15, bz0 = -16, bz1 = -4, bTop = X0 - 2.0, bBack = bTop - 0.6;
  const by = floorY + bankH;
  kit.poly([[X0, floorY, bz1], [bTop, by, bz1], [bTop, by, bz0], [X0, floorY, bz0]], BANK, UP);
  kit.box([bBack, footing, bz0], [bTop, by, bz1], CREAM, { top: WARM });
  kit.poly([[X0, footing, bz0], [bTop, footing, bz0], [bTop, by, bz0], [X0, floorY, bz0]], CREAM, [0, 0, -1]);
  kit.poly([[X0, footing, bz1], [X0, floorY, bz1], [bTop, by, bz1], [bTop, footing, bz1]], CREAM, [0, 0, 1]);
  kit.box([bTop - 0.01, by - 0.05, bz0], [bTop + 0.05, by + 0.01, bz1], STEEL);
  kit.rail([bTop + 0.02, by + 0.01, bz0 + 0.1], [bTop + 0.02, by + 0.01, bz1 - 0.1], 'ledge', 'Lederle Bank Lip');

  // 3. Brutalist-plaza flatbar on the bank's exit lane, then two staggered ledges.
  flatbar(kit, [-9.4, -7.6], [-4.4, -7.6], floorY, 0.44, STEEL, 'Lederle Flatbar');
  ledgeBox(kit, -3.0, -4.6, 3.5, -4.0, floorY, 0.46, CREAM, WARM, STEEL, 'Lederle Ledge');
  ledgeBox(kit, -2.0, -11.2, 3.5, -10.55, floorY, 0.58, CREAM, WARM, STEEL, 'Lederle Ledge');

  // 4. Covered colonnade deck against the Lowrise facade, 5-stair + twin rails, ramp at the south end.
  kit.box([DECK_X0, footing, DECK_Z0], [X1, deckY, DECK_Z1], CREAM, { top: FLOOR });
  for (let k = 1; k < STEPS; k++) {
    kit.box([stairX0 + RUN * (k - 1), floorY - 0.1, STAIR_Z0], [DECK_X0, floorY + RISE * k, STAIR_Z1], CREAM, { top: FLOOR });
  }
  kit.poly([[DECK_X0, deckY, DECK_Z1], [DECK_X0, floorY, DECK_Z1 + 4.6], [X1, floorY, DECK_Z1 + 4.6], [X1, deckY, DECK_Z1]], FLOOR, UP);
  kit.poly([[DECK_X0, floorY - 0.1, DECK_Z1], [DECK_X0, floorY - 0.1, DECK_Z1 + 4.6], [DECK_X0, floorY, DECK_Z1 + 4.6], [DECK_X0, deckY, DECK_Z1]], CREAM, [-1, 0, 0]);
  const nose = (x: number) => floorY + RISE + (deckY - floorY - RISE) * (x - stairX0) / (DECK_X0 - stairX0);
  for (const rz of [STAIR_Z0 + 0.45, STAIR_Z1 - 0.45]) {
    const x0 = stairX0 - 0.25, x1 = DECK_X0 + 0.35;
    const a: V3 = [x1, nose(x1) + 0.85, rz], b: V3 = [x0, nose(x0) + 0.85, rz];
    kit.beam([a[0], a[1] - 0.04, rz], [b[0], b[1] - 0.04, rz], 0.07, STEEL);
    for (const [px, base] of [[x1 - 0.08, deckY], [x0 + 0.08, floorY]] as const) {
      kit.beam([px, base - 0.15, rz], [px, nose(px) + 0.85 - 0.07, rz], 0.06, STEEL);
      kit.box([px - 0.09, base, rz - 0.09], [px + 0.09, base + 0.015, rz + 0.09], STEEL);
    }
    kit.rail(a, b, 'rail', 'Lederle Stair Rail');
  }
  // Square precast columns (clear of the stair bay) carrying a cantilevered colonnade roof.
  const roofY = deckY + 3.9;
  for (const cz of [-13.4, -9.8, -6.4, 1.4, 3.4]) kit.box([DECK_X0 + 0.25, deckY, cz - 0.3], [DECK_X0 + 0.85, roofY, cz + 0.3], CREAM);
  kit.box([DECK_X0 - 0.2, roofY, DECK_Z0 - 0.4], [X1 + 0.1, roofY + 0.55, DECK_Z1 + 0.4], CREAM, { top: WARM, skip: [] });
};

export default build;
