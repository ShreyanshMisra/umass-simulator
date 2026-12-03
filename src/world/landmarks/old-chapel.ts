import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring, type V3 } from './kit';

/**
 * Old Chapel (1885): Romanesque Revival in rock-faced grey granite with red
 * sandstone bands, steep purple slate roofs and a square clock tower with a
 * tall slate spire at its south-east corner.
 *
 * Local frame from the OSM outline: +X points north (the rose-window gable
 * faces the library plaza), +Z points east. Blocks follow the mapped outline:
 * a north nave, a lower hipped south hall with a porch, an east cross wing,
 * and the tower.
 */

const GRANITE: Paint = { surface: 'granite' };
const SANDSTONE: Paint = { surface: 'plain', color: 0x9a5a45 };
const SLATE = 0x9a90a2;
const UP: V3 = [0, 1, 0];

const EAVE = 9.2;

const build: LandmarkBuilder = (kit, site) => {
  const outline: Ring = site.footprints['way/147156753']?.polygon[0] ??
    [[12.4, 6.8], [12.4, -10.2], [-10.8, -10.2], [-10.8, 6.8]];
  const range = groundRange(site.ground, samplePoints(outline, 2));
  const floor = range.max + 0.45;
  const footing = range.min - 1;
  const y = (h: number) => floor + h;

  /** Granite block with a plinth, sandstone string courses and an eave course. `skip` names box faces (+X is north here). */
  const block = (x0: number, x1: number, z0: number, z1: number, eave: number, skip: ('north' | 'south' | 'east' | 'west')[] = []) => {
    kit.box([x0, footing, z0], [x1, y(eave), z1], GRANITE, { skip: ['top', 'bottom', ...skip] });
    for (const [lo, hi, out] of [[0.6, 1.0, 0.12], [3.0, 3.25, 0.06], [6.3, 6.55, 0.06], [eave - 0.45, eave, 0.14]] as const) {
      if (hi > eave) continue;
      kit.box([x0 - out, y(lo), z0 - out], [x1 + out, y(hi), z1 + out], SANDSTONE, { skip: ['bottom', 'top', ...skip] });
    }
    kit.box([x0 - 0.2, footing, z0 - 0.2], [x1 + 0.2, y(0.6), z1 + 0.2], { surface: 'granite', color: 0xc8c2b8 }, { skip: ['bottom', ...skip] });
  };

  // North nave: rose-window gable toward the library.
  const nave = { x0: -2, x1: 12.4, z0: -10.2, z1: 6.8 };
  block(nave.x0, nave.x1, nave.z0, nave.z1, EAVE, ['west']);
  kit.roof({ ...nave, eave: y(EAVE), ridge: y(EAVE + 9.4), along: 'x', ends: ['gable', 'gable'], surface: 'slate', color: SLATE, gableWall: GRANITE, overhang: 0.4 });

  // South hall, hipped, with a lower entrance porch.
  const hall = { x0: -10.8, x1: -2, z0: -10.2, z1: 6.8 };
  block(hall.x0, hall.x1, hall.z0, hall.z1, EAVE, ['east']);
  kit.roof({ ...hall, eave: y(EAVE), ridge: y(EAVE + 5.0), along: 'z', ends: ['hip', 'hip'], surface: 'slate', color: SLATE, overhang: 0.4 });
  const porch = { x0: -13.7, x1: -10.8, z0: -4.2, z1: 5.3 };
  block(porch.x0, porch.x1, porch.z0, porch.z1, 4.6, ['east']);
  kit.roof({ ...porch, eave: y(4.6), ridge: y(7.4), along: 'x', ends: ['gable', null], surface: 'slate', color: SLATE, gableWall: GRANITE, overhang: 0.3 });
  kit.decal('portal', [porch.x0 - 0.15, y(1.9), 0.55], [-1, 0, 0], 2.2, 3.8);
  kit.decal('arch', [porch.x0 - 0.15, y(2.4), -2.7], [-1, 0, 0], 0.8, 1.9);
  kit.decal('arch', [porch.x0 - 0.15, y(2.4), 3.8], [-1, 0, 0], 0.8, 1.9);

  // East cross wing, gable facing the walk east of the chapel.
  const wing = { x0: -3.2, x1: 9.9, z0: -1.7, z1: 10 };
  block(wing.x0, wing.x1, nave.z1, wing.z1, EAVE, ['north']);
  kit.roof({ ...wing, eave: y(EAVE), ridge: y(EAVE + 7.3), along: 'z', ends: [null, 'gable'], surface: 'slate', color: SLATE, gableWall: GRANITE, overhang: 0.4 });

  // Dormers on the hall's south slope.
  for (const z of [-6.4, 2.2]) dormer(-9.6, z);

  // Clock tower.
  const t = { x0: -10, x1: -3.2, z0: 4.6, z1: 11.4 };
  const cx = (t.x0 + t.x1) / 2, cz = (t.z0 + t.z1) / 2, half = (t.x1 - t.x0) / 2;
  const shaft = 21.5;
  block(t.x0, t.x1, t.z0, t.z1, shaft);
  for (const [lo, hi] of [[12.6, 12.9], [16.6, 16.9]] as const) {
    kit.box([t.x0 - 0.1, y(lo), t.z0 - 0.1], [t.x1 + 0.1, y(hi), t.z1 + 0.1], SANDSTONE, { skip: ['bottom', 'top'] });
  }
  kit.pyramid(cx, cz, 2 * half + 0.2, 2 * half + 0.2, y(shaft), y(38), { surface: 'slate', color: 0x8d8596 });
  for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
    kit.pyramid(cx + sx * (half - 0.35), cz + sz * (half - 0.35), 0.9, 0.9, y(shaft), y(shaft + 2.6), { surface: 'granite', color: 0xbdb5aa });
  }
  for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const fx = cx + nx * half, fz = cz + nz * half;
    const n: V3 = [nx, 0, nz];
    // A small gable carrying the clock face on each side of the spire.
    const right: V3 = [-nz, 0, nx];
    const p = (along: number, h: number, out = 0.3): V3 => [fx + right[0] * along + nx * out, y(h), fz + right[2] * along + nz * out];
    kit.poly([p(-1.7, shaft), p(1.7, shaft), p(0, shaft + 3.6)], GRANITE, n);
    kit.poly([p(-2.0, shaft - 0.2, 0.3), p(-2.0, shaft - 0.2, -1.6), p(0, shaft + 3.8, -1.6), p(0, shaft + 3.8, 0.3)], { surface: 'slate', color: SLATE }, UP);
    kit.poly([p(2.0, shaft - 0.2, 0.3), p(0, shaft + 3.8, 0.3), p(0, shaft + 3.8, -1.6), p(2.0, shaft - 0.2, -1.6)], { surface: 'slate', color: SLATE }, UP);
    // Warm sandstone eyebrows stand proud of each belfry opening.
    for (let i = 0; i < 9; i++) {
      const a = i * Math.PI / 9, b = (i + 1) * Math.PI / 9;
      const stone = (angle: number, r: number) => p(r * Math.cos(angle), 19.45 + r * Math.sin(angle), 0.12);
      kit.poly([stone(a, 1.44), stone(b, 1.44), stone(b, 1.69), stone(a, 1.69)], SANDSTONE, n);
    }
    kit.decal('clock', p(0, shaft + 1.25, 0.3), n, 2.3, 2.3);
    kit.decal('archPair', [fx, y(18.9), fz], n, 2.8, 3.2);
    kit.decal('arch', [fx, y(14.6), fz], n, 1.0, 2.6);
  }
  kit.decal('portal', [cx, y(1.9), t.z1], [0, 0, 1], 2.3, 3.9);
  kit.decal('arch', [cx, y(7.6), t.z1], [0, 0, 1], 1.0, 2.4);
  kit.decal('arch', [t.x0, y(7.6), cz], [-1, 0, 0], 1.0, 2.4);

  // North gable: rose window over three tall arches.
  kit.decal('rose', [nave.x1, y(EAVE + 3.2), (nave.z0 + nave.z1) / 2], [1, 0, 0], 4.4, 4.4);
  for (const dz of [-3.6, 0, 3.6]) kit.decal('arch', [nave.x1, y(4.6), (nave.z0 + nave.z1) / 2 + dz], [1, 0, 0], 1.4, 4.6);
  kit.decal('arch', [nave.x1, y(1.8), nave.z0 + 1.6], [1, 0, 0], 0.8, 1.8);
  kit.decal('arch', [nave.x1, y(1.8), nave.z1 - 1.6], [1, 0, 0], 0.8, 1.8);

  // West flank: two storeys of arched windows along nave and hall.
  for (let x = -8.6; x <= 10.5; x += 3.2) {
    if (Math.abs(x + 2) < 0.8) continue;
    kit.decal('arch', [x, y(2.05), nave.z0], [0, 0, -1], 0.9, 1.8);
    kit.decal('archPair', [x, y(4.8), nave.z0], [0, 0, -1], 2.0, 2.9);
  }
  // East wing gable and flank.
  for (const dx of [-3.2, 0, 3.2]) kit.decal('arch', [(wing.x0 + wing.x1) / 2 + dx, y(4.8), wing.z1], [0, 0, 1], 1.3, 4.8);
  kit.decal('rose', [(wing.x0 + wing.x1) / 2, y(EAVE + 2.4), wing.z1], [0, 0, 1], 2.4, 2.4);
  kit.decal('archPair', [wing.x1, y(4.8), 8.4], [1, 0, 0], 2.0, 3.6);
  kit.decal('archPair', [nave.x1 - 1.2, y(4.8), nave.z1], [0, 0, 1], 1.8, 3.0);
  // South hall: windows above the porch roof.
  for (const z of [-8.2, -2.0, 3.2]) kit.decal('archPair', [hall.x0, y(z < -5 ? 3.6 : 6.4), z], [-1, 0, 0], 1.9, 2.6);

  function dormer(x: number, z: number) {
    const w = 0.9, base = y(EAVE - 0.3), wallTop = y(EAVE + 1.5), peak = y(EAVE + 2.4), back = x + 2.6;
    kit.quad([x, base, z + w], [x, base, z - w], [x, wallTop, z - w], [x, wallTop, z + w], GRANITE);
    kit.poly([[x, wallTop, z + w], [x, wallTop, z - w], [x, peak, z]], GRANITE, [-1, 0, 0]);
    kit.poly([[x - 0.25, wallTop - 0.1, z - w - 0.2], [back, wallTop - 0.1, z - w - 0.2], [back, peak + 0.1, z], [x - 0.25, peak + 0.1, z]], { surface: 'slate', color: SLATE }, UP);
    kit.poly([[x - 0.25, wallTop - 0.1, z + w + 0.2], [x - 0.25, peak + 0.1, z], [back, peak + 0.1, z], [back, wallTop - 0.1, z + w + 0.2]], { surface: 'slate', color: SLATE }, UP);
    kit.poly([[x, base, z - w], [back, wallTop, z - w], [x, wallTop, z - w]], GRANITE, [0, 0, -1]);
    kit.poly([[x, base, z + w], [x, wallTop, z + w], [back, wallTop, z + w]], GRANITE, [0, 0, 1]);
    kit.decal('dormer', [x, y(EAVE + 0.8), z], [-1, 0, 0], 1.2, 1.4);
  }
};

export default build;
