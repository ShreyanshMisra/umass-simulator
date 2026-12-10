import type { LandmarkBuilder, Paint, V3 } from './kit';
import { apron, flatbar, ledgeBox, maxGround } from './skate-kit';

/**
 * Southwest Hubba — street plaza in the lawn pocket between Hampden (north),
 * Berkshire Dining Commons (south) and the John Quincy Adams plateau (east).
 *
 * Local frame = world axes around (-240, 698). A raised brutalist undercroft deck
 * (with a cantilevered canopy on square pilotis) sits against the rising east
 * slope and rolls flush onto the JQA lawn behind it. A wide 5-stair (4.2 m, 1.1 m
 * drop) runs west down to a ~10 m concrete apron, flanked by twin angled concrete
 * hubbas with dark angle-iron coping and split by a center handrail. A full-size
 * flatbar (south) and a concrete manual pad (north) sit on the apron for lines.
 */

const CONCRETE: Paint = { surface: 'concrete', color: 0xcfc8bb };
const PLAZA: Paint = { surface: 'concrete', color: 0xd9d3c7 };
const APRON: Paint = { surface: 'concrete', color: 0xcac3b6 };
const HUBBA: Paint = { surface: 'concrete', color: 0xbfb8ab };
const STEEL: Paint = { surface: 'metalRoof', color: 0x2b3036 };
const BRICK: Paint = { surface: 'swTowerBrick', color: 0xd9c3b5 };
const UP: V3 = [0, 1, 0];

// Plaza footprint (local): apron x -8..3.1, z -13..13; deck x 3.1..deckX1, z -6..6.
const PX0 = -8, PX1 = 3.1, PZ0 = -13, PZ1 = 13;
const DZ = 6;
const STAIR_X0 = 1.58, STAIR_HALF = 2.1, HUBBA_W = 0.45;
const RISE = 0.22, RUN = 0.38, STEPS = 5;

