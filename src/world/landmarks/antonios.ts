import { body, facade } from './downtown-kit';
import type { LandmarkBuilder, Paint, Ring } from './kit';

/**
 * Antonio's Pizza on North Pleasant Street: a narrow brick shopfront with a
 * corbelled parapet, the red neon "Antonio's" script over a green PIZZA BY
 * THE SLICE box, a grey scalloped awning and a full-height glass front.
 *
 * Local frame: +X east, +Z south; the street front faces -X.
 */

const BRICK: Paint = { surface: 'oldBrick', color: 0xffe0d4 };

const build: LandmarkBuilder = (kit, site) => {
  const ring: Ring = site.footprints['way/354595951']?.polygon[0] ?? [[-2.1, 2.1], [12.3, 2.1], [12.2, -1.8], [-2, -1.9]];
  const { floor } = body(kit, site, ring, 6.4, BRICK);

  facade(kit, [-2.1, -1.95], -Math.PI / 2, floor, f => {
    f.panel(-0.05, 4.1, 6.4, 7.6, BRICK, 0.0);
    f.band(-0.1, 4.15, 6.9, 7.25, 0.22, { surface: 'oldBrick', color: 0xc99a86 });
    // Projecting brick teeth beneath the dark metal parapet cap.
    for (let x = 0.15; x < 4; x += 0.43) f.band(x, x + 0.19, 6.67, 6.94, 0.16, BRICK);
    f.band(-0.08, 4.12, 7.48, 7.6, 0.16, { surface: 'plain', color: 0x494345 });
    f.band(-0.05, 0.4, 0, 6.9, 0.18, BRICK);
    f.band(3.65, 4.1, 0, 6.9, 0.18, BRICK);
    f.shopGlass(0.4, 3.0, 0.35, 3.3, 0.5);
    f.decal('door', 3.32, 1.2, 0.62, 2.4, 0.2, 0.08);
    f.decal('pizzaSlice', 1.6, 1.9, 0.9, 0.9, 0.8, 0.1);
    f.awning(0.35, 3.7, 3.85, 1.4, 0.55, 0x4a4a4c);
    f.decal('antoniosSign', 2.05, 5.0, 3.6, 1.6, 1.1, 0.12);
    // Individual scallops across the canvas valance.
    for (let i = 0; i < 10; i++) {
      const x = 0.35 + i * 0.335;
      kit.poly([[x, 2.96, 1.4], [x + 0.335, 2.96, 1.4], [x + 0.27, 2.85, 1.4],
        [x + 0.17, 2.81, 1.4], [x + 0.065, 2.85, 1.4]], { surface: 'plain', color: 0x4a4a4c }, [0, 0, 1]);
    }
    f.beerSpot(3.3);
  });
};

export default build;
