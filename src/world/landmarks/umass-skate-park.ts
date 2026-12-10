import { Matrix4 } from 'three';
import type { LandmarkBuilder, LandmarkKit, Paint, V3 } from './kit';
import { apron, flatbar, ledgeBox, maxGround, minGround } from './skate-kit';

/**
 * UMass Skate Park — student-built park on the open Northeast lawn, framed by the
 * view from the Northeast fast-travel spot (looking east across the walkway and
 * the grey bike rack).
 *
 * Local frame = world axes around (140, -686): +X runs away from that viewer,
 * +Z is to the viewer's right. Weathered concrete pad x -6.8..9.2, z -11..11:
 * wooden mini-ramp (right), quarter bank + Jersey barrier (back left), center
 * flatbar, maroon manual box (front left), launch kicker (front right), the
 * leaning "UMASS SKATE" plywood sign, cones and milk crates.
 */

const PAD: Paint = { surface: 'concrete', color: 0xc9c3b8 };
const PAD_SIDE: Paint = { surface: 'concrete', color: 0xbab3a6 };
const BANK: Paint = { surface: 'concrete', color: 0xc1bbb0 };
const JERSEY: Paint = { surface: 'concrete', color: 0xb9b4ab };
const PLY: Paint = { surface: 'plain', color: 0xd6b47e };
const PLY_RIDE: Paint = { surface: 'plain', color: 0xc9a571 };
const FRAME: Paint = { surface: 'massTimber', color: 0xc8a674 };
const MAROON: Paint = { surface: 'plain', color: 0x881c1c };
const COPING: Paint = { surface: 'metalRoof', color: 0xd2d8de };
const STEEL: Paint = { surface: 'metalRoof', color: 0x2b3036 };
const CONE: Paint = { surface: 'plain', color: 0xe8611c };
const WHITE: Paint = { surface: 'plain', color: 0xf2f0ea };
const CRATE_RED: Paint = { surface: 'plain', color: 0x9b2a2a };
const CRATE_BLACK: Paint = { surface: 'plain', color: 0x26282c };
const UP: V3 = [0, 1, 0];

const X0 = -6.8, X1 = 9.2, Z0 = -11, Z1 = 11;

/** Parabolic transition height (0 at the flat, `h` at the lip) — ends at grade 2h/run. */
function trans(u: number, run: number, h: number) {
  const t = Math.max(0, Math.min(1, u / run));
  return h * t * t;
}

function cone(kit: LandmarkKit, x: number, z: number, y: number) {
  kit.box([x - 0.2, y, z - 0.2], [x + 0.2, y + 0.04, z + 0.2], CONE);
  kit.pyramid(x, z, 0.28, 0.28, y + 0.04, y + 0.62, CONE);
  kit.box([x - 0.09, y + 0.3, z - 0.09], [x + 0.09, y + 0.38, z + 0.09], WHITE);
}

function crate(kit: LandmarkKit, x: number, z: number, y: number, paint: Paint) {
  const s = 0.2, h = 0.3;
  kit.box([x - s, y, z - s], [x + s, y + 0.03, z + s], paint);
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) kit.box([x + a * s - 0.02 * a - 0.02, y, z + b * s - 0.02 * b - 0.02], [x + a * s - 0.02 * a + 0.02, y + h, z + b * s - 0.02 * b + 0.02], paint);
  for (const yy of [y + 0.12, y + h - 0.03]) {
    kit.box([x - s, yy, z - s], [x + s, yy + 0.04, z - s + 0.02], paint);
    kit.box([x - s, yy, z + s - 0.02], [x + s, yy + 0.04, z + s], paint);
    kit.box([x - s, yy, z - s], [x - s + 0.02, yy + 0.04, z + s], paint);
    kit.box([x + s - 0.02, yy, z - s], [x + s, yy + 0.04, z + s], paint);
  }
}

