import type { LandmarkBuilder, Paint, V3 } from './kit';
import { apron, flatbar, ledgeBox, maxGround, minGround } from './skate-kit';

/**
 * Southwest Hubba — built authentically into Pierpont Hall (`way/187132543`),
 * a 3-story UMass Southwest red-brick low-rise dorm resting on an open columned
 * concrete pilotis undercroft facing the courtyard & diagonal sidewalk.
 *
 * Local frame matches Pierpont Hall (anchor [-325.0, 785.0], rotY 0.060):
 * East Wing (+X = 6.4..19.1) carries an open concrete pilotis undercroft deck
 * (~1.1 m above the courtyard) with a wide 5-stair (4.0 m) stepping west (-X)
 * onto a flat, ground-level concrete street plaza beside the diagonal sidewalk,
 * flanked by twin angled concrete hubbas with steel coping, a center handrail,
 * a 4.8 m street flatbar, and a 3.6 m concrete manual pad.
 */

const CONCRETE: Paint = { surface: 'concrete', color: 0xd4cdc0 };
const PLAZA: Paint = { surface: 'concrete', color: 0xd9d3c7 };
const APRON: Paint = { surface: 'concrete', color: 0xcac3b6 };
const HUBBA: Paint = { surface: 'concrete', color: 0xbfb8ab };
const STEEL: Paint = { surface: 'metalRoof', color: 0x2b3036 };
const ROOF: Paint = { surface: 'concrete', color: 0x625d56 };
const UP: V3 = [0, 1, 0];

// Flat courtyard plaza polygon (chamfered along the NW to clear the diagonal sidewalk cleanly).
const PLAZA_POLY: [number, number][] = [
  [-4.4, -5.0],
  [6.4, -5.0],
  [6.4, 9.2],
  [-11.5, 9.2],
  [-11.5, 2.0],
];

const DECK_X0 = 6.4;
const STAIR_Z = 2.0;
const STAIR_HALF = 2.0;
const HUBBA_W = 0.45;
const RISE = 0.22;
const RUN = 0.38;
const STEPS = 5;
const STAIR_X0 = DECK_X0 - RUN * (STEPS - 1); // 4.88

