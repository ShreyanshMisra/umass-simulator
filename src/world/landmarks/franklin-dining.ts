import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type V3 } from './kit';

const brick: Paint = { surface: 'terracottaBrick', color: 0xe0c4b8 };
const concrete: Paint = { surface: 'concrete', color: 0xe6e0d2 };
const glass: Paint = { surface: 'warmGlass', color: 0x587280, glow: -0.25 };
const greenCopper: Paint = { surface: 'metalRoof', color: 0x62947f };
const roofMat: Paint = { surface: 'metalRoof', color: 0x7c8a84 };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/217243328']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 3));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  const spandrelLo = floor + 3.8;
  const spandrelHi = floor + 5.1;
  const eave = floor + 8.5;
  const roofDeck = floor + 10.3;
  const pentTop = floor + 12.2;

  // 1. Recessed Ground & Upper Pavilion Core (inset ~2.8m behind perimeter brick piers)
  kit.box([-22.8, footing, -22.8], [22.8, floor + 3.8, 22.8], brick);
  kit.box([-22.8, floor + 3.8, -22.8], [22.8, eave, 22.8], glass, { top: roofMat });
  // Ground-floor recessed glass walls & main north-west corner entrance (photo 01).
  kit.wall(-19.5, -22.85, -3.0, -22.85, floor + 0.3, spandrelLo - 0.3, { ...glass, fit: [5, 1] });
  kit.wall(22.85, -19.5, 22.85, -3.0, floor + 0.3, spandrelLo - 0.3, { ...glass, fit: [5, 1] });
  kit.decal('door', [16.5, floor + 1.5, -22.88], [0, 0, -1], 2.8, 2.9);

  // 2. Perimeter Brick Colonnade Piers + White Concrete Pierced Balcony Spandrel
  const bays = 7;
  const min = -25.4, max = 25.4;
  for (let i = 0; i <= bays; i++) {
    const pos = min + (i / bays) * (max - min);
    for (const zSide of [min, max]) {
      kit.box([pos - 0.45, footing, zSide - 0.45], [pos + 0.45, eave, zSide + 0.45], brick);
    }
    if (i > 0 && i < bays) {
      for (const xSide of [min, max]) {
        kit.box([xSide - 0.45, footing, pos - 0.45], [xSide + 0.45, eave, pos + 0.45], brick);
      }
    }
  }
  // White precast concrete spandrel band running around all four colonnade faces.
  for (const [z, dir] of [[min - 0.3, -1], [max + 0.3, 1]] as const) {
    kit.box([min - 0.35, spandrelLo, Math.min(z, z - dir * 0.45)],
      [max + 0.35, spandrelHi, Math.max(z, z - dir * 0.45)], concrete, { skip: [] });
  }
  for (const [x, dir] of [[min - 0.3, -1], [max + 0.3, 1]] as const) {
    kit.box([Math.min(x, x - dir * 0.45), spandrelLo, min - 0.35],
      [Math.max(x, x - dir * 0.45), spandrelHi, max + 0.35], concrete, { skip: [] });
  }

  // 3. Signature Verdigris-Green Sloped Mansard Fascia + Upper Clerestory Monitor
  const flareLo: V3[] = [
    [-26.8, eave - 0.3, -26.8], [26.8, eave - 0.3, -26.8],
    [26.8, eave - 0.3, 26.8], [-26.8, eave - 0.3, 26.8],
  ];
  const flareHi: V3[] = [
    [-25.4, roofDeck, -25.4], [25.4, roofDeck, -25.4],
    [25.4, roofDeck, 25.4], [-25.4, roofDeck, 25.4],
  ];
  kit.loft(flareLo, flareHi, greenCopper, [0, eave + 0.8, 0]);
  kit.box([-26.8, eave - 0.3, -26.8], [26.8, eave, 26.8], roofMat, { skip: ['north', 'south', 'east', 'west', 'top'] });
  kit.box([-25.4, eave - 0.3, -25.4], [25.4, roofDeck, 25.4], greenCopper, { top: roofMat, skip: ['north', 'south', 'east', 'west'] });

  // Central verdigris-green sloped rooftop monitor (photo 02).
  const pentLo: V3[] = [
    [-14.5, roofDeck, -14.5], [14.5, roofDeck, -14.5],
    [14.5, roofDeck, 14.5], [-14.5, roofDeck, 14.5],
  ];
  const pentHi: V3[] = [
    [-13.5, pentTop, -13.5], [13.5, pentTop, -13.5],
    [13.5, pentTop, 13.5], [-13.5, pentTop, 13.5],
  ];
  kit.loft(pentLo, pentHi, greenCopper, [0, roofDeck + 1.0, 0]);
  kit.box([-13.5, roofDeck, -13.5], [13.5, pentTop, 13.5], greenCopper, { top: roofMat, skip: ['north', 'south', 'east', 'west'] });

  // Franklin Dining Commons sign above the main north-west entrance.
  kit.decal('franklinSign', [16.5, spandrelLo + 0.65, -25.8], [0, 0, -1], 5.8, 0.9);
};

export default build;
