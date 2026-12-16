import type { LandmarkBuilder, Paint } from './kit';
import { groundRange } from './kit';

/**
 * Curry Hicks Cage — historic red-brick athletic arena featuring the steep
 * gable-fronted Cage hall, flanking brick gym/natatorium wings with limestone
 * copings and pilasters, and the signature west projecting 5-bay glazed pyramid
 * atrium rising over a wide steel-and-glass entrance canopy.
 */

const BRICK: Paint = { surface: 'brick', color: 0xa24d3d };
const BRICK_PILASTER: Paint = { surface: 'brick', color: 0x944334 };
const TRIM: Paint = { surface: 'concrete', color: 0xcec8ba };
const SLATE: Paint = { surface: 'slate', color: 0x5c6066 };
const ROOF_FLAT: Paint = { surface: 'metalRoof', color: 0x8a8c90 };
const GLASS: Paint = { surface: 'curtain', color: 0x263848 };
const STEEL: Paint = { surface: 'metalRoof', color: 0x2f343a };

const build: LandmarkBuilder = (kit, site) => {
  const { min } = groundRange(site.ground, [[-40, -32], [38, -32], [-40, 36], [38, 36]]);
  const floor = Math.min(0, site.ground(0, 0));
  const footing = min - 1.5;

  // 1. Main historic Cage barrel/gable hall (x -21.5..34.0, z -31.7..14.3).
  const cageEave = floor + 11.4;
  const cagePeak = floor + 16.4;
  kit.box([-21.5, footing, -31.7], [34.0, floor + 0.7, 14.3], TRIM);
  kit.box([-21.5, floor + 0.7, -31.7], [34.0, cageEave, 14.3], BRICK);
  kit.box([-21.7, cageEave - 0.35, -31.9], [34.2, cageEave + 0.1, 14.5], TRIM, { top: SLATE });
  kit.roof({
    x0: -21.5, x1: 34.0, z0: -31.7, z1: 14.3,
    along: 'x', eave: cageEave, ridge: cagePeak,
    ends: ['gable', 'gable'], surface: 'slate', color: 0x5c6066, gableWall: BRICK,
  });

  // Rooftop ridge vent cupola along the main Cage peak.
  kit.box([0.0, cagePeak - 0.3, -10.5], [12.0, cagePeak + 1.1, -6.9], TRIM, { top: SLATE });

  // Vertical brick pilasters & high gym clerestory windows along both long Cage flanks.
  for (let x = -18; x <= 30; x += 6) {
    kit.box([x - 0.38, footing, -32.05], [x + 0.38, cageEave - 0.3, -31.5], BRICK_PILASTER);
    kit.box([x - 0.38, footing, 14.1], [x + 0.38, cageEave - 0.3, 14.65], BRICK_PILASTER);
    if (x < 30) {
      kit.box([x + 1.1, floor + 7.2, -31.82], [x + 4.9, floor + 10.1, -31.65], GLASS);
      kit.box([x + 1.1, floor + 7.2, 14.25], [x + 4.9, floor + 10.1, 14.42], GLASS);
    }
  }

  // 2. Stepped west brick entrance hall (x -38.3..-21.3, z -30.2..12.5) + brick gable.
  const gableEave = floor + 7.6;
  const gablePeak = floor + 12.6;
  kit.box([-38.3, footing, -30.2], [-21.3, gableEave, 12.5], BRICK);
  kit.box([-38.5, gableEave - 0.3, -30.4], [-21.1, gableEave + 0.1, 12.7], TRIM, { top: SLATE });
  kit.roof({
    x0: -38.3, x1: -21.3, z0: -30.2, z1: 12.5,
    along: 'x', eave: gableEave, ridge: gablePeak,
    ends: ['gable', 'gable'], surface: 'slate', color: 0x5c6066, gableWall: BRICK,
  });

  // Flanking lower brick wings framing the glass entrance on the west (-X) face.
  kit.box([-38.5, footing, -30.2], [-37.7, floor + 7.6, -15.6], BRICK_PILASTER);
  kit.box([-38.5, footing, -1.8], [-37.7, floor + 7.6, 6.8], BRICK_PILASTER);

  // Projecting glazed pyramid lantern & atrium (z -12.8..-4.8) cutting through the gable peak.
  const g0 = -12.8, g1 = -4.8;
  kit.box([-39.4, floor + 3.4, g0], [-21.0, gablePeak + 0.5, g1], GLASS, { top: GLASS });
  kit.roof({
    x0: -39.4, x1: -21.0, z0: g0, z1: g1,
    along: 'x', eave: gablePeak + 0.5, ridge: gablePeak + 2.6,
    ends: ['gable', 'gable'], surface: 'curtain', color: 0x263848, gableWall: GLASS,
  });
  for (let z = g0 + 0.15; z <= g1 - 0.1; z += (g1 - g0 - 0.3) / 4) {
    kit.box([-39.5, floor + 3.4, z - 0.08], [-39.25, gablePeak + 0.6, z + 0.08], STEEL);
  }
  for (const y of [floor + 5.8, floor + 8.3, floor + 10.8, gablePeak + 0.45]) {
    kit.box([-39.5, y - 0.08, g0 - 0.05], [-39.25, y + 0.08, g1 + 0.05], STEEL);
  }

  // Wide sloped steel-and-glass entrance canopy across the main west entry bay + recessed doors.
  const canZ0 = -24.5, canZ1 = 5.5;
  kit.box([-38.6, floor + 0.05, -13.2], [-37.7, floor + 3.55, -4.4], GLASS);
  for (const z of [-12.6, -10.2, -7.4, -5.0]) {
    kit.box([-38.65, floor + 0.05, z - 0.07], [-38.15, floor + 3.55, z + 0.07], STEEL);
  }
  kit.quad([-41.8, floor + 3.4, canZ0], [-38.3, floor + 4.45, canZ0], [-38.3, floor + 4.45, canZ1], [-41.8, floor + 3.4, canZ1], GLASS);
  kit.box([-41.9, floor + 3.3, canZ0], [-41.65, floor + 3.55, canZ1], STEEL, { skip: [] });
  for (let z = canZ0; z <= canZ1 + 0.1; z += (canZ1 - canZ0) / 8) {
    kit.box([-41.7, floor + 3.38, z - 0.06], [-38.3, floor + 3.55, z + 0.06], STEEL);
  }
  kit.decal('door', [-38.35, floor + 1.45, -8.8], [-1, 0, 0], 4.2, 2.8);

  // 3. North / Northeast Natatorium brick wing (z 14.3..36.5) with pilasters, stone coping & windows.
  kit.box([-26.0, footing, 14.3], [38.6, floor + 7.4, 33.9], BRICK, { top: ROOF_FLAT });
  kit.box([-3.0, footing, 33.8], [15.4, floor + 7.4, 36.5], BRICK, { top: ROOF_FLAT });
  kit.box([-26.2, floor + 7.15, 14.3], [38.8, floor + 7.55, 34.1], TRIM, { top: ROOF_FLAT });
  for (let x = -22; x <= 34; x += 8) {
    kit.box([x - 0.35, footing, 33.7], [x + 0.35, floor + 7.2, 34.15], BRICK_PILASTER);
    if (x < 34) kit.box([x + 2.2, floor + 3.0, 33.8], [x + 5.8, floor + 5.8, 34.02], GLASS);
  }
  // Projecting glass gable accent + canopy framing the Northeast ENTRANCES [38.6, 24.1] doorway.
  kit.box([38.55, floor + 3.4, 21.8], [40.4, floor + 3.7, 26.4], STEEL, { skip: [] });
  kit.box([36.8, floor + 3.8, 21.6], [38.65, floor + 8.6, 26.6], GLASS);
  kit.decal('door', [38.65, floor + 1.45, 24.1], [1, 0, 0], 3.2, 2.7);
};

export default build;