const build: LandmarkBuilder = (kit, site) => {
  const g = site.ground;
  const dormRing = site.footprints['way/187132543']!.polygon[0]!;
  const lowY = maxGround(g, -11.0, -4.5, 6.2, 8.8, 1) + 0.04;
  const deckY = lowY + RISE * STEPS;
  const soffitY = deckY + 3.45;
  const roofY = soffitY + 0.42 + 9.9; // 3 x 3.3 m UMass Southwest brick stories
  const footing = minGround(g, -42, -24, 20, 27, 4) - 1.2;

  // 1. Flat, ground-level concrete street plaza beside the diagonal sidewalk + subtle curb skirts.
  kit.prism([PLAZA_POLY], footing, lowY, APRON, { top: PLAZA });
  apron(kit, g, [-4.4, -5.0], [6.4, -5.0], lowY, [0, -1], 0.55, APRON);
  apron(kit, g, [-11.5, 2.0], [-4.4, -5.0], lowY, [-0.75, -0.66], 0.55, APRON);
  apron(kit, g, [-11.5, 9.2], [-11.5, 2.0], lowY, [-1, 0], 0.55, APRON);
  for (let x = -9; x <= 4; x += 2.6) {
    const zMin = x < -4.4 ? 2.0 + (-4.4 - x) * 0.98 - 5.0 : -5.0;
    if (zMin < 9.0) kit.box([x - 0.02, lowY, Math.max(-5.0, zMin)], [x + 0.02, lowY + 0.004, 9.2], CONCRETE);
  }

  // 2. Pierpont Hall (way/187132543): 3-story UMass red-brick + white concrete band dorm on pilotis.
  const brickPaint: Paint = { surface: 'swTowerBrick', color: 0xffffff, offset: [0, -(soffitY + 0.42) / 3.3] };
  kit.prism([dormRing], soffitY, soffitY + 0.42, CONCRETE, { bottom: CONCRETE });
  kit.prism([dormRing], soffitY + 0.42, roofY - 0.35, brickPaint);
  kit.prism([dormRing], roofY - 0.35, roofY, CONCRETE, { top: ROOF });

  // Open covered East Wing undercroft deck (x = 6.4..13.2, z = -10.0..10.0) & enclosed uphill rear core.
  kit.box([DECK_X0, footing, -10.0], [13.2, deckY, 10.0], CONCRETE, { top: PLAZA });
  apron(kit, g, [DECK_X0, -10.0], [DECK_X0, -5.0], deckY, [-1, 0], 1.2, APRON);
  kit.box([13.2, footing, -10.0], [19.1, soffitY, 19.5], CONCRETE);
  kit.solidBox(13.2, -10.0, 19.1, 19.5);
  // Enclosed ground-floor stair/utility core in the South/West bend (well clear of the East undercroft).
  kit.box([-39.0, footing, 11.5], [-29.0, soffitY, 22.0], CONCRETE);
  kit.solidBox(-39.0, 11.5, -29.0, 22.0);
  // Open concrete terrace strip under the South Wing colonnade.
  kit.box([-28.8, footing, 9.2], [13.2, lowY, 14.2], CONCRETE, { top: PLAZA });

  // Square concrete pilotis columns under Pierpont's perimeter & wings (open, walkable/skateable bays).
  const col = (cx: number, cz: number, baseY: number) => {
    kit.box([cx - 0.27, baseY, cz - 0.27], [cx + 0.27, soffitY, cz + 0.27], CONCRETE);
    kit.solidBox(cx - 0.3, cz - 0.3, cx + 0.3, cz + 0.3);
  };
  // East Wing front colonnade (framed cleanly around the stair bay z = -0.45..+4.45) + center row + NE tab.
  for (const cz of [-9.4, -5.0, -1.3, 5.3, 9.0]) col(6.8, cz, deckY);
  for (const cz of [-9.4, -4.0, 2.0, 9.0]) col(12.2, cz, deckY);
  col(8.9, -12.6, footing);
  col(15.9, -12.6, footing);
  // South Wing front & rear pilotis columns.
  for (const cx of [-25.0, -19.5, -14.0, -8.5, -3.0, 2.5, 6.8]) {
    col(cx, 9.6, lowY);
    col(cx, 21.4, footing);
  }
  // West Wing pilotis columns along courtyard & outer faces.
  for (const cz of [-22.5, -16.5, -10.5, -4.5, 1.5, 7.5]) {
    col(-29.2, cz, footing);
    col(-40.8, cz, footing);
  }

  // 3. Wide 5-stair (4.0 m) stepping west out of the East Wing undercroft onto the flat plaza.
  for (let k = 1; k < STEPS; k++) {
    const x0 = STAIR_X0 + RUN * (k - 1);
    kit.box([x0, lowY - 0.1, STAIR_Z - STAIR_HALF], [DECK_X0, lowY + RISE * k, STAIR_Z + STAIR_HALF], CONCRETE, { top: PLAZA });
  }
  const nose = (x: number) => lowY + RISE + (deckY - lowY - RISE) * (x - STAIR_X0) / (DECK_X0 - STAIR_X0);

  // 4. Twin angled concrete hubba ledges with dark angle-iron coping + flat lead-in on the undercroft deck.
  const hubbaH = 0.48;
  const leadX = DECK_X0 + 1.4;
  for (const s of [-1, 1] as const) {
    const zi = STAIR_Z + s * STAIR_HALF, zo = STAIR_Z + s * (STAIR_HALF + HUBBA_W);
    const za = Math.min(zi, zo), zb = Math.max(zi, zo);
    const topHi = deckY + hubbaH;
    const xLo = STAIR_X0 - 0.05;
    const topLo = nose(xLo) + hubbaH;
    kit.box([DECK_X0, deckY - 0.05, za], [leadX, topHi, zb], HUBBA, { top: HUBBA });
    kit.poly([[xLo, topLo, za], [xLo, topLo, zb], [DECK_X0, topHi, zb], [DECK_X0, topHi, za]], HUBBA, UP);
    kit.poly([[xLo, lowY - 0.05, za], [DECK_X0, lowY - 0.05, za], [DECK_X0, topHi, za], [xLo, topLo, za]], HUBBA, [0, 0, -1]);
    kit.poly([[xLo, lowY - 0.05, zb], [xLo, topLo, zb], [DECK_X0, topHi, zb], [DECK_X0, lowY - 0.05, zb]], HUBBA, [0, 0, 1]);
    kit.poly([[xLo, lowY - 0.05, za], [xLo, topLo, za], [xLo, topLo, zb], [xLo, lowY - 0.05, zb]], HUBBA, [-1, 0, 0]);
    for (const ze of [za, zb]) {
      const zc = ze + (ze === za ? 0.03 : -0.03);
      kit.beam([leadX, topHi - 0.02, ze], [DECK_X0, topHi - 0.02, ze], 0.05, STEEL);
      kit.beam([DECK_X0, topHi - 0.02, ze], [xLo, topLo - 0.02, ze], 0.05, STEEL);
      kit.rail([leadX - 0.05, topHi + 0.005, zc], [DECK_X0, topHi + 0.005, zc], 'ledge', 'Southwest Hubba');
      kit.rail([DECK_X0, topHi + 0.005, zc], [xLo + 0.05, topLo + 0.005, zc], 'ledge', 'Southwest Hubba');
    }
  }

  // 5. Sturdy center steel handrail splitting the stair (0.85 m over the nosing line).
  const railH = 0.85;
  const railY = (x: number) => nose(x) + railH;
  const rx0 = STAIR_X0 - 0.2, rx1 = DECK_X0 + 0.3;
  const ra: V3 = [rx1, railY(rx1), STAIR_Z], rb: V3 = [rx0, railY(rx0), STAIR_Z];
  kit.beam([ra[0], ra[1] - 0.04, STAIR_Z], [rb[0], rb[1] - 0.04, STAIR_Z], 0.075, STEEL);
  for (const [px, base] of [[rx1 - 0.08, deckY], [rx0 + 0.08, lowY], [STAIR_X0 + RUN * 1.5, lowY + RISE * 2]] as const) {
    kit.beam([px, base - 0.15, STAIR_Z], [px, railY(px) - 0.075, STAIR_Z], 0.06, STEEL);
    kit.box([px - 0.1, base, STAIR_Z - 0.1], [px + 0.1, base + 0.015, STAIR_Z + 0.1], STEEL);
  }
  kit.rail(ra, rb, 'rail', 'Southwest Hubba Handrail');

  // 6. Street flatbar (4.8 m) and concrete manual pad (3.6 m x 1.3 m x 0.36 m) on the flat plaza.
  flatbar(kit, [-6.8, 6.2], [-2.0, 6.2], lowY, 0.44, STEEL, 'Southwest Flatbar');
  ledgeBox(kit, -2.5, -2.6, 1.1, -1.3, lowY, 0.36, HUBBA, PLAZA, STEEL, 'Southwest Manual Pad');
};

export default build;
