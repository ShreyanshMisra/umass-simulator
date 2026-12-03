import { body, facade } from './downtown-kit';
import type { LandmarkBuilder, Paint, Ring } from './kit';

/**
 * Stacker's Pub and its block on North Pleasant Street: a navy-black painted
 * ground floor with a charcoal awning lettered STACKER'S PUB, a red side door
 * and a blade sign, under a white clapboard upper storey with a long band of
 * windows. The block's southern shop (the oyster bar) is navy with timber posts.
 *
 * Local frame: +X east, +Z south; the street front faces -X.
 */

const CLAPBOARD: Paint = { surface: 'clapboard', color: 0xffffff };
const NAVY: Paint = { surface: 'clapboard', color: 0x2c3442 };
const TRIM: Paint = { surface: 'plain', color: 0xf4f1ea };

const build: LandmarkBuilder = (kit, site) => {
  const ring: Ring = site.footprints['way/354595950']?.polygon[0] ?? [[-4.5, -4], [15.5, -4], [15.7, 27.5], [-4.6, 27]];
  const { floor } = body(kit, site, ring, 7.6, CLAPBOARD);

  facade(kit, [-4.6, -4], -Math.PI / 2, floor, f => {
    f.panel(0, 9.8, 0, 3.7, { surface: 'plain', color: 0x1c2330 }, 0.08);
    f.shopGlass(0.4, 7.6, 0.9, 3.1, 0.45);
    f.decal('doorRed', 8.65, 1.1, 1.1, 2.2, 0, 0.11);
    f.decal('neonBeer', 2.0, 2.4, 1.3, 0.65, 1.2, 0.1);
    f.awning(0, 9.8, 3.9, 1.9, 0.8, 0x34322f);
    f.decal('stackersSign', 4.9, 2.92, 6.5, 0.36, 0.2, 1.98);
    f.band(0, 9.8, 3.7, 4.0, 0.25, TRIM);
    // Tall individual panes with white casings and a continuous sill.
    for (let bay = 0; bay < 8; bay++) {
      const x = 0.26 + bay * 1.18;
      f.shopGlass(x, x + 1.06, 4.22, 7.07, 0.12);
      f.band(x - 0.08, x, 4.15, 7.12, 0.16, TRIM);
    }
    f.band(0, 9.8, 4.08, 4.22, 0.20, TRIM);
    const iron: Paint = { surface: 'plain', color: 0x292729 };
    for (const x of [8.0, 9.7]) {
      kit.box([x, -0.6, 0.83], [x + 0.045, 0.95, 0.88], iron);
      kit.box([x, 0.90, 0.08], [x + 0.045, 0.95, 0.88], iron);
    }
    f.band(-0.1, 9.9, 7.25, 7.75, 0.55, TRIM);
    f.blade('stackersSign', 9.3, 5.6, 0.6, 1.9);
    f.beerSpot(8.6);
  });
  facade(kit, [-3.1, 5.8], -Math.PI / 2, floor, f => {
    f.panel(0, 14.4, 0, 4.0, NAVY, 0.08);
    for (let x = 0.6; x < 13.5; x += 3.4) f.shopGlass(x, x + 2.6, 0.7, 3.2, 0.35);
    for (let x = 0.1; x <= 14.4; x += 3.4) kit.box([x, 0, 0.1], [x + 0.35, 3.4, 0.45], { surface: 'plain', color: 0xc9925a });
    f.band(0, 14.4, 3.4, 4.1, 0.9, { surface: 'plain', color: 0x26324a });
    f.shopGlass(1.0, 13.4, 4.7, 6.6, 0.1);
  });
};

export default build;
