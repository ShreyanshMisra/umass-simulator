import type { LandmarkBuilder, Paint } from './kit';
import { groundRange } from './kit';

/**
 * Herter Hall — modernist pale off-white precast concrete academic slab with a
 * crisp structural window-frame grid floating over a deeply recessed smoked-glass
 * ground level, open concrete pilotis columns, and an angular stepped rooftop
 * mechanical penthouse & stair tower.
 */

const CAST: Paint = { surface: 'concrete', color: 0xe0ded7 };
const CAST_TRIM: Paint = { surface: 'concrete', color: 0xc8c5bd };
const SOFFIT: Paint = { surface: 'concrete', color: 0x6f7276 };
const PENTHOUSE: Paint = { surface: 'concrete', color: 0xd0cec6 };
const PLINTH: Paint = { surface: 'granite', color: 0x94928c };
const FACADE: Paint = { surface: 'panelGrid', color: 0xdedcd5 };
const GROUND_GLASS: Paint = { surface: 'warmGlass', color: 0x24323d };
const ROOF: Paint = { surface: 'metalRoof', color: 0x9fa3a8 };

const build: LandmarkBuilder = (kit, site) => {
  const { min } = groundRange(site.ground, [[-40, -11], [40, -11], [-40, 10], [40, 10]]);
  const floor = Math.min(0, site.ground(0, 0));
  const footing = min - 1.5;

  const soffitY = floor + 4.4;
  kit.box([-40.0, footing, -10.8], [39.5, floor + 0.3, 9.8], PLINTH);
  kit.box([-37.2, footing, -4.6], [37.0, soffitY, 5.4], GROUND_GLASS);
  kit.box([-39.8, soffitY - 0.35, -10.6], [39.4, soffitY + 0.2, 9.8], SOFFIT);

  // Open structural concrete pilotis along North (+Z) and South (-Z) faces
  // (skipping [-3..+1.2] on -Z so ENTRANCES [-1, -11] remains open and walkable).
  for (let x = -38; x <= 38; x += 6.9) {
    kit.box([x - 0.45, footing, 8.2], [x + 0.45, soffitY, 9.5], CAST);
    if (x < -3.0 || x > 1.2) {
      kit.box([x - 0.45, footing, -10.4], [x + 0.45, soffitY, -9.1], CAST);
    }
  }
  kit.box([-3.6, floor + 3.2, -10.9], [1.6, soffitY, -4.5], CAST_TRIM);
  kit.decal('door', [-1.0, floor + 1.4, -4.62], [0, 0, -1], 3.2, 2.7);

  // Floating 4-story pale off-white precast academic block (y = 4.4..19.8).
  const roofY = floor + 19.8;
  kit.box([-40.0, soffitY, -10.8], [39.6, roofY, 9.8], FACADE, { top: ROOF });
  kit.box([-40.15, soffitY, -10.95], [-38.8, roofY + 0.35, 9.95], CAST);
  kit.box([38.4, soffitY, -10.95], [39.75, roofY + 0.35, 9.95], CAST);
  kit.box([-40.2, roofY - 0.55, -11.0], [39.8, roofY + 0.45, 10.0], CAST, { top: ROOF });

  for (let x = -34.5; x <= 34.5; x += 6.9) {
    kit.box([x - 0.25, soffitY, 9.65], [x + 0.25, roofY - 0.2, 10.02], CAST);
    kit.box([x - 0.25, soffitY, -11.02], [x + 0.25, roofY - 0.2, -10.65], CAST);
  }
  kit.box([-6.2, soffitY + 1.5, 9.5], [4.2, roofY + 0.3, 10.45], CAST, { top: ROOF });

  // Angular stepped rooftop mechanical penthouse + stair tower silhouette.
  kit.box([-16.5, roofY, -7.2], [11.5, roofY + 3.1, 6.2], PENTHOUSE, { top: ROOF });
  kit.box([-8.5, roofY + 3.1, -5.5], [3.5, roofY + 4.4, 4.2], CAST_TRIM, { top: ROOF });
};

export default build;
