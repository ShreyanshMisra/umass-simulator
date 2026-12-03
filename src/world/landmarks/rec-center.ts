import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

const brick: Paint = { surface: 'terracottaBrick', color: 0xbf634b };
const silver: Paint = { surface: 'concrete', color: 0xd4d8dc };
const glass: Paint = { surface: 'curtain', color: 0x7394a6 };
const warmGlass: Paint = { surface: 'warmGlass', color: 0x728f9e, glow: -0.2 };
const louver: Paint = { surface: 'ribs', color: 0x7a8086 };
const roofMat: Paint = { surface: 'metalRoof', color: 0xc5c9cd };
const creamPier: Paint = { surface: 'concrete', color: 0xe3ddd0 };
const maroonSign: Paint = { surface: 'plain', color: 0x881c1c };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/147156712']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 3));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  const groundTop = floor + 4.4;
  const midTop = floor + 13.8;
  const brickTop = floor + 16.0;
  const roofTop = floor + 19.2;

  // 1. Main Brick Gymnasium Core + Clerestory & Cantilevered Silver Overhang Roof
  kit.box([-32.6, footing, -24.5], [42.0, brickTop, 25.5], brick, { top: roofMat });
  // Louvered clerestory ribbon under the overhanging roof.
  kit.box([-31.8, brickTop, -23.6], [41.2, roofTop - 0.6, 24.6], louver);
  // Deep cantilevered silver roof canopy (include bottom soffit so it isn't transparent from below).
  kit.box([-34.2, roofTop - 0.6, -26.4], [43.6, roofTop + 0.25, 27.2], silver, { top: roofMat, skip: [] });

  // 2. Curved South Glass Fitness Bulge (x = -45.0..-32.6, z = -21.4..24.0)
  const curvePts: [number, number][] = [
    [-32.6, -21.6], [-35.1, -21.4], [-38.8, -16.2], [-41.9, -9.6],
    [-44.0, -3.2], [-45.0, 3.7], [-44.7, 11.5], [-43.3, 18.3],
    [-41.4, 24.0], [-39.4, 28.7], [-32.6, 28.6],
  ];
  const curveRing: Ring = [...curvePts, [-32.6, 25.5], [-32.6, -24.5]];
  // Red brick curved ground floor base.
  kit.prism([curveRing], footing, groundTop, brick);
  kit.wall(-44.8, 10.0, -45.05, 3.0, floor + 0.4, groundTop - 0.6, warmGlass);
  kit.decal('door', [-44.95, floor + 1.5, 5.2], [-1, 0, 0], 2.4, 2.8);
  // Upper 2 stories of continuous curved curtain-wall glass.
  kit.prism([curveRing], groundTop, midTop, warmGlass, { top: roofMat });
  // 3 projecting silver aluminum horizontal sunshade bands wrapping the curved glass.
  const ledgeOuter: Ring = curvePts.map(([x, z]) => [x - 0.75, z + (z > 0 ? 0.35 : -0.35)]);
  const ledgeRing: Ring = [...ledgeOuter, [-32.5, 25.5], [-32.5, -24.5]];
  for (const ly of [groundTop - 0.2, groundTop + 4.4, midTop - 0.2]) {
    kit.prism([ledgeRing], ly, ly + 0.42, silver, { top: silver, bottom: silver });
  }
  // Stepped secondary clerestory & silver roof over the curved south wing.
  kit.box([-41.5, midTop, -17.0], [-32.5, midTop + 2.4, 18.0], louver);
  kit.box([-42.6, midTop + 2.4, -18.2], [-32.5, midTop + 3.0, 19.2], silver, { top: roofMat, skip: [] });

  // 3. West University Dr Egg-Crate Glass Box & Concrete Colonnade (x = -21.1..19.2, z = -28.2..-24.5)
  // Recessed ground floor glass wall + round/square concrete piers.
  kit.wall(18.5, -24.55, -20.5, -24.55, floor + 0.2, groundTop - 0.2, warmGlass);
  for (let x = -19.5; x <= 18.5; x += 6.2) {
    kit.box([x - 0.35, footing, -27.4], [x + 0.35, groundTop, -26.7], creamPier);
  }
  // Projecting upper 2-story glass box with deep silver egg-crate sunshade fins.
  kit.box([-21.1, groundTop, -28.0], [19.2, midTop, -24.5], warmGlass, { top: roofMat });
  for (const hy of [groundTop - 0.15, groundTop + 3.1, groundTop + 6.3, midTop - 0.2]) {
    kit.box([-21.4, hy, -28.5], [19.5, hy + 0.28, -24.5], silver);
  }
  for (let x = -21.0; x <= 19.0; x += 3.33) {
    kit.box([x - 0.12, groundTop, -28.5], [x + 0.12, midTop, -27.9], silver);
  }

  // 4. North-West Glazed Entry Atrium (x = 19.2..28.3, z = -28.1..-24.5, photo 02)
  kit.box([19.2, footing, -28.1], [28.3, brickTop, -24.5], glass, { top: roofMat });
  for (const cy of [floor + 4.3, floor + 9.4, floor + 14.5]) {
    kit.box([19.0, cy, -29.1], [28.5, cy + 0.35, -27.8], silver);
  }
  kit.decal('door', [23.8, floor + 1.5, -28.15], [0, 0, -1], 3.4, 2.9);

  // Brick north-west & east facade windows.
  for (const wy of [floor + 5.2, floor + 10.6]) {
    kit.wall(42.06, -15.0, 42.06, -4.0, wy, wy + 3.2, { ...glass, fit: [4, 1] });
    kit.wall(-20.0, 25.56, 24.0, 25.56, wy, wy + 3.2, { ...glass, fit: [14, 1] });
  }

  // Maroon Recreation Center monument sign near the north-west entrance plaza (photo 05).
  kit.box([30.5, footing, -31.8], [31.1, floor + 2.2, -28.0], maroonSign);
  kit.decal('recCenterSign', [30.46, floor + 1.45, -29.9], [-1, 0, 0], 3.4, 0.48);
};

export default build;
