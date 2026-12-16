import { groundRange, ringArea, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

const brick: Paint = { surface: 'terracottaBrick', color: 0xd8927c };
const limestone: Paint = { surface: 'buffLimestone', color: 0xe3dac8 };
const glass: Paint = { surface: 'curtain', color: 0x355061 };
const lobbyGlass: Paint = { surface: 'warmGlass', color: 0x2f4656, glow: -0.2 };
const silver: Paint = { surface: 'metalRoof', color: 0xd0d5da };
const louver: Paint = { surface: 'metalRoof', color: 0x8f969e };
const roofMat: Paint = { surface: 'concrete', color: 0xc2c6ca };
const stackMat: Paint = { surface: 'metalRoof', color: 0xbcc1c7 };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/217243843']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 4));
  const floor = terrain.max;
  const eastDoorG = site.ground(27.4, 41.3);
  const westDoorG = site.ground(-26.9, -5.0);
  const footing = terrain.min - 1.2;

  const plinthTop = floor + 4.8;
  const brickTop = floor + 22.0;
  const pentTop = floor + 28.8;

  // 1. Continuous Ground Limestone Plinth + Warm Terracotta Brick Shell
  kit.prism([outer], footing, plinthTop, limestone);
  kit.prism([outer], plinthTop, brickTop, brick, { top: roofMat });
  const ccw = ringArea(outer) < 0;

  // 2. East (+X, Stockbridge Rd Street View!) Curved Glazed Wings + Vertical Finned Entry Atrium
  const northEastArc: [number, number][] = [
    [14.9, -66.0], [12.9, -59.8], [10.9, -52.2], [9.3, -44.4], [8.6, -38.5], [8.1, -32.9], [8.0, -26.2], [8.9, -14.0],
  ];
  for (let i = 0; i < northEastArc.length - 1; i++) {
    const [ax, az] = northEastArc[i]!;
    const [bx, bz] = northEastArc[i + 1]!;
    kit.wall(bx + 0.14, bz, ax + 0.14, az, floor + 0.8, plinthTop - 0.5, { ...lobbyGlass, fit: [2, 1] });
    for (const wy of [plinthTop + 1.0, plinthTop + 6.4, plinthTop + 11.8]) {
      kit.wall(bx + 0.14, bz, ax + 0.14, az, wy, wy + 3.1, { ...glass, fit: [2, 1] });
    }
  }
  const southEastArc: [number, number][] = [
    [19.1, 12.6], [20.8, 17.9], [23.0, 24.4], [24.5, 29.7], [26.4, 36.5], [28.5, 46.2], [29.9, 54.6], [31.1, 64.4],
  ];
  for (let i = 0; i < southEastArc.length - 1; i++) {
    const [ax, az] = southEastArc[i]!;
    const [bx, bz] = southEastArc[i + 1]!;
    kit.wall(bx + 0.14, bz, ax + 0.14, az, eastDoorG + 0.4, plinthTop - 0.4, { ...lobbyGlass, fit: [2, 1] });
    for (const wy of [plinthTop + 1.0, plinthTop + 6.4, plinthTop + 11.8]) {
      kit.wall(bx + 0.14, bz, ax + 0.14, az, wy, wy + 3.1, { ...glass, fit: [3, 1] });
    }
  }
  // Signature East Vertical Glazed Entry Atrium + Prominent Bright Architectural Metal Fins (z = -5.5..6.8)
  // Narrower entry slot framed cleanly on both sides by warm terracotta brick wings (matching Stockbridge Rd view).
  const ax0 = 13.8, az0 = -5.5, ax1 = 17.6, az1 = 6.8;
  const adx = ax1 - ax0, adz = az1 - az0, alen = Math.hypot(adx, adz);
  const anx = adz / alen, anz = -adx / alen; // outward (+X, -Z) normal perpendicular to atrium face
  kit.wall(ax1 + anx * 0.25, az1 + anz * 0.25, ax0 + anx * 0.25, az0 + anz * 0.25, floor + 0.2, brickTop + 1.4, { ...glass, fit: [5, 4] });
  for (let i = 0; i <= 7; i++) {
    const t = i / 7;
    const fx = ax0 + adx * t + anx * 0.52, fz = az0 + adz * t + anz * 0.52;
    kit.box([fx - 0.14, floor + 0.2, fz - 0.14], [fx + 0.14, brickTop + 1.5, fz + 0.14], silver);
  }
  // Projecting East Atrium Entrance Canopy + Transparent Ground Entry Doors + Brick Pier Reveal
  kit.box([14.2, floor + 3.85, -5.2], [19.6, floor + 4.35, 6.5], silver, { skip: [] });
  kit.decal('door', [15.8 + anx * 0.35, floor + 1.45, 0.8 + anz * 0.35], [anx, 0, anz], 2.8, 2.8);
  // Warm brick framing wings right outside the atrium edges matching Stockbridge Rd massing.
  kit.box([16.8, plinthTop, 6.8], [21.6, brickTop + 0.8, 16.5], brick, { top: roofMat });
  kit.wall(21.66, 15.0, 21.66, 8.2, floor + 0.8, plinthTop - 0.5, { ...lobbyGlass, fit: [2, 1] });
  for (const wy of [plinthTop + 1.0, plinthTop + 6.4, plinthTop + 11.8]) {
    kit.wall(21.66, 15.0, 21.66, 8.2, wy, wy + 3.1, { ...glass, fit: [2, 1] });
  }
  kit.box([10.5, floor + 0.4, -14.5], [14.2, brickTop - 3.6, -5.5], brick, { top: roofMat });
  kit.wall(14.26, -6.5, 14.26, -13.5, floor + 0.8, plinthTop - 0.5, { ...lobbyGlass, fit: [2, 1] });
  for (const wy of [plinthTop + 1.0, plinthTop + 6.4]) {
    kit.wall(14.26, -6.5, 14.26, -13.5, wy, wy + 3.1, { ...glass, fit: [2, 1] });
  }
  kit.box([24.2, eastDoorG + 3.7, 38.2], [29.4, eastDoorG + 4.2, 44.5], silver, { skip: [] });
  kit.decal('door', [27.4, eastDoorG + 1.45, 41.3], [0.96, 0, -0.26], 2.8, 2.8);

  // 3. West (-X) Curved Curtain Walls + Central Glass Atrium Cube
  const northWestArc: [number, number][] = [
    [-22.7, -62.4], [-24.7, -53.3], [-25.8, -45.4], [-26.7, -36.6],
    [-26.9, -29.2], [-27.0, -22.8], [-26.6, -16.4], [-25.7, -10.5],
  ];
  for (let i = 0; i < northWestArc.length - 1; i++) {
    const [ax, az] = northWestArc[i]!;
    const [bx, bz] = northWestArc[i + 1]!;
    kit.wall(ax - 0.12, az, bx - 0.12, bz, floor + 0.7, plinthTop - 0.5, { ...lobbyGlass, fit: [3, 1] });
    kit.poly([
      [ax - 0.1, plinthTop - 0.2, az], [bx - 0.1, plinthTop - 0.2, bz],
      [bx - 1.6, plinthTop - 0.2, bz], [ax - 1.6, plinthTop - 0.2, az],
    ], silver, [0, 1, 0]);
    kit.wall(ax - 0.14, az, bx - 0.14, bz, plinthTop + 0.4, brickTop - 2.6, { ...glass, fit: [4, 3] });
  }
  kit.box([-22.0, footing, -73.0], [-14.2, plinthTop + 9.0, -64.0], glass, { top: roofMat });

  const southWestArc: [number, number][] = [
    [-17.4, 16.1], [-15.3, 21.3], [-13.5, 26.2], [-11.4, 31.4],
    [-9.8, 36.1], [-8.1, 41.8], [-7.0, 47.4], [-5.4, 54.6], [-4.8, 59.2], [-3.6, 66.3],
  ];
  for (let i = 0; i < southWestArc.length - 1; i++) {
    const [ax, az] = southWestArc[i]!;
    const [bx, bz] = southWestArc[i + 1]!;
    kit.wall(ax - 0.12, az, bx - 0.12, bz, floor + 0.7, plinthTop - 0.5, { ...lobbyGlass, fit: [3, 1] });
    kit.poly([
      [ax - 0.1, plinthTop - 0.2, az], [bx - 0.1, plinthTop - 0.2, bz],
      [bx - 1.6, plinthTop - 0.2, bz], [ax - 1.6, plinthTop - 0.2, az],
    ], silver, [0, 1, 0]);
    kit.wall(ax - 0.14, az, bx - 0.14, bz, plinthTop + 0.4, brickTop - 2.6, { ...glass, fit: [4, 3] });
  }

  kit.box([-26.8, footing, -9.8], [-15.0, plinthTop + 0.4, 5.2], limestone, { top: roofMat });
  kit.wall(-26.86, -8.5, -26.86, -1.5, westDoorG + 0.3, plinthTop - 0.6, { ...lobbyGlass, fit: [3, 1] });
  kit.decal('door', [-26.9, westDoorG + 1.5, -5.0], [-1, 0, 0], 2.6, 2.9);
  kit.box([-27.8, floor + 7.2, -9.6], [-16.5, brickTop + 1.4, 1.4], glass, { top: roofMat, skip: [] });
  kit.box([-27.9, floor + 7.1, -9.7], [-16.4, floor + 7.8, 1.5], silver, { skip: [] });
  kit.box([-20.5, footing, 4.5], [-2.5, pentTop + 1.4, 16.2], brick, { top: roofMat });
  if (ccw) {
    // End wall accent strip at Stockbridge north gable.
    kit.wall(4.8, -79.05, 14.5, -74.0, plinthTop + 1.4, brickTop - 2.2, { ...glass, fit: [3, 3] });
  }

  // 4. Rooftop Louvered Mechanical Penthouses + Exhaust Stacks
  const northPent: Ring = [[-19.5, -67.0], [5.5, -67.0], [3.5, -11.0], [-19.5, -11.0]];
  const southPent: Ring = [[-10.0, 15.0], [16.5, 15.0], [22.0, 68.0], [1.5, 68.0]];
  kit.prism([northPent], brickTop, pentTop, louver, { top: roofMat });
  kit.prism([southPent], brickTop, pentTop + 0.8, louver, { top: roofMat });
  kit.box([-16.0, brickTop, -75.0], [6.0, pentTop + 1.2, -66.0], brick, { top: roofMat });
  kit.box([2.0, brickTop, 67.0], [25.0, pentTop + 0.6, 76.0], brick, { top: roofMat });
  for (const [sx, sz] of [[-11, -64], [-7, -64], [-3, -64], [-11, -60], [-7, -60],
    [-14, 10], [-10, 10], [-14, 14], [-10, 14]] as const) {
    kit.box([sx - 0.65, pentTop, sz - 0.65], [sx + 0.65, pentTop + 3.4, sz + 0.65], stackMat);
  }
};

export default build;