const build: LandmarkBuilder = (kit, site) => {
  const g = site.ground;
  const lowY = maxGround(g, PX0, PZ0, PX1, PZ1, 0.75) + 0.05;
  const deckY = lowY + RISE * STEPS;
  // The deck runs back until the rising JQA slope meets its top, then rolls flush onto the lawn.
  let deckX1 = 5.5;
  while (deckX1 < 9.5 && maxGround(g, deckX1, -DZ, deckX1 + 0.25, DZ, 0.5) < deckY - 0.06) deckX1 += 0.25;
  const footing = Math.min(g(PX0, PZ0), g(PX0, PZ1), g(PX1, 0)) - 1.0;

  // 1. Lower street-plaza apron + ground-hugging skirts on every open edge.
  kit.box([PX0, footing, PZ0], [PX1, lowY, PZ1], APRON, { top: PLAZA });
  apron(kit, g, [PX0, PZ1], [PX0, PZ0], lowY, [-1, 0], 1.8, APRON);
  apron(kit, g, [PX0, PZ0], [PX1, PZ0], lowY, [0, -1], 1.6, APRON);
  apron(kit, g, [PX1, PZ1], [PX0, PZ1], lowY, [0, 1], 1.4, APRON);
  apron(kit, g, [PX1, PZ0], [PX1, -DZ], lowY, [1, 0], 2.2, APRON);
  apron(kit, g, [PX1, DZ], [PX1, PZ1], lowY, [1, 0], 2.2, APRON);
  // Expansion joints scored into the apron.
  for (let x = PX0 + 2.5; x < PX1; x += 2.5) kit.box([x - 0.02, lowY, PZ0], [x + 0.02, lowY + 0.004, PZ1], CONCRETE);

  // 2. Raised undercroft deck with a flush roll-on from the JQA lawn behind it.
  kit.box([PX1, footing, -DZ], [deckX1, deckY, DZ], CONCRETE, { top: PLAZA });
  apron(kit, g, [deckX1, -DZ], [deckX1, DZ], deckY, [1, 0], 2.4, PLAZA);
  // Brutalist canopy on square pilotis (back row + two front columns clear of the stairs).
  const canY = deckY + 3.3;
  kit.box([PX1 - 0.4, canY, -DZ - 0.4], [deckX1 + 0.2, canY + 0.5, DZ + 0.4], CONCRETE, { skip: [] });
  kit.box([PX1 - 0.42, canY + 0.5, -DZ - 0.42], [deckX1 + 0.22, canY + 0.62, DZ + 0.42], BRICK, { top: { surface: 'concrete', color: 0xbdb6aa } });
  for (const [cx, cz] of [[deckX1 - 0.6, -DZ + 0.6], [deckX1 - 0.6, 0], [deckX1 - 0.6, DZ - 0.6], [PX1 + 0.55, -4.6], [PX1 + 0.55, 4.6]] as const) {
    kit.box([cx - 0.32, deckY, cz - 0.32], [cx + 0.32, canY, cz + 0.32], CONCRETE);
  }

  // 3. Wide 5-stair (4.2 m) between the hubbas, stepping down west onto the apron.
  for (let k = 1; k < STEPS; k++) {
    const x0 = STAIR_X0 + RUN * (k - 1);
    kit.box([x0, lowY - 0.1, -STAIR_HALF], [PX1, lowY + RISE * k, STAIR_HALF], CONCRETE, { top: PLAZA });
  }
  // Deck retaining face beside the hubbas (the stair notch is filled by the steps).
  const nose = (x: number) => lowY + RISE + (deckY - lowY - RISE) * (x - STAIR_X0) / (PX1 - STAIR_X0);

  // 4. Twin angled hubba ledges: 0.48 m over the nosing line, flat lead-in on the deck.
  const hubbaH = 0.48;
  const leadX = PX1 + 1.4;
  for (const s of [-1, 1] as const) {
    const zi = s * STAIR_HALF, zo = s * (STAIR_HALF + HUBBA_W);
    const za = Math.min(zi, zo), zb = Math.max(zi, zo);
    const topHi = deckY + hubbaH;
    const xLo = STAIR_X0 - 0.05;
    const topLo = nose(xLo) + hubbaH;
    // Flat lead-in block on the deck.
    kit.box([PX1, deckY - 0.05, za], [leadX, topHi, zb], HUBBA, { top: HUBBA });
    // Angled body: sloped top, two side faces, end face.
    kit.poly([[xLo, topLo, za], [xLo, topLo, zb], [PX1, topHi, zb], [PX1, topHi, za]], HUBBA, UP);
    kit.poly([[xLo, lowY - 0.05, za], [PX1, lowY - 0.05, za], [PX1, topHi, za], [xLo, topLo, za]], HUBBA, [0, 0, -1]);
    kit.poly([[xLo, lowY - 0.05, zb], [xLo, topLo, zb], [PX1, topHi, zb], [PX1, lowY - 0.05, zb]], HUBBA, [0, 0, 1]);
    kit.poly([[xLo, lowY - 0.05, za], [xLo, topLo, za], [xLo, topLo, zb], [xLo, lowY - 0.05, zb]], HUBBA, [-1, 0, 0]);
    // Dark angle-iron coping on both top edges; each registered as a ledge (flat lead-in + angled run).
    for (const ze of [za, zb]) {
      const zc = ze + (ze === za ? 0.03 : -0.03);
      kit.beam([leadX, topHi - 0.02, ze], [PX1, topHi - 0.02, ze], 0.05, STEEL);
      kit.beam([PX1, topHi - 0.02, ze], [xLo, topLo - 0.02, ze], 0.05, STEEL);
      kit.rail([leadX - 0.05, topHi + 0.005, zc], [PX1, topHi + 0.005, zc], 'ledge', 'Southwest Hubba');
      kit.rail([PX1, topHi + 0.005, zc], [xLo + 0.05, topLo + 0.005, zc], 'ledge', 'Southwest Hubba');
    }
  }
  // Deck west face outside the hubbas.
  for (const s of [-1, 1] as const) {
    const z0 = s * (STAIR_HALF + HUBBA_W), z1 = s * DZ;
    kit.box([PX1 - 0.02, lowY - 0.1, Math.min(z0, z1)], [PX1 + 0.02, deckY, Math.max(z0, z1)], CONCRETE, { top: PLAZA });
  }

  // 5. Sturdy center handrail splitting the stair (0.85 m over the nosing line).
  const railH = 0.85;
  const railY = (x: number) => nose(x) + railH;
  const rx0 = STAIR_X0 - 0.2, rx1 = PX1 + 0.3;
  const ra: V3 = [rx1, railY(rx1), 0], rb: V3 = [rx0, railY(rx0), 0];
  kit.beam([ra[0], ra[1] - 0.04, 0], [rb[0], rb[1] - 0.04, 0], 0.075, STEEL);
  for (const [px, base] of [[rx1 - 0.08, deckY], [rx0 + 0.08, lowY], [STAIR_X0 + RUN * 1.5, lowY + RISE * 2]] as const) {
    kit.beam([px, base - 0.15, 0], [px, railY(px) - 0.075, 0], 0.06, STEEL);
    kit.box([px - 0.1, base, -0.1], [px + 0.1, base + 0.015, 0.1], STEEL);
  }
  kit.rail(ra, rb, 'rail', 'Southwest Hubba Handrail');

  // 6. Street flatbar (south) and concrete manual pad (north) on the apron, parallel to the stair line.
  flatbar(kit, [-6.6, 8.2], [-1.8, 8.2], lowY, 0.44, STEEL, 'Southwest Flatbar');
  ledgeBox(kit, -5.9, -8.3, -2.3, -6.9, lowY, 0.36, HUBBA, PLAZA, STEEL, 'Southwest Manual Pad');
};

export default build;
