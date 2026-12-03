import { body, facade } from './downtown-kit';
import type { LandmarkBuilder, Paint, Ring } from './kit';

/**
 * McMurphy's Uptown Tavern on North Pleasant Street: a two-storey clapboard
 * building on a brick base, a long green sign board lettered in gold, neon
 * beer signs in the bar windows and paired sash windows upstairs.
 *
 * Local frame: +X north along the frontage, +Z east; the street front faces +Z.
 */

const SIDING: Paint = { surface: 'clapboard', color: 0xd6cfbd };
const BRICK: Paint = { surface: 'oldBrick' };
const TRIM: Paint = { surface: 'plain', color: 0xf0ece2 };

const build: LandmarkBuilder = (kit, site) => {
  const ring: Ring = site.footprints['way/217242823']?.polygon[0] ?? [[-13, -22], [12, -24], [14.3, 4.7], [-13.3, 4.8]];
  const { floor } = body(kit, site, ring, 7.8, SIDING);

  facade(kit, [-13.3, 4.8], 0, floor, f => {
    f.panel(0, 16.7, 0, 1.0, BRICK, 0.1);
    f.shopGlass(2.0, 8.6, 1.0, 2.9, 0.45);
    f.shopGlass(10.8, 15.4, 1.0, 2.9, 0.3);
    f.decal('door', 1.0, 1.15, 1.3, 2.3, 0.1, 0.1);
    f.decal('neonBeer', 3.6, 2.2, 1.4, 0.7, 1.3, 0.1);
    f.decal('neonOpen', 7.0, 2.2, 1.2, 0.6, 1.3, 0.1);
    f.band(1.4, 15.8, 3.1, 4.25, 0.3, { surface: 'plain', color: 0x2f6a40 });
    f.decal('mcmurphysSign', 8.6, 3.67, 6.2, 1.1, 0.15, 0.32);
    for (const x of [2.5, 4.2, 11.6, 13.3]) f.decal('sashWindow', x, 5.6, 1.2, 1.8, 0, 0.06);
    f.band(-0.1, 16.8, 7.4, 7.8, 0.4, TRIM);
    // Concrete ramp falls from the left-hand doorway to the pavement.
    const ramp = { surface: 'plain', color: 0xb7b3a8 } as const;
    kit.poly([[0, 0.45, 0.2], [7, 0.04, 0.2], [7, 0.04, 1.65], [0, 0.45, 1.65]], ramp, [0, 1, 0]);
    const base = Math.min(site.ground(-13.3, 6.45), site.ground(-6.3, 6.45)) - floor - 1;
    kit.poly([[0, base, 1.65], [7, base, 1.65], [7, 0.04, 1.65], [0, 0.45, 1.65]], ramp, [0, 0, 1]);
    const rail = { surface: 'plain', color: 0x403638 } as const;
    for (const x of [0.1, 3.5, 6.9]) kit.box([x, 0, 1.54], [x + 0.055, 1.35 - x * 0.058, 1.60], rail);
    kit.poly([[0.1, 1.30, 1.6], [6.95, 0.90, 1.6], [6.95, 0.96, 1.6], [0.1, 1.36, 1.6]], rail, [0, 0, 1]);
    f.beerSpot(1.0);
  });
  facade(kit, [3.5, 8.15], 0, floor, f => {
    f.shopGlass(0.6, 8.0, 0.6, 3.0, 0.3);
    f.awning(0.4, 8.2, 3.6, 1.5, 0.6, 0x7c1f24);
    for (const x of [2.0, 6.6]) f.decal('sashWindow', x, 5.6, 1.2, 1.8, 0, 0.06);
  });
};

export default build;
