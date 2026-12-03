import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

const brick: Paint = { surface: 'terracottaBrick', color: 0xbf634b };
const limestone: Paint = { surface: 'buffLimestone', color: 0xddd1ba };
const glass: Paint = { surface: 'curtain', color: 0x7698a8 };
const silver: Paint = { surface: 'concrete', color: 0xcfd4d9 };
const louver: Paint = { surface: 'metalRoof', color: 0x8f969e };
const roofMat: Paint = { surface: 'concrete', color: 0xc2c6ca };
const stackMat: Paint = { surface: 'metalRoof', color: 0xbcc1c7 };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/217243843']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 4));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  const plinthTop = floor + 4.8;
  const brickTop = floor + 22.0;
  const pentTop = floor + 28.8;

  // 1. Continuous Ground-Level Limestone Plinth + Main Curved Brick Shell
  kit.prism([outer], footing, plinthTop, limestone);
  kit.prism([outer], plinthTop, brickTop, brick, { top: roofMat });

  // 2. North Wing West Curved Curtain Wall (z = -62 .. -12)
  const northWestArc: [number, number][] = [
    [-22.7, -62.4], [-24.7, -53.3], [-25.8, -45.4], [-26.7, -36.6],
    [-26.9, -29.2], [-27.0, -22.8], [-26.6, -16.4], [-25.7, -10.5],
  ];
  for (let i = 0; i < northWestArc.length - 1; i++) {
    const [ax, az] = northWestArc[i]!;
    const [bx, bz] = northWestArc[i + 1]!;
    // Ground floor continuous lab windows + thin awning ledge.
    kit.wall(ax - 0.12, az, bx - 0.12, bz, floor + 0.7, plinthTop - 0.5, { ...glass, fit: [3, 1] });
    kit.poly([
      [ax - 0.1, plinthTop - 0.2, az], [bx - 0.1, plinthTop - 0.2, bz],
      [bx - 1.6, plinthTop - 0.2, bz], [ax - 1.6, plinthTop - 0.2, az],
    ], silver, [0, 1, 0]);
    // 3-story curved curtain wall framed by top brick parapet.
    kit.wall(ax - 0.14, az, bx - 0.14, bz, plinthTop + 0.4, brickTop - 2.6, { ...glass, fit: [4, 3] });
  }
  // North-west vertical glass stair tower (photo 02 left edge).
  kit.box([-22.0, footing, -73.0], [-14.2, plinthTop + 9.0, -64.0], glass, { top: roofMat });

  // 3. South Wing West Curved Curtain Wall (z = +16 .. +66)
  const southWestArc: [number, number][] = [
    [-17.4, 16.1], [-15.3, 21.3], [-13.5, 26.2], [-11.4, 31.4],
    [-9.8, 36.1], [-8.1, 41.8], [-7.0, 47.4], [-5.4, 54.6], [-4.8, 59.2], [-3.6, 66.3],
  ];
  for (let i = 0; i < southWestArc.length - 1; i++) {
    const [ax, az] = southWestArc[i]!;
    const [bx, bz] = southWestArc[i + 1]!;
    kit.wall(ax - 0.12, az, bx - 0.12, bz, floor + 0.7, plinthTop - 0.5, { ...glass, fit: [3, 1] });
    kit.poly([
      [ax - 0.1, plinthTop - 0.2, az], [bx - 0.1, plinthTop - 0.2, bz],
      [bx - 1.6, plinthTop - 0.2, bz], [ax - 1.6, plinthTop - 0.2, az],
    ], silver, [0, 1, 0]);
    kit.wall(ax - 0.14, az, bx - 0.14, bz, plinthTop + 0.4, brickTop - 2.6, { ...glass, fit: [4, 3] });
  }

  // 4. Central Bend Entrance Porch & Cantilevered Glass Atrium Box (photos 02 & 03)
  kit.box([-26.8, footing, -9.8], [-15.0, plinthTop + 0.4, 5.2], limestone, { top: roofMat });
  kit.wall(-26.86, -8.5, -26.86, -1.5, floor + 0.3, plinthTop - 0.6, { ...glass, fit: [3, 1] });
  kit.decal('door', [-26.9, floor + 1.5, -5.0], [-1, 0, 0], 2.6, 2.9);
  // Projecting 3-story glass atrium cube hovering above the limestone entrance roof.
  kit.box([-27.8, floor + 7.2, -9.6], [-16.5, brickTop + 1.4, 1.4], glass, { top: roofMat, skip: [] });
  kit.box([-27.9, floor + 7.1, -9.7], [-16.4, floor + 7.8, 1.5], silver, { skip: [] });
  // Tall brick core tower immediately south of the central glass atrium (photo 01 & 03).
  kit.box([-20.5, footing, 4.5], [-2.5, pentTop + 1.4, 16.2], brick, { top: roofMat });

  // 5. Continuous Set-Back Grey Louvered Mechanical Penthouses + Exhaust Stacks (photo 01 & 02)
  const northPent: Ring = [
    [-19.5, -67.0], [5.5, -67.0], [3.5, -11.0], [-19.5, -11.0],
  ];
  const southPent: Ring = [
    [-10.0, 15.0], [16.5, 15.0], [22.0, 68.0], [1.5, 68.0],
  ];
  kit.prism([northPent], brickTop, pentTop, louver, { top: roofMat });
  kit.prism([southPent], brickTop, pentTop + 0.8, louver, { top: roofMat });
  // Brick corner towers flanking the rooftop penthouses.
  kit.box([-16.0, brickTop, -75.0], [6.0, pentTop + 1.2, -66.0], brick, { top: roofMat });
  kit.box([2.0, brickTop, 67.0], [25.0, pentTop + 0.6, 76.0], brick, { top: roofMat });
  // Lab fume exhaust stack clusters atop the north & center-south roof corners.
  for (const [sx, sz] of [[-11, -64], [-7, -64], [-3, -64], [-11, -60], [-7, -60],
    [-14, 10], [-10, 10], [-14, 14], [-10, 14]] as const) {
    kit.box([sx - 0.65, pentTop, sz - 0.65], [sx + 0.65, pentTop + 3.4, sz + 0.65], stackMat);
  }
};

export default build;
