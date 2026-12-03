import { groundRange, samplePoints, type LandmarkBuilder, type Paint } from './kit';

const brick: Paint = { surface: 'terracottaBrick', color: 0xe6ccc2 };
const concrete: Paint = { surface: 'concrete', color: 0xcbc2b4 };
const darkRecess: Paint = { surface: 'plain', color: 0x262422 };
const glass: Paint = { surface: 'warmGlass', color: 0x627c8c, glow: -0.25 };
const roofMat: Paint = { surface: 'metalRoof', color: 0xb9b4aa };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/184350299']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 3));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  const midY = floor + 4.5;
  const roofY = floor + 9.6;
  const monitorTop = floor + 11.4;

  // 1. Ground Floor Terracotta Brick Base (x = -29.6..29.7, z = -20.1..20.1)
  kit.box([-29.6, footing, -20.1], [29.7, midY, 20.1], brick);
  // Four projecting concrete/brick vestibule stair towers along East & West flanks.
  for (const [x0, x1] of [[-24.7, -15.2], [15.3, 25.0]] as const) {
    kit.box([x0, footing, -22.2], [x1, roofY - 1.0, -20.1], concrete);
    kit.box([x0, footing, 20.1], [x1, roofY - 1.0, 22.2], concrete);
  }
  // West (-Z) recessed loading dock bay (photo 01).
  kit.wall(5.0, -20.15, -5.0, -20.15, floor + 0.4, midY - 0.5, darkRecess);
  // East (+Z) main plaza entry doors & glazing (photo 02).
  kit.wall(-8.0, 20.15, 8.0, 20.15, floor + 0.2, midY - 0.5, glass);
  kit.decal('door', [0, floor + 1.5, 20.18], [0, 0, 1], 3.4, 2.9);

  // 2. Concrete Mid-Floor Balcony Ledge + Structural Piers
  kit.box([-30.4, midY, -21.2], [30.5, midY + 0.75, 21.2], concrete, { skip: [] });
  for (let x = -28.8; x <= 28.8; x += 9.6) {
    kit.box([x - 0.35, footing, -21.1], [x + 0.35, midY, -20.0], concrete);
    kit.box([x - 0.35, footing, 20.0], [x + 0.35, midY, 21.1], concrete);
  }

  // 3. Upper 2nd-Floor Glazed Dining Room Pavilion + Deep Cantilevered Concrete Fascia
  kit.box([-28.8, midY + 0.75, -19.6], [28.9, roofY - 1.15, 19.6], glass);
  // Subtle concrete vertical window mullions along all 4 upper facades.
  for (let x = -28.0; x <= 28.0; x += 7.0) {
    kit.box([x - 0.14, midY + 0.75, -20.0], [x + 0.14, roofY - 1.15, -19.4], concrete);
    kit.box([x - 0.14, midY + 0.75, 19.4], [x + 0.14, roofY - 1.15, 20.0], concrete);
  }
  // Cantilevered deep concrete roof fascia (keep soffit solid).
  kit.box([-31.0, roofY - 1.15, -21.6], [31.1, roofY + 0.15, 21.6], concrete, { top: roofMat, skip: [] });

  // 4. Central Glazed Clerestory Roof Monitor (visible between towers in photo 02)
  kit.box([-16.0, roofY + 0.15, -11.0], [16.0, monitorTop, 11.0], glass, { top: roofMat });
  kit.box([-16.4, monitorTop - 0.3, -11.4], [16.4, monitorTop + 0.15, 11.4], concrete, { top: roofMat, skip: [] });

  // Hampshire Dining Commons sign centered on the East plaza fascia & West entry fascia.
  kit.decal('hampshireSign', [0, roofY - 0.5, 21.65], [0, 0, 1], 7.4, 1.1);
  kit.decal('hampshireSign', [0, roofY - 0.5, -21.65], [0, 0, -1], 7.4, 1.1);
};

export default build;
