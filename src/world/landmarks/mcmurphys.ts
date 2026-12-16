import { body, facade } from './downtown-kit';
import type { LandmarkBuilder, Paint, Ring } from './kit';

/**
 * McMurphy's Uptown Tavern on North Pleasant Street:
 * Single-storey muted red-brown brick building with crisp white parapet trim,
 * full storefront glazing set back under a covered raised front porch with
 * dark metal guardrail, accessible concrete ramp + front steps to ENTRANCES,
 * and the green McMurphy's sign mounted cleanly on the porch fascia.
 *
 * Local frame: +X north along the frontage, +Z east; the street front faces +Z.
 */

const BRICK: Paint = { surface: 'oldBrick', color: 0xcfa595 };
const TRIM: Paint = { surface: 'plain', color: 0xf4f1ea };
const ROOF: Paint = { surface: 'slate', color: 0x4a4d52 };
const DARK_GLASS: Paint = { surface: 'storefront', color: 0x455560 };
const RAIL: Paint = { surface: 'plain', color: 0x2b2d32 };
const CONCRETE: Paint = { surface: 'plain', color: 0xb7b3a8 };

const build: LandmarkBuilder = (kit, site) => {
  const ring: Ring = site.footprints['way/217242823']?.polygon[0] ?? [[-13, -22], [12, -24], [14.3, 4.7], [-13.3, 4.8]];
  // Single-storey ~4.6m massing instead of 2-storey clapboard box
  const { floor } = body(kit, site, ring, 4.6, BRICK, 0x43413f);

  facade(kit, [-13.3, 4.8], 0, floor, f => {
    const porchD = 2.15;
    const deckY = 0.45;
    const porchEave = 3.15;
    const porchTop = 3.75;

    // White parapet cornice across the single-storey brick building
    f.band(-0.1, 16.8, 4.3, 4.7, 0.24, TRIM);

    // Storefront glazing & entrance door under the porch
    f.panel(0, 16.7, 0, 0.65, BRICK, 0.08);
    kit.wall(2.0, 0.12, 15.6, 0.12, 0.65, 2.95, { ...DARK_GLASS, fit: [5, 1], glow: 0.25 });
    for (const mx of [5.4, 8.8, 12.2]) {
      kit.box([mx - 0.1, 0.65, 0.08], [mx + 0.1, 3.0, 0.18], TRIM);
    }
    f.decal('door', 1.0, 1.55, 1.3, 2.2, 0.12, 0.14);
    f.decal('neonBeer', 3.6, 2.15, 1.3, 0.65, 1.2, 0.14);
    f.decal('neonOpen', 7.1, 2.15, 1.15, 0.55, 1.2, 0.14);

    // Covered raised front porch (x=2.65..16.5, keeping entrance approach x=0..2.65 completely clear at grade)
    kit.box([2.65, -1.0, 0.1], [16.5, deckY, porchD], CONCRETE);
    kit.poly([[0, porchEave, porchD + 0.12], [16.6, porchEave, porchD + 0.12], [16.6, porchTop, 0.05], [0, porchTop, 0.05]], ROOF, [0, 1, 0]);
    kit.box([-0.05, porchEave - 0.15, porchD], [16.65, porchEave + 0.35, porchD + 0.18], { surface: 'plain', color: 0x2f6a40 });
    f.decal('mcmurphysSign', 8.6, porchEave + 0.1, 5.8, 0.95, 0.15, porchD + 0.2);

    // White porch support posts along the front edge (door bay x=0..2.65 unobstructed)
    for (const px of [0.08, 2.72, 6.0, 9.4, 12.8, 16.3]) {
      kit.box([px - 0.07, px < 2 ? 0 : deckY, porchD - 0.14], [px + 0.07, porchEave, porchD], TRIM);
    }

    // Accessible concrete ramp connecting porch deck (x=2.65, y=0.45) smoothly down to sidewalk grade (x=7.2, y=0.04)
    kit.poly([[2.65, deckY, porchD], [7.2, 0.04, porchD], [7.2, 0.04, porchD + 1.2], [2.65, deckY, porchD + 1.2]], CONCRETE, [0, 1, 0]);
    const base = Math.min(site.ground(-10.65, 8.15), site.ground(-6.1, 8.15)) - floor - 1;
    kit.poly([[2.65, base, porchD + 1.2], [7.2, base, porchD + 1.2], [7.2, 0.04, porchD + 1.2], [2.65, deckY, porchD + 1.2]], CONCRETE, [0, 0, 1]);

    // Front steps near center-right (x = 7.6..9.4)
    for (let s = 0; s < 3; s++) {
      const sy = deckY * ((3 - s) / 3);
      const sz0 = porchD + s * 0.34;
      kit.box([7.6, -0.5, sz0], [9.4, sy, sz0 + 0.35], CONCRETE);
    }

    // Dark metal porch guardrail (leaves open gaps at ramp top x=2.7..4.0 and steps x=7.6..9.4)
    for (const [rx0, rx1] of [[4.0, 7.6], [9.4, 16.3]] as const) {
      kit.box([rx0, deckY + 0.88, porchD - 0.08], [rx1, deckY + 0.95, porchD], RAIL);
      kit.box([rx0, deckY + 0.10, porchD - 0.06], [rx1, deckY + 0.16, porchD - 0.01], RAIL);
      for (let bx = rx0 + 0.4; bx < rx1 - 0.1; bx += 0.55) {
        kit.box([bx, deckY + 0.16, porchD - 0.06], [bx + 0.04, deckY + 0.88, porchD - 0.01], RAIL);
      }
    }
    // Outer handrail along the ramp
    for (const x of [2.75, 4.9, 7.1]) kit.box([x, 0, porchD + 1.1], [x + 0.05, 1.32 - (x - 2.65) * 0.09, porchD + 1.16], RAIL);
    kit.poly([[2.75, 1.27, porchD + 1.16], [7.15, 0.88, porchD + 1.16], [7.15, 0.94, porchD + 1.16], [2.75, 1.33, porchD + 1.16]], RAIL, [0, 0, 1]);
    f.beerSpot(1.0);
  });

  // Adjacent eastern single-storey brick wing
  facade(kit, [3.5, 8.15], 0, floor, f => {
    kit.wall(0.6, 0.12, 8.0, 0.12, 0.5, 3.0, { ...DARK_GLASS, fit: [3, 1], glow: 0.22 });
    f.awning(0.4, 8.2, 3.5, 1.4, 0.55, 0x6b2226);
    f.band(0, 8.6, 4.3, 4.7, 0.22, TRIM);
  });
};

export default build;
