import { groundRange, samplePoints, type LandmarkBuilder, type Paint } from './kit';

const brick: Paint = { surface: 'oldBrick', color: 0xe8cabf };
const slate: Paint = { surface: 'slate', color: 0x6c6870 };
const glass: Paint = { surface: 'curtain', color: 0x7292a4 };
const steel: Paint = { surface: 'plain', color: 0x2d3238 };
const trim: Paint = { surface: 'buffLimestone', color: 0xd9d0c0 };
const roofMat: Paint = { surface: 'metalRoof', color: 0x8e8c88 };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/147156702']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 4));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  const cageEave = floor + 6.4;
  const cagePeak = floor + 16.8;

  // 1. Main Historic Red-Brick Fieldhouse Hall + Steep Pyramidal Slate Roof
  kit.box([-21.5, footing, -31.7], [34.0, cageEave, 14.3], brick);
  kit.roof({
    x0: -21.5, x1: 34.0, z0: -31.7, z1: 14.3,
    along: 'x', ends: ['hip', 'hip'], eave: cageEave, ridge: cagePeak,
    surface: 'slate', overhang: 0.5,
  });
  // Small rooftop ridge vent cupola at the Cage peak.
  kit.box([2.0, cagePeak - 0.3, -10.5], [10.0, cagePeak + 1.0, -7.0], trim, { top: slate });

  // Vertical brick wall pilasters along the West (-Z) flank (photo 01 left).
  for (let x = -18; x <= 30; x += 8.0) {
    kit.box([x - 0.35, footing, -32.0], [x + 0.35, cageEave, -31.5], brick);
  }

  // 2. South Gabled Brick Pavilion + Central Glass Ridge Atrium + Sloped Glass Canopy (photos 01-03)
  const gableEave = floor + 5.6;
  const gablePeak = floor + 12.6;
  kit.box([-38.3, footing, -30.2], [-21.3, gableEave, 12.5], brick);
  kit.roof({
    x0: -38.3, x1: -21.3, z0: -30.2, z1: 12.5,
    along: 'x', ends: ['gable', null], eave: gableEave, ridge: gablePeak,
    surface: 'slate', gableWall: brick, overhang: 0.2,
  });
  // Flanking stepped brick parapet cheeks on the south facade.
  kit.box([-38.5, footing, -30.2], [-37.8, floor + 7.2, -16.0], brick);
  kit.box([-38.5, footing, -1.5], [-37.8, floor + 7.2, 6.0], brick);

  // Projecting central glazed atrium slot & pitched glass ridge skylight (z = -12.6..-5.2).
  kit.box([-39.2, floor + 3.4, -12.6], [-21.0, gablePeak + 0.4, -5.2], glass, { top: glass });
  kit.roof({
    x0: -39.2, x1: -21.0, z0: -12.6, z1: -5.2,
    along: 'x', ends: ['gable', null], eave: gablePeak + 0.4, ridge: gablePeak + 2.4,
    surface: 'curtain', gableWall: glass, overhang: 0.05,
  });
  // Steel mullions framing the south glass atrium gable.
  for (const z of [-12.6, -8.9, -5.2]) {
    kit.box([-39.3, floor + 3.4, z - 0.08], [-39.1, gablePeak + 0.6, z + 0.08], steel);
  }

  // Wide sloped glass-and-steel entry canopy spanning across the south entrance (photo 02).
  const canZ0 = -21.0, canZ1 = 3.5;
  kit.poly([
    [-41.6, floor + 3.45, canZ0], [-38.3, floor + 5.1, canZ0],
    [-38.3, floor + 5.1, canZ1], [-41.6, floor + 3.45, canZ1],
  ], glass, [-0.5, 1, 0]);
  kit.poly([
    [-41.6, floor + 3.4, canZ0], [-41.6, floor + 3.4, canZ1],
    [-38.3, floor + 5.05, canZ1], [-38.3, floor + 5.05, canZ0],
  ], steel, [0.5, -1, 0]);
  // Canopy steel fascia & support rafters.
  kit.box([-41.7, floor + 3.35, canZ0], [-41.5, floor + 3.65, canZ1], steel, { skip: [] });
  for (let z = canZ0; z <= canZ1; z += 3.5) {
    kit.box([-41.5, floor + 3.4, z - 0.06], [-38.3, floor + 3.5, z + 0.06], steel);
  }
  kit.decal('door', [-38.35, floor + 1.5, -8.9], [-1, 0, 0], 3.8, 2.9);

  // 3. East Low Brick Natatorium / Locker Wing (x = -26..38.6, z = 14.3..36.5)
  kit.box([-26.0, footing, 14.3], [38.6, floor + 7.2, 33.9], brick, { top: roofMat });
  kit.box([-3.0, footing, 33.8], [15.4, floor + 7.2, 36.5], brick, { top: roofMat });
  kit.box([-26.2, floor + 7.0, 14.3], [38.8, floor + 7.4, 34.1], trim, { top: roofMat });
};

export default build;
