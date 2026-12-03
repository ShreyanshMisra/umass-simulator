import { body, facade } from './downtown-kit';
import type { LandmarkBuilder, Paint, Ring } from './kit';

/**
 * Monkey Bar (with Bistro 63) on North Pleasant Street: a brick building with
 * tall timber-framed windows under a black awning and sign board, brick
 * upper floors with white sash windows and a corbelled cornice.
 *
 * Local frame: +X east, +Z south; the street front faces -X.
 */

const BRICK: Paint = { surface: 'oldBrick' };
const TIMBER: Paint = { surface: 'plain', color: 0x7b4a2a };

const build: LandmarkBuilder = (kit, site) => {
  const ring: Ring = site.footprints['way/1458778031']?.polygon[0] ?? [[-5.7, -5], [14.8, -4.2], [14.9, 4.6], [-5.7, 4.6]];
  const { floor } = body(kit, site, ring, 9.2, BRICK);

  facade(kit, [-5.7, -5.0], -Math.PI / 2, floor, f => {
    f.panel(0.3, 9.3, 0.4, 3.6, TIMBER, 0.07);
    // Folding timber casements flank the recessed central entrance.
    for (const start of [0.55, 5.85]) {
      for (let leaf = 0; leaf < 4; leaf++) {
        const x = start + leaf * 0.8;
        f.shopGlass(x, x + 0.67, 0.92, 3.36, 0.28);
      }
      f.band(start - 0.15, start + 3.2, 0.62, 0.84, 0.32, TIMBER);
    }
    f.decal('door', 4.76, 1.2, 1.4, 2.4, 0.15, 0.1);
    f.awning(0.2, 9.4, 4.0, 1.6, 0.55, 0x17181a);
    f.decal('monkeySign', 4.8, 4.45, 4.6, 0.85, 0.1, 0.14);
    f.decal('neonOpen', 2.0, 2.6, 1.1, 0.55, 1.4, 0.1);
    f.panel(0, 9.6, 5.0, 8.2, { surface: 'brickWindow', fit: [3, 1] }, 0.03);
    f.band(-0.2, 9.8, 8.6, 9.2, 0.35, { surface: 'oldBrick', color: 0xd9b9a8 });
    f.beerSpot(4.76);
  });
};

export default build;
