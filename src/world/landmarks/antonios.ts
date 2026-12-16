import { body, facade } from './downtown-kit';
import type { LandmarkBuilder, Paint, Ring } from './kit';

/**
 * Antonio's Pizza on North Pleasant Street: narrow 3-storey classic red-brick
 * shopfront matching streetfront scale, with an ornate corbelled brick roofline
 * cornice/stepback, tighter vertical upper window bays, clean recessed dark
 * storefront glass, scalloped canvas awning, and the red neon "Antonio's" sign.
 *
 * Local frame: +X east, +Z south; the street front faces -X.
 */

const BRICK: Paint = { surface: 'oldBrick', color: 0xdfb8aa };
const CORNICE_BRICK: Paint = { surface: 'oldBrick', color: 0xc29382 };
const DARK_GLASS: Paint = { surface: 'storefront', color: 0x455661 };
const TRIM: Paint = { surface: 'plain', color: 0xe6dfd2 };

const build: LandmarkBuilder = (kit, site) => {
  const ring: Ring = site.footprints['way/354595951']?.polygon[0] ?? [[-2.1, 2.1], [12.3, 2.1], [12.2, -1.8], [-2, -1.9]];
  // 3-storey narrow brick storefront (h ~ 8.8m)
  const { floor } = body(kit, site, ring, 8.8, BRICK, 0x433f3d);

  facade(kit, [-2.1, -1.95], -Math.PI / 2, floor, f => {
    // Brick framing piers
    f.band(-0.05, 0.38, 0, 8.3, 0.16, BRICK);
    f.band(3.67, 4.1, 0, 8.3, 0.16, BRICK);

    // Clean recessed dark storefront glazing & door
    kit.wall(0.38, 0.06, 3.05, 0.06, 0.35, 3.25, { ...DARK_GLASS, fit: [2, 1], glow: 0.22 });
    f.decal('door', 3.35, 1.25, 0.62, 2.35, 0.12, 0.09);
    f.decal('pizzaSlice', 1.65, 1.9, 0.85, 0.85, 0.75, 0.1);

    // Grey scalloped canvas awning + Antonio's sign above
    f.awning(0.32, 3.72, 3.72, 1.3, 0.52, 0x434447);
    for (let i = 0; i < 10; i++) {
      const x = 0.32 + i * 0.34;
      kit.poly(
        [[x, 2.86, 1.3], [x + 0.34, 2.86, 1.3], [x + 0.27, 2.75, 1.3], [x + 0.17, 2.71, 1.3], [x + 0.07, 2.75, 1.3]],
        { surface: 'plain', color: 0x434447 },
        [0, 0, 1],
      );
    }
    f.decal('antoniosSign', 2.05, 4.42, 3.4, 1.35, 1.0, 0.12);

    // Tighter vertical upper window bays (2nd & 3rd floor pairs) with stone sills
    for (const wy of [5.55, 7.15]) {
      for (const wx of [1.2, 2.9]) {
        f.decal('sashWindow', wx, wy, 0.86, 1.3, 0, 0.08);
        f.band(wx - 0.48, wx + 0.48, wy - 0.72, wy - 0.62, 0.12, TRIM);
      }
    }

    // Ornate corbelled brick roofline cornice & stepback cap (8.05..8.9m)
    f.band(-0.06, 4.12, 8.0, 8.15, 0.16, CORNICE_BRICK);
    for (let x = 0.12; x < 3.95; x += 0.38) {
      f.band(x, x + 0.17, 8.15, 8.42, 0.22, BRICK);
    }
    f.band(-0.1, 4.16, 8.42, 8.75, 0.26, CORNICE_BRICK);
    f.band(-0.12, 4.18, 8.75, 8.92, 0.28, { surface: 'plain', color: 0x444042 });

    f.beerSpot(3.3);
  });
};

export default build;
