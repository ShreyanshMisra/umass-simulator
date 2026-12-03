import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

const limestone: Paint = { surface: 'buffLimestone', color: 0xe6dcc8 };
const glass: Paint = { surface: 'curtain', color: 0x7694a3 };
const darkGlass: Paint = { surface: 'warmGlass', color: 0x5c7785 };
const greenRoof: Paint = { surface: 'foliage', color: 0x8ea85e };
const silverMetal: Paint = { surface: 'concrete', color: 0xd0d5da };
const roofSilver: Paint = { surface: 'metalRoof', color: 0xc9cdd1 };
const darkMullion: Paint = { surface: 'plain', color: 0x4b535b };
const brick: Paint = { surface: 'terracottaBrick', color: 0xb85e4b };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/292876549']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 3));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  const atriumTop = floor + 7.2;
  const terraceTop = floor + 14.5;
  const highTop = floor + 20.6;

  // 1. Ground-floor double-height glazed plinth & brick north-east service core.
  // Recessed slightly under the overhanging limestone bar along the west/south promenade.
  const baseRing: Ring = [
    [-25.5, -27.2], [45.0, -27.2], [45.0, 2.5], [5.0, 2.5],
    [-1.0, 39.0], [-36.8, 36.2],
  ];
  kit.prism([baseRing], footing, atriumTop, glass, { top: silverMetal });
  // East brick & metal service tower on the N. Pleasant St side (x = -10..6, z = 12..39).
  kit.prism([
    [[-12, 16], [5, 16], [1, 39], [-16, 40]],
  ], footing, highTop - 1.4, brick, { top: roofSilver });

  // 2. Cantilevered 2-story buff limestone upper bar wrapping the west & south sides + green roof.
  const upperBar: Ring = [
    [-27.2, -28.9], [46.1, -29.1], [46.1, -9.0], [-14.0, -9.0],
    [-19.5, 40.2], [-38.2, 37.8],
  ];
  kit.prism([upperBar], atriumTop, terraceTop, limestone, { top: greenRoof });
  // Crisp metal parapet rim framing the sedum green roof.
  kit.prism([upperBar], terraceTop, terraceTop + 0.45, silverMetal);

  // West plaza limestone window ribbons (z = -29.15, x = -25..44).
  for (let i = 0; i < 16; i++) {
    const x0 = -24.5 + i * 4.25;
    kit.wall(x0 + 2.7, -29.15, x0, -29.15, atriumTop + 0.9, atriumTop + 3.0, { ...darkGlass, fit: [2, 1] });
    kit.wall(x0 + 2.7, -29.15, x0, -29.15, atriumTop + 4.1, atriumTop + 6.2, { ...darkGlass, fit: [2, 1] });
  }
  // Vertical glass stair slot & projecting grey canopy at the west main entrance (x = -4).
  kit.wall(-1.2, -29.18, -5.2, -29.18, floor, terraceTop, glass);
  kit.box([-6.8, floor + 3.8, -32.2], [-0.4, floor + 4.4, -27.2], silverMetal);

  // South pond-facing glazed corner atrium (photo 03: x = -38..-27, z = 6..37) + overhang windows.
  const southCorner: Ring = [
    [-34.2, 9.9], [-18.5, 9.9], [-22.5, 39.0], [-38.4, 37.6],
  ];
  kit.prism([southCorner], footing, floor + 8.6, glass, { top: silverMetal });
  // Vertical curtain-wall mullions on the west and south glazed promenade.
  for (let x = -25; x <= 44; x += 4.6) {
    kit.box([x - 0.08, floor, -27.45], [x + 0.08, atriumTop, -27.15], darkMullion);
  }
  // North Pleasant St (+Z) entrance canopy & 2-story glazing (photo 02).
  kit.box([-28.5, floor + 3.8, 38.2], [-21.0, floor + 4.45, 43.2], silverMetal);
  kit.decal('door', [-24.8, floor + 1.6, 38.8], [0.15, 0, 1], 2.8, 3.0);
  kit.decal('door', [-3.2, floor + 1.6, -27.25], [0, 0, -1], 2.8, 3.0);

  // 3. Stepped high-bay auditorium & studio block in silver/grey architectural metal (photo 01).
  const highBay: Ring = [
    [-21.0, -10.5], [46.0, -10.5], [46.0, 4.4], [6.6, 4.2],
    [1.8, 33.0], [-20.5, 31.5],
  ];
  kit.prism([highBay], terraceTop - 0.5, highTop, silverMetal, { top: roofSilver });
  // Step-down mechanical/studio wing along the east edge (photo 01 right).
  kit.prism([
    [[5.5, 4.2], [48.8, 1.2], [48.8, -16.7], [46.0, -16.7], [46.0, 4.2]],
  ], footing, terraceTop + 2.8, silverMetal, { top: roofSilver });
  // Rooftop mechanical screen & skylight boxes on the green roof & high bay.
  kit.box([8, highTop, -7], [28, highTop + 1.8, 2], roofSilver);
  kit.box([-14, terraceTop, -23], [-5, terraceTop + 1.5, -17], silverMetal);
};

export default build;
