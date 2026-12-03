import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

const brick: Paint = { surface: 'terracottaBrick', color: 0xc26952 };
const glass: Paint = { surface: 'curtain', color: 0x7694a4 };
const darkGlass: Paint = { surface: 'warmGlass', color: 0x4c6270 };
const taupePanel: Paint = { surface: 'clapboard', color: 0xa69e96 };
const silverPenthouse: Paint = { surface: 'metalRoof', color: 0xbac0c7 };
const whiteSteel: Paint = { surface: 'plain', color: 0xe6e8eb };
const darkMullion: Paint = { surface: 'plain', color: 0x353b40 };
const roofMat: Paint = { surface: 'concrete', color: 0xc2c5c8 };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/217244017']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 3));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  const wingTop = floor + 21.2;
  const pentTop = floor + 25.8;

  // 1. North 4-story Red-Brick Lab Wing (angled east extension + west block).
  const northWing: Ring = [
    [15.4, -18.8], [29.5, -18.8], [29.6, 1.3], [37.9, 6.0],
    [37.7, 24.6], [38.7, 37.6], [38.7, 47.2], [24.6, 47.0],
    [16.9, 44.0], [11.4, 19.1], [8.4, 9.5], [8.4, -16.8],
  ];
  kit.prism([northWing], footing, wingTop, brick, { top: roofMat });
  // North wing west facade windows (z = -18.85, facing North Pleasant St): ground ribbon + 3 upper tiers.
  kit.wall(28.5, -18.86, 16.5, -18.86, floor + 0.8, floor + 3.6, { ...darkGlass, fit: [5, 1] });
  for (const wy of [floor + 6.4, floor + 11.4, floor + 16.4]) {
    kit.wall(29.0, -18.86, 26.2, -18.86, wy, wy + 3.0, { ...darkGlass, fit: [1, 1] });
    kit.wall(23.8, -18.86, 20.0, -18.86, wy, wy + 3.0, { ...darkGlass, fit: [2, 1] });
    kit.wall(18.2, -18.86, 16.2, -18.86, wy, wy + 3.0, { ...darkGlass, fit: [1, 1] });
  }
  kit.decal('isbSign', [20.4, floor + 4.8, -18.88], [0, 0, -1], 6.4, 0.68);
  // North wing south-facing flank into courtyard/plaza (x = 8.4..29.5, facing -X? Actually x=15.4..-18.8 faces -X at x=15.4).
  for (const wy of [floor + 6.4, floor + 11.4, floor + 16.4]) {
    kit.wall(15.35, -18.4, 15.35, -15.6, wy, wy + 3.0, { ...darkGlass, fit: [1, 1] });
  }

  // 2. South 4-story Red-Brick Wing (projects closer to North Pleasant St at z = -27.9).
  kit.box([-47.1, footing, -27.9], [4.3, wingTop, 2.0], brick, { top: roofMat });
  // West facade (-Z = -27.95) & North-west facade (+X = 4.35) punched lab windows.
  for (let i = 0; i < 6; i++) {
    const x = -44.0 + i * 7.8;
    for (const wy of [floor + 1.4, floor + 6.4, floor + 11.4, floor + 16.4]) {
      kit.wall(x + 2.8, -27.96, x, -27.96, wy, wy + 3.0, { ...darkGlass, fit: [2, 1] });
    }
  }
  for (let i = 0; i < 4; i++) {
    const z = -25.0 + i * 5.8;
    for (const wy of [floor + 1.4, floor + 6.4, floor + 11.4, floor + 16.4]) {
      kit.wall(4.36, z + 2.2, 4.36, z, wy, wy + 3.0, { ...darkGlass, fit: [1, 1] });
    }
  }

  // 3. Central 4-story Glass Atrium Seam + Hanging Taupe Box + White Steel Trellis (photos 01, 02, 03).
  kit.box([4.3, footing, -21.8], [12.8, wingTop + 0.8, 3.8], glass, { top: roofMat });
  // Vertical mullions on the atrium west curtain wall.
  for (let x = 4.8; x <= 12.2; x += 2.4) {
    kit.box([x - 0.06, floor, -21.92], [x + 0.06, wingTop + 0.8, -21.75], darkMullion);
  }
  // White steel vertical trellis columns & cross-bars projecting at the SW edge of the atrium (photo 02).
  for (const tx of [4.5, 5.6]) {
    kit.box([tx - 0.1, footing, -22.55], [tx + 0.1, wingTop + 2.6, -22.35], whiteSteel);
  }
  for (let y = floor + 2.5; y <= wingTop + 1.5; y += 3.2) {
    kit.box([4.45, y - 0.08, -22.5], [5.65, y + 0.08, -21.85], whiteSteel);
  }
  // Cantilevered taupe ribbed-metal mezzanine box overhanging the main atrium doors (photos 01 & 02).
  kit.box([8.4, floor + 3.8, -22.8], [15.5, floor + 12.6, -16.6], taupePanel, { top: roofMat });
  kit.wall(13.2, -22.85, 10.6, -22.85, floor + 5.2, floor + 11.2, { ...darkGlass, fit: [1, 1] });
  const entryFloor = site.ground(7.2, -21.88);
  kit.decal('door', [7.2, entryFloor + 1.5, -21.88], [0, 0, -1], 2.8, 3.0);

  // 4. Stepped Silver-Grey Ribbed Mechanical Penthouses atop North and South wings.
  kit.box([14.5, wingTop, -14.5], [31.5, pentTop, 28.0], silverPenthouse, { top: roofMat });
  kit.box([-28.0, wingTop, -22.5], [1.5, pentTop - 0.8, -4.0], silverPenthouse, { top: roofMat });
};

export default build;
