import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

const buffConcrete: Paint = { surface: 'concrete', color: 0xd9cdb3 };
const weatheredConcrete: Paint = { surface: 'concrete', color: 0xbab09a };
const darkGlass: Paint = { surface: 'curtain', color: 0x45535e };
const brickWalk: Paint = { surface: 'pavers', color: 0xa65848 };
const roofMat: Paint = { surface: 'concrete', color: 0xc2bcb0 };

const build: LandmarkBuilder = (kit, site) => {
  const poly = site.footprints['relation/9408496']!.polygon;
  const outer = poly[0]!;
  const hole1 = poly[1]!;
  const hole2 = poly[2]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 3));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  // Ground-level recessed plinth inside the stepped upper overhangs.
  kit.prism([
    [
      [40.2, -23.5], [-42.8, -23.5], [-42.8, -10.2], [-40.2, -10.2],
      [-40.2, 10.2], [-42.8, 10.2], [-42.8, 23.5], [40.2, 23.5],
      [40.2, 10.2], [37.7, 10.2], [37.7, -10.2], [40.2, -10.2],
    ],
    hole1,
    hole2,
  ], footing, floor + 2.2, weatheredConcrete);

  // Lower cantilevered concrete tier (y = floor + 1.4 .. floor + 5.65) + parapet cap.
  const lowerRing: Ring = [
    [40.8, -26.5], [-43.4, -26.5], [-43.4, -10.2], [-40.4, -10.2],
    [-40.4, 10.2], [-43.2, 10.2], [-43.0, 26.8], [40.8, 26.6],
    [40.8, 10.2], [37.8, 10.2], [37.8, -10.2], [40.8, -10.2],
  ];
  kit.prism([lowerRing, hole1, hole2], floor + 1.4, floor + 5.65, buffConcrete);
  kit.prism([lowerRing, hole1, hole2], floor + 5.65, floor + 5.95, weatheredConcrete, { top: roofMat });

  // Upper stepped-back concrete tier (y = floor + 5.95 .. floor + 9.8) + weathered top fascia.
  const upperRing: Ring = [
    [40.4, -23.4], [-42.8, -23.4], [-42.8, -10.2], [-40.2, -10.2],
    [-40.2, 10.2], [-42.8, 10.2], [-42.6, 23.4], [40.4, 23.4],
    [40.4, 10.2], [37.7, 10.2], [37.7, -10.2], [40.4, -10.2],
  ];
  kit.prism([upperRing, hole1, hole2], floor + 5.95, floor + 9.8, buffConcrete);
  kit.prism([upperRing, hole1, hole2], floor + 9.8, floor + 11.4, weatheredConcrete, { top: roofMat });

  // Deep vertical concrete sun-fins & recessed glazing along East (+Z) and West (-Z) flanks.
  for (const side of [-1, 1] as const) {
    const lowerZ = side < 0 ? -26.6 : 26.8;
    const upperZ = side < 0 ? -23.5 : 23.5;
    // Recessed ribbon glazing behind the sun-fins on both tiers.
    kit.wall(side < 0 ? 37.5 : -39.5, lowerZ - side * 0.65, side < 0 ? -39.5 : 37.5, lowerZ - side * 0.65,
      floor + 2.0, floor + 5.4, darkGlass);
    kit.wall(side < 0 ? 37.5 : -39.5, upperZ - side * 0.65, side < 0 ? -39.5 : 37.5, upperZ - side * 0.65,
      floor + 6.4, floor + 9.6, darkGlass);
    for (let x = -39.0; x <= 37.0; x += 3.8) {
      kit.box(
        [x - 0.14, floor + 1.6, Math.min(lowerZ, lowerZ - side * 1.15)],
        [x + 0.14, floor + 5.65, Math.max(lowerZ, lowerZ - side * 1.15)],
        buffConcrete,
      );
      kit.box(
        [x - 0.14, floor + 6.0, Math.min(upperZ, upperZ - side * 1.15)],
        [x + 0.14, floor + 9.8, Math.max(upperZ, upperZ - side * 1.15)],
        buffConcrete,
      );
    }
  }

  // North (+X) and South (-X) recessed center facades with horizontal window bands + vertical mullions.
  for (const [faceX, dir] of [[-40.4, -1], [37.8, 1]] as const) {
    const zMin = -10.1, zMax = 10.1;
    // Recessed horizontal ribbon windows on lower & upper floors.
    kit.wall(faceX + dir * 0.04, dir > 0 ? zMax : zMin, faceX + dir * 0.04, dir > 0 ? zMin : zMax,
      floor + 2.3, floor + 4.7, { surface: 'slit', fit: [10, 1] });
    kit.wall(faceX + dir * 0.04, dir > 0 ? zMax : zMin, faceX + dir * 0.04, dir > 0 ? zMin : zMax,
      floor + 6.4, floor + 9.1, { surface: 'slit', fit: [10, 1] });
    for (let z = -9.6; z <= 9.6; z += 1.92) {
      kit.box(
        [Math.min(faceX, faceX + dir * 0.48), floor + 2.2, z - 0.09],
        [Math.max(faceX, faceX + dir * 0.48), floor + 9.2, z + 0.09],
        buffConcrete,
      );
    }
    // Continuous spandrel band separating lower and upper window strips.
    kit.box(
      [Math.min(faceX, faceX + dir * 0.52), floor + 4.7, zMin],
      [Math.max(faceX, faceX + dir * 0.52), floor + 6.4, zMax],
      buffConcrete,
    );
  }

  // Projecting vertical concrete stair towers (south-west and north-east corners of recessed bays).
  kit.box([-46.5, footing, -13.4], [-43.3, floor + 13.6, -10.1], buffConcrete, { top: weatheredConcrete });
  kit.box([40.8, footing, 10.2], [44.2, floor + 13.6, 13.6], buffConcrete, { top: weatheredConcrete });

  // South sloped brick entry bridge & concrete parapet rails leading from lawn into south lobby.
  const bridgeZ0 = 3.2, bridgeZ1 = 8.4;
  const bx0 = -54.0, bx1 = -40.4;
  const lowY = Math.min(site.ground(bx0, bridgeZ0), site.ground(bx0, bridgeZ1)) - 0.1;
  const highY = floor + 2.2;
  // Sloped bridge deck and side walls down to footing.
  kit.poly([[bx0, lowY, bridgeZ0], [bx1, highY, bridgeZ0], [bx1, highY, bridgeZ1], [bx0, lowY, bridgeZ1]], brickWalk, [0, 1, 0]);
  for (const [z, dir] of [[bridgeZ0, -1], [bridgeZ1, 1]] as const) {
    kit.poly([[bx0, footing, z], [bx1, footing, z], [bx1, highY + 1.0, z], [bx0, lowY + 1.0, z]], buffConcrete, [0, 0, dir]);
    kit.poly([[bx0, lowY, z - dir * 0.35], [bx1, highY, z - dir * 0.35], [bx1, highY + 1.0, z - dir * 0.35], [bx0, lowY + 1.0, z - dir * 0.35]], buffConcrete, [0, 0, -dir]);
    kit.poly([[bx0, lowY + 1.0, z], [bx1, highY + 1.0, z], [bx1, highY + 1.0, z - dir * 0.35], [bx0, lowY + 1.0, z - dir * 0.35]], weatheredConcrete, [0, 1, 0]);
  }
  kit.decal('door', [-40.45, floor + 3.4, 5.8], [-1, 0, 0], 3.4, 2.5);

  // Central rooftop mechanical penthouse.
  kit.box([-16, floor + 11.4, -18], [16, floor + 14.4, -11], weatheredConcrete, { top: roofMat });
};

export default build;
