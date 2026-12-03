import { groundRange, samplePoints, type LandmarkBuilder, type Paint } from './kit';

/**
 * Haigis Mall / Horseshoe Entrance Monument & Flagpoles: the curved brick
 * promenade entrance off Massachusetts Avenue with the carved granite
 * "University of Massachusetts" monument wall, flanking stacked-stone flower
 * planter beds, twin 18m white flagpoles with US & MA flags, and maroon
 * wayfinding sign.
 *
 * Local frame: centered at the south Mass Ave curve [100.0, 333.1], rotY = 0.305,
 * +X east along Mass Ave curb, +Z south toward Mass Ave.
 */

const GRANITE: Paint = { surface: 'granite', color: 0xd6d2c8 };
const SLATE: Paint = { surface: 'granite', color: 0x625f58 };
const PAVERS: Paint = { surface: 'pavers', color: 0xc2b8a8 };
const EARTH: Paint = { surface: 'plain', color: 0x3f4f32 };
const FLAG_POLE: Paint = { surface: 'plain', color: 0xf4f5f6 };
const US_RED: Paint = { surface: 'plain', color: 0xb22234 };
const US_BLUE: Paint = { surface: 'plain', color: 0x1e3a7a };
const MA_WHITE: Paint = { surface: 'plain', color: 0xf4f4f0 };
const MAROON: Paint = { surface: 'plain', color: 0x861c20 };
const STEEL: Paint = { surface: 'plain', color: 0x5c6268 };

const build: LandmarkBuilder = (kit, site) => {
  const terrain = groundRange(site.ground, samplePoints([[-12, -5], [12, -5], [12, 5], [-12, 5]], 4));
  const floor = terrain.max;
  const footing = terrain.min - 1.0;

  // 1. Paver Entry Apron from Mass Ave Sidewalk into the Horseshoe Lawn (photo 01)
  kit.box([-11.5, footing, -2.5], [11.5, floor + 0.08, 4.5], PAVERS, { skip: ['bottom'] });

  // 2. Central Carved Granite "University of Massachusetts" Monument Wall (photo 01)
  kit.box([-7.4, footing, -0.35], [7.4, floor + 1.85, 0.35], GRANITE, { skip: ['bottom'] });
  kit.box([-7.5, floor + 1.82, -0.4], [7.5, floor + 1.98, 0.4], { surface: 'concrete', color: 0xe6e2d8 }, { skip: [] });
  kit.decal('haigisSign', [0, floor + 1.02, 0.37], [0, 0, 1], 13.6, 1.35);
  kit.decal('haigisSign', [0, floor + 1.02, -0.37], [0, 0, -1], 13.6, 1.35);

  // Flanking low stacked-stone planter beds with foliage strips (photo 01 & 02)
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -11.6 : 5.4, x1 = s < 0 ? -5.4 : 11.6;
    kit.box([x0, footing, 0.35], [x1, floor + 0.65, 2.05], SLATE, { top: EARTH });
    kit.box([x0 + 0.4, floor + 0.65, 0.65], [x1 - 0.4, floor + 0.95, 1.75], EARTH);
  }

  // 3. Twin 18m White Flagpoles with US & Massachusetts Flags (photos 01, 02, 04)
  for (const [fx, isUS] of [[-7.0, true], [7.0, false]] as const) {
    const fy = site.ground(fx, -1.6);
    kit.beam([fx, fy - 0.5, -1.6], [fx, fy + 17.5, -1.6], 0.22, FLAG_POLE);
    kit.box([fx - 0.16, fy + 17.4, -1.76], [fx + 0.16, fy + 17.75, -1.44], { surface: 'plain', color: 0xe5c158 });
    if (isUS) {
      kit.box([fx + 0.12, fy + 14.8, -1.64], [fx + 3.8, fy + 17.0, -1.56], US_RED, { skip: [] });
      kit.box([fx + 0.12, fy + 15.9, -1.66], [fx + 1.65, fy + 17.0, -1.54], US_BLUE, { skip: [] });
    } else {
      kit.box([fx + 0.12, fy + 14.8, -1.64], [fx + 3.6, fy + 17.0, -1.56], MA_WHITE, { skip: [] });
      kit.box([fx + 1.35, fy + 15.4, -1.66], [fx + 2.35, fy + 16.4, -1.54], US_BLUE, { skip: [] });
    }
  }

  // 4. Maroon "Haigis Mall / Fine Arts Center" Wayfinding Sign on East Turf (photo 01 right)
  const sy = site.ground(16.5, 2.2);
  kit.beam([15.2, sy - 0.3, 2.2], [15.2, sy + 1.45, 2.2], 0.12, STEEL);
  kit.beam([17.8, sy - 0.3, 2.2], [17.8, sy + 1.45, 2.2], 0.12, STEEL);
  kit.box([15.1, sy + 0.45, 2.1], [17.9, sy + 1.38, 2.3], MAROON);
};

export default build;
