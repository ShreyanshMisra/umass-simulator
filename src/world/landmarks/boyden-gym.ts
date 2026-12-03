import { groundRange, samplePoints, type LandmarkBuilder, type Paint } from './kit';

const brick: Paint = { surface: 'terracottaBrick', color: 0xb85c48 };
const concrete: Paint = { surface: 'concrete', color: 0xd8d3c8 };
const metalSiding: Paint = { surface: 'metalRoof', color: 0xd0d4d8 };
const clerestory: Paint = { surface: 'plain', color: 0xe6dec2, glow: -0.22 };
const glass: Paint = { surface: 'warmGlass', color: 0x627c8c };
const roofMat: Paint = { surface: 'metalRoof', color: 0xc2c6ca };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/130730304']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 4));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  const lowerTop = floor + 13.4;
  const clereTop = floor + 18.8;
  const roofTop = floor + 19.7;

  // 1. Main Gymnasium Volume (x = -32.4..32.5, z = -35.8..36.3)
  kit.box([-32.4, footing, -35.8], [32.5, floor + 2.2, 36.3], brick);
  kit.box([-32.4, floor + 2.2, -35.8], [32.5, lowerTop, 36.3], metalSiding);
  kit.box([-32.4, lowerTop, -35.8], [32.5, clereTop, 36.3], clerestory);
  // Overhanging concrete roof slab (keep bottom soffit solid).
  kit.box([-33.3, clereTop, -36.8], [33.4, roofTop, 37.2], concrete, { top: roofMat, skip: [] });

  // Rhythmic structural concrete piers along East (+X), West (-X), North (-Z), and South (+Z) walls.
  for (let z = -35.5; z <= 35.5; z += 7.1) {
    kit.box([32.3, footing, z - 0.35], [33.0, clereTop, z + 0.35], concrete);
    kit.box([-33.0, footing, z - 0.35], [-32.3, clereTop, z + 0.35], concrete);
  }
  for (let x = -32.0; x <= 32.0; x += 8.0) {
    kit.box([x - 0.35, footing, -36.3], [x + 0.35, clereTop, -35.6], concrete);
    kit.box([x - 0.35, footing, 36.1], [x + 0.35, clereTop, 36.8], concrete);
  }

  // Horizontal mid-wall window ribbons on East and West faces.
  for (const [fx, dir] of [[32.56, 1], [-32.46, -1]] as const) {
    kit.wall(fx, dir > 0 ? 33 : -33, fx, dir > 0 ? 7 : -7, floor + 6.4, floor + 9.2, { ...glass, fit: [10, 1] });
    kit.wall(fx, dir > 0 ? -7 : 7, fx, dir > 0 ? -33 : 33, floor + 6.4, floor + 9.2, { ...glass, fit: [10, 1] });
  }

  // 2. Four Projecting Corner Towers (red brick corner piers + ribbed metal siding + glass).
  const corners: [number, number, number, number, number][] = [
    [15.9, -42.7, 27.3, -35.7, -1],
    [-27.3, -42.5, -16.8, -35.5, -1],
    [16.2, 36.3, 26.0, 43.3, 1],
    [-27.4, 36.3, -17.5, 43.1, 1],
  ];
  for (const [x0, z0, x1, z1, zDir] of corners) {
    kit.solidBox(x0, z0, x1, z1);
    kit.box([x0, footing, z0], [x1, floor + 4.0, z1], brick);
    kit.box([x0, floor + 4.0, z0], [x1, clereTop - 1.2, z1], metalSiding, { top: roofMat });
    // Brick vertical corner pilasters (step proud of metalSiding by 0.04m to prevent z-fighting).
    kit.box([x0 - 0.15, footing, z0 - 0.04], [x0 + 1.0, clereTop - 1.2, z1 + 0.04], brick);
    kit.box([x1 - 1.0, footing, z0 - 0.04], [x1 + 0.15, clereTop - 1.2, z1 + 0.04], brick);
    const faceZ = zDir > 0 ? z1 + 0.06 : z0 - 0.06;
    kit.wall(zDir > 0 ? x0 + 1.4 : x1 - 1.4, faceZ, zDir > 0 ? x1 - 1.4 : x0 + 1.4, faceZ,
      floor + 7.5, floor + 15.8, { ...glass, fit: [3, 2] });
    kit.decal('door', [(x0 + x1) / 2, floor + 2.0, faceZ], [0, 0, zDir], 3.4, 2.8);
    // Concrete entry steps at each tower entrance.
    kit.box([x0 + 1.2, footing, zDir > 0 ? z1 : z0 - 2.4], [x1 - 1.2, floor + 0.7, zDir > 0 ? z1 + 2.4 : z0], concrete);
  }

  // 3. Central Projecting East (Commonwealth Ave) & West Entry Lobbies
  kit.box([32.5, footing, -5.8], [38.0, floor + 4.4, 5.8], brick);
  kit.solidBox(32.5, -5.8, 38.0, 5.8);
  kit.box([32.5, floor + 4.4, -5.8], [38.0, lowerTop + 1.2, 5.8], metalSiding, { top: roofMat });
  kit.wall(38.06, 4.8, 38.06, -4.8, floor + 5.2, floor + 12.6, { ...glass, fit: [3, 2] });
  kit.decal('door', [38.08, floor + 2.0, 0], [1, 0, 0], 4.2, 2.9);
  kit.box([38.0, footing, -4.6], [40.8, floor + 0.7, 4.6], concrete);

  kit.box([-35.1, footing, -4.7], [-32.4, lowerTop, 6.2], metalSiding, { top: roofMat });
  kit.decal('door', [-35.16, floor + 1.8, 0.7], [-1, 0, 0], 3.4, 2.8);
};

export default build;
