import type { LandmarkBuilder, Paint } from './kit';
import { groundRange } from './kit';

/**
 * Boyden Gymnasium — uniform light tan / off-white ribbed precast athletic
 * fortress articulated with rhythmic vertical concrete structural pilasters,
 * recessed upper clerestory ribbon glazing, corner stair towers with vertical
 * glass slots, and elevated exterior entrance stair flanks + door bays.
 */

const PANEL: Paint = { surface: 'ribs', color: 0xd5d0c4 };
const PANEL_UPPER: Paint = { surface: 'concrete', color: 0xded9cd };
const PIER: Paint = { surface: 'concrete', color: 0xbcb7aa };
const PLINTH: Paint = { surface: 'granite', color: 0x9b978e };
const TRIM: Paint = { surface: 'concrete', color: 0xcbc6ba };
const GLASS: Paint = { surface: 'curtain', color: 0x263847 };
const STEEL: Paint = { surface: 'metalRoof', color: 0x454a50 };
const ROOF: Paint = { surface: 'metalRoof', color: 0xa6aab0 };

const build: LandmarkBuilder = (kit, site) => {
  const { min } = groundRange(site.ground, [[-34, -44], [34, -44], [-34, 44], [34, 44]]);
  const floor = Math.min(0, site.ground(0, 0));
  const footing = min - 1.5;

  const hallTop = floor + 12.6;
  const plinthTop = min + 0.55;

  // Main ribbed precast hall volume (no red brick lower band).
  kit.box([-32.5, footing, -35.8], [31.1, plinthTop, 36.3], PLINTH);
  kit.box([-32.5, plinthTop, -35.8], [31.1, floor + 9.2, 36.3], PANEL, { top: ROOF });
  kit.box([-32.6, floor + 9.2, -35.9], [31.2, hallTop, 36.4], PANEL_UPPER, { top: ROOF });
  kit.box([-32.8, hallTop - 0.35, -36.1], [31.4, hallTop + 0.15, 36.6], TRIM, { top: ROOF });

  // Upper clerestory ribbon windows tucked between piers along all 4 main walls.
  kit.box([-32.65, floor + 6.4, -33.5], [31.25, floor + 8.3, 33.8], GLASS);
  kit.box([-30.0, floor + 6.4, -35.95], [28.5, floor + 8.3, 36.45], GLASS);

  // West/East projecting gym vestibules (-35.1..-32.4 and 31.1..38.0).
  kit.box([-35.1, footing, -4.7], [-32.4, floor + 7.2, 6.2], PANEL, { top: ROOF });
  kit.box([31.0, footing, -5.8], [38.0, floor + 7.2, 5.8], PANEL, { top: ROOF });

  // Rhythmic vertical concrete structural piers along West & East flanks.
  for (let z = -31; z <= 32; z += 7.8) {
    kit.box([-32.85, footing, z - 0.42], [-32.3, hallTop + 0.15, z + 0.42], PIER);
    kit.box([30.9, footing, z - 0.42], [31.45, hallTop + 0.15, z + 0.42], PIER);
  }
  for (let x = -14; x <= 14; x += 7.0) {
    kit.box([x - 0.42, footing, -36.15], [x + 0.42, hallTop + 0.15, -35.6], PIER);
    kit.box([x - 0.42, footing, 36.1], [x + 0.42, hallTop + 0.15, 36.65], PIER);
  }

  // Four corner precast stair/entry towers (uniform light panel + vertical stair window slits).
  const towers: [number, number, number, number, 1 | -1][] = [
    [-27.4, -17.5, -42.6, -35.5, -1],
    [15.9, 27.3, -42.7, -35.7, -1],
    [-27.4, -17.5, 36.0, 43.1, 1],
    [16.2, 26.0, 36.3, 43.3, 1],
  ];
  for (const [x0, x1, z0, z1, dir] of towers) {
    const tTop = floor + 10.6;
    const midX = (x0 + x1) * 0.5;
    kit.box([x0, footing, z0], [x1, plinthTop, z1], PLINTH);
    kit.box([x0, plinthTop, z0], [x1, tTop, z1], PANEL, { top: ROOF });
    kit.box([x0 - 0.2, tTop - 0.3, z0 - 0.2], [x1 + 0.2, tTop + 0.1, z1 + 0.2], TRIM, { top: ROOF });

    const outerZ = dir > 0 ? z1 : z0;
    kit.box([midX - 1.35, floor + 4.2, outerZ - 0.1], [midX + 1.35, tTop - 1.1, outerZ + 0.1], GLASS);
    kit.box([midX - 2.1, floor + 2.8, outerZ - 0.2], [midX + 2.1, floor + 3.15, outerZ + dir * 1.4], TRIM);
    kit.decal('door', [midX, floor + 1.4, outerZ + dir * 0.05], [0, 0, dir], 3.2, 2.6);

    for (const side of [-1, 1] as const) {
      const rx = midX + side * 2.7;
      kit.box([rx - 0.85, footing, outerZ], [rx + 0.85, floor + 0.9, outerZ + dir * 2.8], PLINTH);
      kit.box([rx - 0.9, floor + 0.9, outerZ], [rx - 0.78, floor + 1.7, outerZ + dir * 2.8], STEEL);
      kit.box([rx + 0.78, floor + 0.9, outerZ], [rx + 0.9, floor + 1.7, outerZ + dir * 2.8], STEEL);
    }
  }
};

export default build;