const build: LandmarkBuilder = (kit, site) => {
  const g = site.ground;
  const padY = maxGround(g, X0, Z0, X1, Z1, 1) + 0.04;
  const footing = minGround(g, X0 - 3, Z0 - 2, X1 + 2, Z1 + 2, 2) - 1.0;

  // 1. Weathered poured pad with crack-control joints and ground-hugging skirts all round.
  kit.box([X0, footing, Z0], [X1, padY, Z1], PAD_SIDE, { top: PAD });
  for (let x = X0 + 4; x < X1; x += 4) kit.box([x - 0.02, padY, Z0], [x + 0.02, padY + 0.004, Z1], PAD_SIDE);
  for (let z = Z0 + 5.5; z < Z1; z += 5.5) kit.box([X0, padY, z - 0.02], [X1, padY + 0.004, z + 0.02], PAD_SIDE);
  apron(kit, g, [X0, Z1], [X0, Z0], padY, [-1, 0], 2.4, PAD_SIDE);
  apron(kit, g, [X0, Z0], [X1, Z0], padY, [0, -1], 2.0, PAD_SIDE);
  apron(kit, g, [X1, Z1], [X0, Z1], padY, [0, 1], 2.0, PAD_SIDE);
  apron(kit, g, [X1, Z0], [X1, Z1], padY, [1, 0], 1.6, PAD_SIDE);
  // Hand-painted maroon "UMASS" pad stripes along the front edge.
  for (const z of [-9.6, 9.6]) kit.poly([[X0 + 0.3, padY + 0.006, z - 0.12], [X0 + 0.3, padY + 0.006, z + 0.12], [X0 + 2.4, padY + 0.006, z + 0.12], [X0 + 2.4, padY + 0.006, z - 0.12]], MAROON, UP);

  // 2. Wooden mini-ramp halfpipe (axis along Z): 2.0 m decks, 6 m wide, 11.4 m long, 10-segment transitions.
  const rx0 = 2.6, rx1 = 8.6, H = 2.0, RUN = 3.8, SEGS = 10;
  const deckA0 = -0.4, lipA = 0.8, flat0 = lipA + RUN, flat1 = flat0 + 1.4, lipB = flat1 + RUN, deckB1 = lipB + 1.2;
  const top = padY + H;
  kit.poly([[rx0, padY + 0.02, flat0], [rx0, padY + 0.02, flat1], [rx1, padY + 0.02, flat1], [rx1, padY + 0.02, flat0]], PLY_RIDE, UP);
  for (const [zFlat, dir] of [[flat0, -1], [flat1, 1]] as const) {
    for (let i = 0; i < SEGS; i++) {
      const u0 = RUN * i / SEGS, u1 = RUN * (i + 1) / SEGS;
      const za = zFlat + dir * u0, zb = zFlat + dir * u1;
      const ya = padY + 0.02 + trans(u0, RUN, H - 0.02), yb = padY + 0.02 + trans(u1, RUN, H - 0.02);
      const [z0, y0, z1, y1] = za < zb ? [za, ya, zb, yb] : [zb, yb, za, ya];
      kit.poly([[rx0, y0, z0], [rx0, y1, z1], [rx1, y1, z1], [rx1, y0, z0]], PLY_RIDE, UP);
      kit.poly([[rx0, y0 - 0.06, z0], [rx1, y0 - 0.06, z0], [rx1, y1 - 0.06, z1], [rx0, y1 - 0.06, z1]], FRAME, [0, -1, 0]);
      // Side ply skins cut to the transition curve, with exposed 2x6 ribs.
      for (const x of [rx0, rx1]) {
        const s = x === rx0 ? -1 : 1;
        kit.poly(s < 0
          ? [[x, padY, z0], [x, padY, z1], [x, y1, z1], [x, y0, z0]]
          : [[x, padY, z1], [x, padY, z0], [x, y0, z0], [x, y1, z1]], FRAME, [s, 0, 0]);
      }
      if (i % 2 === 1) for (const x of [rx0 + 0.04, rx1 - 0.04]) kit.beam([x, padY, zb], [x, yb - 0.04, zb], 0.07, PLY);
    }
  }
  // Platform decks (exposed framing on the outer ends), guardrails and steel coping at both lips.
  for (const [z0, z1, lip, back] of [[deckA0, lipA, lipA, deckA0], [lipB, deckB1, lipB, deckB1]] as const) {
    kit.box([rx0, padY, z0], [rx1, top, z1], FRAME, { top: PLY });
    for (let x = rx0 + 0.3; x < rx1; x += 0.95) kit.beam([x, padY, back + (back < lip ? -0.04 : 0.04)], [x, top - 0.05, back + (back < lip ? -0.04 : 0.04)], 0.08, PLY);
    kit.beam([rx0, padY + 0.9, back + (back < lip ? -0.05 : 0.05)], [rx1, top - 0.2, back + (back < lip ? -0.05 : 0.05)], 0.06, PLY);
    kit.beam([rx0, top - 0.2, back + (back < lip ? -0.05 : 0.05)], [rx1, padY + 0.9, back + (back < lip ? -0.05 : 0.05)], 0.06, PLY);
    const rz = back + (back < lip ? 0.06 : -0.06);
    for (const px of [rx0 + 0.06, (rx0 + rx1) / 2, rx1 - 0.06]) kit.beam([px, top, rz], [px, top + 0.95, rz], 0.07, FRAME);
    // The far deck's west side stays open where the access stair lands.
    const sideXs = lip === lipB ? [rx1 - 0.06] : [rx0 + 0.06, rx1 - 0.06];
    for (const px of sideXs) kit.beam([px, top, (z0 + z1) / 2], [px, top + 0.95, (z0 + z1) / 2], 0.07, FRAME);
    kit.beam([rx0 + 0.06, top + 0.95, rz], [rx1 - 0.06, top + 0.95, rz], 0.09, FRAME);
    kit.beam([rx0 + 0.06, top + 0.5, rz], [rx1 - 0.06, top + 0.5, rz], 0.06, FRAME);
    for (const px of sideXs) kit.beam([px, top + 0.95, z0 + 0.06], [px, top + 0.95, z1 - 0.06], 0.07, FRAME);
    const cz = lip + (lip === lipA ? -0.03 : 0.03);
    kit.beam([rx0 + 0.03, top - 0.035, cz], [rx1 - 0.03, top - 0.035, cz], 0.07, COPING);
    kit.rail([rx0 + 0.05, top + 0.01, cz], [rx1 - 0.05, top + 0.01, cz], 'coping', 'UMass Skate Mini-Ramp');
  }
  // Timber stair up the side of the far deck so riders can climb up and drop in.
  {
    const steps = 9, rise = H / steps, run = 0.3, sz0 = lipB + 0.05, sz1 = deckB1 - 0.05;
    for (let k = 1; k < steps; k++) {
      const x0 = rx0 - run * (steps - k);
      kit.box([x0, padY, sz0], [rx0, padY + rise * k, sz1], FRAME, { top: PLY });
    }
    const sx0 = rx0 - run * (steps - 1);
    kit.beam([sx0, padY + 0.9, sz1 + 0.04], [rx0, top + 0.9, sz1 + 0.04], 0.06, FRAME);
    kit.beam([sx0, padY, sz1 + 0.04], [sx0, padY + 0.9, sz1 + 0.04], 0.07, FRAME);
  }

  // Leaning hand-stencilled "UMASS SKATE" plywood sign propped against the right deck, facing the walkway.
  kit.within(new Matrix4().makeRotationZ(-0.17).setPosition(rx0 - 0.3, padY, deckA0 + 0.85), () => {
    kit.box([-0.035, 0, -0.76], [0.035, 1.12, 0.76], PLY, { top: FRAME });
    kit.decal('umassSkateSign', [-0.035, 0.56, 0], [-1, 0, 0], 1.48, 0.97);
  });

  // 3. Concrete quarter bank (back left) + weathered Jersey barrier with maroon scuffs and coping.
  const qz0 = -10.6, qz1 = -6.1, qx0 = 3.6, qRun = 3.0, qH = 1.5, qSegs = 8;
  const qTop = padY + qH, qx1 = qx0 + qRun, qDeck = qx1 + 0.9;
  for (let i = 0; i < qSegs; i++) {
    const u0 = qRun * i / qSegs, u1 = qRun * (i + 1) / qSegs;
    const y0 = padY + trans(u0, qRun, qH), y1 = padY + trans(u1, qRun, qH);
    kit.poly([[qx0 + u0, y0, qz0], [qx0 + u0, y0, qz1], [qx0 + u1, y1, qz1], [qx0 + u1, y1, qz0]], BANK, UP);
    kit.poly([[qx0 + u0, padY, qz1], [qx0 + u1, padY, qz1], [qx0 + u1, y1, qz1], [qx0 + u0, y0, qz1]], JERSEY, [0, 0, 1]);
    kit.poly([[qx0 + u1, padY, qz0], [qx0 + u0, padY, qz0], [qx0 + u0, y0, qz0], [qx0 + u1, y1, qz0]], JERSEY, [0, 0, -1]);
  }
  kit.box([qx1, padY, qz0], [qDeck + 0.75, qTop, qz1], JERSEY, { top: BANK });
  kit.beam([qx1 - 0.02, qTop - 0.04, qz0 + 0.05], [qx1 - 0.02, qTop - 0.04, qz1 - 0.05], 0.08, COPING);
  kit.rail([qx1 - 0.02, qTop + 0.01, qz0 + 0.1], [qx1 - 0.02, qTop + 0.01, qz1 - 0.1], 'coping', 'UMass Skate Quarter Bank');
  // Jersey barrier (sloped safety-shape profile) along the back of the bank deck.
  const jx = qDeck, jy = qTop;
  kit.poly([[jx, jy, qz1], [jx + 0.12, jy + 0.2, qz1], [jx + 0.12, jy + 0.2, qz0], [jx, jy, qz0]], JERSEY, [-1, 0.6, 0]);
  kit.poly([[jx + 0.12, jy + 0.2, qz1], [jx + 0.26, jy + 0.82, qz1], [jx + 0.26, jy + 0.82, qz0], [jx + 0.12, jy + 0.2, qz0]], JERSEY, [-1, 0.2, 0]);
  kit.poly([[jx + 0.26, jy + 0.82, qz1], [jx + 0.48, jy + 0.82, qz1], [jx + 0.48, jy + 0.82, qz0], [jx + 0.26, jy + 0.82, qz0]], JERSEY, UP);
  kit.box([jx + 0.48, jy, qz0], [jx + 0.75, jy + 0.82, qz1], JERSEY);
  for (const z of [qz0, qz1]) {
    const n = z === qz0 ? -1 : 1;
    kit.poly(n < 0
      ? [[jx + 0.48, jy, z], [jx, jy, z], [jx + 0.12, jy + 0.2, z], [jx + 0.26, jy + 0.82, z], [jx + 0.48, jy + 0.82, z]]
      : [[jx, jy, z], [jx + 0.48, jy, z], [jx + 0.48, jy + 0.82, z], [jx + 0.26, jy + 0.82, z], [jx + 0.12, jy + 0.2, z]], JERSEY, [0, 0, n]);
  }
  kit.box([jx + 0.25, jy + 0.82, qz0], [jx + 0.49, jy + 0.85, qz1], COPING);
  kit.rail([jx + 0.37, jy + 0.85, qz0 + 0.1], [jx + 0.37, jy + 0.85, qz1 - 0.1], 'coping', 'UMass Skate Jersey Barrier');
  kit.decal('skateScuffs', [jx + 0.19, jy + 0.5, (qz0 + qz1) / 2], [-1, 0, 0], 4.2, 0.5);
  kit.decal('skateScuffs', [qx0 - 0.02 + 0.01, padY + 0.25, qz1 + 0.01], [0, 0, 1], 1.4, 0.3);

  // 4. Center street flatbar (5.0 m, 0.45 m) dead centre in the flatground.
  flatbar(kit, [-0.4, -6.2], [-0.4, -1.2], padY, 0.45, STEEL, 'UMass Skate Flatbar');

  // 5. UMass maroon plywood manual box with angle-iron coping (front left).
  ledgeBox(kit, -4.7, -8.7, -3.4, -5.3, padY, 0.38, MAROON, PLY, STEEL, 'UMass Skate Manual Box', padY - 0.02);
  kit.decal('skateScuffs', [-4.71, padY + 0.2, -7.0], [-1, 0, 0], 3.0, 0.3);

  // 6. Small wooden launch kicker (front right) rising toward -Z across the gap.
  const kx0 = -4.4, kx1 = -2.6, kLip = 4.6, kRun = 1.5, kH = 0.55, kSegs = 4;
  for (let i = 0; i < kSegs; i++) {
    const u0 = kRun * i / kSegs, u1 = kRun * (i + 1) / kSegs;
    const z0 = kLip + kRun - u0, z1 = kLip + kRun - u1;
    const y0 = padY + 0.01 + trans(u0, kRun, kH), y1 = padY + 0.01 + trans(u1, kRun, kH);
    kit.poly([[kx0, y1, z1], [kx0, y0, z0], [kx1, y0, z0], [kx1, y1, z1]], PLY_RIDE, UP);
    kit.poly([[kx0, padY, z1], [kx0, padY, z0], [kx0, y0, z0], [kx0, y1, z1]], FRAME, [-1, 0, 0]);
    kit.poly([[kx1, padY, z0], [kx1, padY, z1], [kx1, y1, z1], [kx1, y0, z0]], FRAME, [1, 0, 0]);
  }
  kit.poly([[kx1, padY, kLip], [kx0, padY, kLip], [kx0, padY + kH + 0.01, kLip], [kx1, padY + kH + 0.01, kLip]], FRAME, [0, 0, -1]);
  kit.box([kx0, padY + kH - 0.02, kLip - 0.02], [kx1, padY + kH + 0.012, kLip + 0.05], STEEL);

  // 7. Props neatly in the corners, out of the lines.
  cone(kit, X0 + 0.6, Z0 + 0.7, padY);
  cone(kit, X0 + 0.6, Z1 - 0.7, padY);
  cone(kit, X1 - 0.5, Z0 + 0.45, padY);
  crate(kit, X0 + 1.4, Z0 + 0.7, padY, CRATE_RED);
  crate(kit, X0 + 1.4, Z1 - 0.9, padY, CRATE_BLACK);
};

export default build;
