import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type V3 } from './kit';

const brick: Paint = { surface: 'terracottaBrick', color: 0xd8a998 };
const limestone: Paint = { surface: 'concrete', color: 0xd0c8ba };
const glass: Paint = { surface: 'warmGlass', color: 0x3b515e, glow: -0.2 };
const greenCopper: Paint = { surface: 'metalRoof', color: 0x578773 };
const parapetTrim: Paint = { surface: 'metalRoof', color: 0x6b7c75 };
const roofMat: Paint = { surface: 'metalRoof', color: 0x7c8a84 };
const planterTrim: Paint = { surface: 'foliage', color: 0x567d46 };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/217243328']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 3));
  const floor = terrain.max;
  const doorG = site.ground(16.5, -22.92);
  const footing = terrain.min - 1.2;

  const spandrelLo = floor + 3.9;
  const spandrelHi = floor + 4.85;
  const eave = floor + 8.5;
  const roofDeck = floor + 10.3;
  const pentTop = floor + 12.2;

  // 1. Recessed Ground & Upper Pavilion Core (with recessed north-west entrance nook at [16.5, -22.92])
  kit.box([-22.8, footing, -22.8], [22.8, floor + 3.9, 22.8], brick);
  kit.box([-22.8, floor + 3.9, -22.8], [22.8, eave, 22.8], glass, { top: roofMat });
  kit.wall(-19.5, -22.85, -3.0, -22.85, floor + 0.3, spandrelLo - 0.3, { ...glass, fit: [5, 1] });
  kit.wall(22.85, -19.5, 22.85, -3.0, floor + 0.3, spandrelLo - 0.3, { ...glass, fit: [5, 1] });
  // Ground-floor recessed storefront bay & canopy hood framing [16.5, -22.92]
  kit.wall(19.5, -22.86, 13.5, -22.86, doorG + 0.1, spandrelLo - 0.2, { ...glass, fit: [2, 1] });
  kit.decal('door', [16.5, doorG + 1.5, -22.88], [0, 0, -1], 2.8, 2.9);

  // 2. Perimeter Brick Colonnade Piers + Muted Limestone Spandrel + Parapet Coping
  const bays = 7;
  const min = -25.4, max = 25.4;
  for (let i = 0; i <= bays; i++) {
    const pos = min + (i / bays) * (max - min);
    for (const zSide of [min, max]) {
      kit.box([pos - 0.52, footing, zSide - 0.52], [pos + 0.52, eave, zSide + 0.52], brick);
    }
    if (i > 0 && i < bays) {
      for (const xSide of [min, max]) {
        kit.box([xSide - 0.52, footing, pos - 0.52], [xSide + 0.52, eave, pos + 0.52], brick);
      }
    }
  }
  for (const [z, dir] of [[min - 0.3, -1], [max + 0.3, 1]] as const) {
    kit.box([min - 0.35, spandrelLo, Math.min(z, z - dir * 0.45)],
      [max + 0.35, spandrelHi, Math.max(z, z - dir * 0.45)], limestone, { skip: [] });
  }
  for (const [x, dir] of [[min - 0.3, -1], [max + 0.3, 1]] as const) {
    kit.box([Math.min(x, x - dir * 0.45), spandrelLo, min - 0.35],
      [Math.max(x, x - dir * 0.45), spandrelHi, max + 0.35], limestone, { skip: [] });
  }

  // Low courtyard planter beds flanking the colonnade outside the entrance lane.
  kit.box([-22.0, footing, -25.2], [9.0, floor + 0.55, -23.6], planterTrim);
  kit.box([-25.2, footing, -22.0], [-23.6, floor + 0.55, 22.0], planterTrim);

  // 3. Layered Verdigris-Green Sloped Mansard Roof + Parapet Rim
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
  kit.box([-25.6, roofDeck, -25.6], [25.6, roofDeck + 0.35, 25.6], parapetTrim, { top: roofMat });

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

  kit.decal('franklinSign', [16.5, spandrelLo + 0.48, -25.8], [0, 0, -1], 5.8, 0.85);
};

export default build;
