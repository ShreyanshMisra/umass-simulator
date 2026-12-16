import { body, coping, facade } from './downtown-kit';
import type { LandmarkBuilder, Paint, Ring } from './kit';

/**
 * The Spoke, East Pleasant Street: low-rise bar with light grey-blue painted
 * brick walls, a slim dark trim cornice with purple SPOKE sign panels,
 * segmented storefront window bays separated by piers, and a slatted wooden
 * patio fence along the sidewalk.
 *
 * Local frame: +X north along the frontage, +Z east; the street front faces -Z.
 */

const WALL: Paint = { surface: 'brick', color: 0xaab9c7 };
const PIER: Paint = { surface: 'plain', color: 0xe6ecf0 };
const FASCIA: Paint = { surface: 'plain', color: 0x3b3532 };
const FENCE: Paint = { surface: 'plain', color: 0x6f4a37 };
const DARK_GLASS: Paint = { surface: 'storefront', color: 0x455661 };

const build: LandmarkBuilder = (kit, site) => {
  const ring: Ring = site.footprints['way/207135976']?.polygon[0] ?? [[15.4, -7.6], [-15.3, -7.6], [-15.4, 7.5], [15.4, 7.5]];
  const { floor } = body(kit, site, ring, 4.2, WALL);
  coping(kit, -15.4, 15.4, -7.6, 7.5, floor + 4.1, FASCIA);
  kit.box([7, floor + 4.2, 3], [8.4, floor + 6.4, 4.4], { surface: 'oldBrick', color: 0xd9b2a2 });
  kit.box([-9, floor + 4.2, -2], [-5, floor + 5.2, 2], { surface: 'metalRoof', color: 0x9a9a96 });

  facade(kit, [0, -7.6], Math.PI, floor, f => {
    // Slimmer dark trim cornice band & SPOKE signage at roof level
    f.band(-15.5, 15.5, 3.72, 4.28, 0.28, FASCIA);
    f.decal('spokeSign', -9.5, 4.0, 4.8, 0.85, 0.15, 0.3);
    f.decal('spokeSign', 6.5, 4.0, 4.8, 0.85, 0.15, 0.3);

    // Segmented storefront bays separated by light grey-blue / white piers
    for (const [start, end, count] of [[-14.6, -1.8, 5], [1.8, 13.8, 5]] as const) {
      const span = (end - start) / count;
      for (let i = 0; i < count; i++) {
        const bx0 = start + i * span + 0.18;
        const bx1 = start + (i + 1) * span - 0.18;
        kit.wall(bx0, 0.1, bx1, 0.1, 0.55, 3.25, { ...DARK_GLASS, fit: [1, 1], glow: 0.25 });
        f.band(bx1, bx1 + 0.36, 0.45, 3.35, 0.12, PIER);
      }
    }

    f.panel(-1.5, 1.5, 0, 3.35, PIER, 0.1);
    f.decal('door', 0.1, 1.15, 1.2, 2.3, 0.1, 0.14);
    f.beerSpot(0.1);

    // Low-profile slatted patio fence on the sidewalk with a gap at the door (keeps playability fence check intact)
    for (const [a, b] of [[-14.8, -1.8], [2.2, 13.6]] as const) {
      for (const h of [0.28, 0.78]) kit.box([a, h, 2.95], [b, h + 0.08, 3.03], FENCE);
      const count = Math.ceil((b - a) / 0.24);
      const pitch = (b - a) / count;
      for (let i = 0; i < count; i++) {
        const x = a + i * pitch;
        const base = site.ground(-x, -10.7) - floor;
        kit.box([x, base - 0.12, 3.04], [x + pitch - 0.04, 0.96, 3.12], FENCE, { skip: ['bottom'] });
      }
    }
  });
};

export default build;
