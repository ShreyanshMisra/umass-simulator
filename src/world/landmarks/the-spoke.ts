import { body, coping, facade } from './downtown-kit';
import type { LandmarkBuilder, Paint, Ring } from './kit';

/**
 * The Spoke, East Pleasant Street: a long single-storey bar with pale walls,
 * a deep chocolate-brown fascia, purple SPOKE sign panels, big storefront
 * windows and a slatted wooden patio fence along the sidewalk.
 *
 * Local frame: +X north along the frontage, +Z east; the street front faces -Z.
 */

const WALL: Paint = { surface: 'plain', color: 0xe4e0d8 };
const FASCIA: Paint = { surface: 'plain', color: 0x4b3428 };
const FENCE: Paint = { surface: 'plain', color: 0x7a4b34 };

const build: LandmarkBuilder = (kit, site) => {
  const ring: Ring = site.footprints['way/207135976']?.polygon[0] ?? [[15.4, -7.6], [-15.3, -7.6], [-15.4, 7.5], [15.4, 7.5]];
  const { floor } = body(kit, site, ring, 4.2, WALL);
  coping(kit, -15.4, 15.4, -7.6, 7.5, floor + 4.2, FASCIA);
  kit.box([7, floor + 4.2, 3], [8.4, floor + 6.6, 4.4], { surface: 'oldBrick' });
  kit.box([-9, floor + 4.2, -2], [-5, floor + 5.4, 2], { surface: 'metalRoof', color: 0x9a9a96 });

  facade(kit, [0, -7.6], Math.PI, floor, f => {
    // Fascia band wraps the front at roof level.
    f.band(-15.6, 15.6, 3.5, 4.55, 0.7, FASCIA);
    f.decal('spokeSign', -9.5, 4.02, 5.2, 0.95, 0.15, 0.72);
    f.decal('spokeSign', 6.5, 4.02, 5.2, 0.95, 0.15, 0.72);
    // Three window groups separated by white piers, door in the middle.
    for (const [a, b] of [[-14.6, -6.2], [-4.2, -1.4], [1.6, 13.8]] as const) f.shopGlass(a, b, 0.5, 3.3, 0.4);
    f.panel(-1.4, 1.6, 0, 3.3, { surface: 'plain', color: 0xf2efe8 }, 0.1);
    f.decal('door', 0.1, 1.15, 1.2, 2.3, 0.1, 0.13);
    f.beerSpot(0.1);
    // Patio fence on the sidewalk with a gap at the door.
    for (const [a, b] of [[-14.8, -1.8], [2.2, 13.6]] as const) {
      for (const h of [0.33, 0.90]) kit.box([a, h, 2.95], [b, h + 0.09, 3.03], FENCE);
      const count = Math.ceil((b - a) / 0.21);
      const pitch = (b - a) / count;
      for (let i = 0; i < count; i++) {
        const x = a + i * pitch;
        const base = site.ground(-x, -10.7) - floor;
        kit.box([x, base - 0.12, 3.04], [x + pitch - 0.035, 1.15, 3.13], FENCE, { skip: ['bottom'] });
      }
    }
  });
};

export default build;
