import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

const brick: Paint = { surface: 'terracottaBrick', color: 0xdfa896 };
const brickDark: Paint = { surface: 'terracottaBrick', color: 0xcb927f };
const glass: Paint = { surface: 'curtain', color: 0x385060 };
const darkGlass: Paint = { surface: 'warmGlass', color: 0x2d414f, glow: -0.2 };
const taupePanel: Paint = { surface: 'clapboard', color: 0xaba39a };
const silverPenthouse: Paint = { surface: 'metalRoof', color: 0xb4bac2 };
const whiteSteel: Paint = { surface: 'plain', color: 0xdcdfe3 };
const darkMullion: Paint = { surface: 'plain', color: 0x2e343a };
const roofMat: Paint = { surface: 'concrete', color: 0xbec2c6 };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/217244017']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 3));
  const floor = terrain.max;
  const entryFloor = site.ground(7.2, -21.88);
  const footing = terrain.min - 1.2;

  const wingTop = floor + 21.2;
  const pentTop = floor + 25.8;

  // 1. North 4-story Muted Brick Lab Wing (angled east extension + west block).
  const northWing: Ring = [
    [15.4, -18.8], [29.5, -18.8], [29.6, 1.3], [37.9, 6.0],
    [37.7, 24.6], [38.7, 37.6], [38.7, 47.2], [24.6, 47.0],
    [16.9, 44.0], [11.4, 19.1], [8.4, 9.5], [8.4, -16.8],
  ];
  kit.prism([northWing], footing, wingTop, brick, { top: roofMat });
  kit.wall(28.5, -18.86, 16.5, -18.86, floor + 0.8, floor + 3.8, { ...darkGlass, fit: [6, 1] });
  for (const wy of [floor + 6.4, floor + 11.4, floor + 16.4]) {
    kit.wall(29.0, -18.86, 26.0, -18.86, wy, wy + 3.0, { ...darkGlass, fit: [2, 1] });
    kit.wall(24.0, -18.86, 19.8, -18.86, wy, wy + 3.0, { ...darkGlass, fit: [2, 1] });
    kit.wall(18.2, -18.86, 16.0, -18.86, wy, wy + 3.0, { ...darkGlass, fit: [1, 1] });
  }
  kit.decal('isbSign', [20.4, floor + 4.8, -18.88], [0, 0, -1], 6.4, 0.68);
  for (const wy of [floor + 6.4, floor + 11.4, floor + 16.4]) {
    kit.wall(15.35, -18.4, 15.35, -15.6, wy, wy + 3.0, { ...darkGlass, fit: [1, 1] });
  }

  // 2. South 4-story Muted Brick Wing (offset forward to z = -27.9 with asymmetric grouped windows).
  kit.box([-47.1, footing, -27.9], [4.3, wingTop, 2.0], brickDark, { top: roofMat });
  kit.box([-47.2, wingTop - 0.5, -28.0], [4.4, wingTop + 0.1, 2.1], roofMat);
  for (let i = 0; i < 6; i++) {
    const x = -44.2 + i * 7.8;
    const w = i % 2 === 0 ? 3.8 : 2.6;
    for (const wy of [floor + 1.4, floor + 6.4, floor + 11.4, floor + 16.4]) {
      kit.wall(x + w, -27.96, x, -27.96, wy, wy + 3.0, { ...darkGlass, fit: [i % 2 === 0 ? 2 : 1, 1] });
    }
  }
  for (let i = 0; i < 4; i++) {
    const z = -25.0 + i * 5.8;
    for (const wy of [floor + 1.4, floor + 6.4, floor + 11.4, floor + 16.4]) {
      kit.wall(4.36, z + 2.4, 4.36, z, wy, wy + 3.0, { ...darkGlass, fit: [1, 1] });
    }
  }

  // 3. Central 4-Story Glass Atrium + Transparent Ground Lobby + Canopy Overhang
  kit.box([4.3, footing, -21.8], [12.8, wingTop + 0.8, 3.8], glass, { top: roofMat });
  kit.wall(12.6, -21.86, 4.5, -21.86, entryFloor + 0.1, entryFloor + 4.1, { ...darkGlass, fit: [4, 1] });
  for (let x = 4.8; x <= 12.2; x += 2.4) {
    kit.box([x - 0.06, entryFloor, -21.94], [x + 0.06, wingTop + 0.8, -21.75], darkMullion);
  }
  for (const my of [floor + 4.6, floor + 9.2, floor + 14.0, floor + 18.6]) {
    kit.box([4.3, my - 0.08, -21.94], [12.8, my + 0.08, -21.75], darkMullion);
  }
  for (const tx of [4.5, 5.6]) {
    kit.box([tx - 0.1, footing, -22.55], [tx + 0.1, wingTop + 2.6, -22.35], whiteSteel);
  }
  for (let y = floor + 2.5; y <= wingTop + 1.5; y += 3.2) {
    kit.box([4.45, y - 0.08, -22.5], [5.65, y + 0.08, -21.85], whiteSteel);
  }
  // Overhanging ground entrance canopy hood + cantilevered taupe box above atrium doors.
  kit.box([5.2, entryFloor + 3.6, -24.2], [13.4, entryFloor + 4.05, -21.75], darkMullion, { skip: [] });
  kit.box([8.4, floor + 4.3, -22.8], [15.5, floor + 12.6, -16.6], taupePanel, { top: roofMat });
  kit.wall(13.2, -22.85, 10.6, -22.85, floor + 5.2, floor + 11.2, { ...darkGlass, fit: [1, 1] });
  kit.decal('door', [7.2, entryFloor + 1.5, -21.88], [0, 0, -1], 3.0, 3.0);

  // 4. Stepped Silver-Grey Mechanical Penthouses atop North and South wings.
  kit.box([14.5, wingTop, -14.5], [31.5, pentTop, 28.0], silverPenthouse, { top: roofMat });
  kit.box([-28.0, wingTop, -22.5], [1.5, pentTop - 0.8, -4.0], silverPenthouse, { top: roofMat });
};

export default build;
