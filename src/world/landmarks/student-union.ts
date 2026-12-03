import { groundRange, ringArea, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

/**
 * Student Union (1957, renovated 2023): two storeys of red brick with cast
 * stone bands and large dark-framed windows, a grey metal-panel upper storey
 * set back on the roof, and a shallow curved entrance on the west: tall
 * glazed bays between stone piers under a brick attic lettered STUDENT UNION.
 *
 * Local frame: +X east, +Z south. The curved entrance faces -X.
 */

const BRICK: Paint = { surface: 'oldBrick', color: 0xffe2d6 };
const STONE: Paint = { surface: 'concrete', color: 0xf0e4cc };
const WINDOW: Paint = { surface: 'curtain', color: 0x6f7c84 };
const PANEL: Paint = { surface: 'plain', color: 0x969ca0 };

const build: LandmarkBuilder = (kit, site) => {
  const outline: Ring = site.footprints['way/30698362']?.polygon[0] ?? [[-26, -31], [31, -31], [30, 8], [22, 33], [-26, 33]];
  const range = groundRange(site.ground, samplePoints(outline, 4));
  const footing = range.min - 1;
  const floor = range.max + 0.1;
  const eave = floor + 10.4;

  kit.prism([outline], footing, eave, BRICK, { top: { surface: 'concrete', color: 0xc4c1ba } });
  const ccw = ringArea(outline) > 0 ? outline.slice().reverse() : outline;
  for (let i = 0; i < ccw.length; i++) {
    const [ax, az] = ccw[i]!, [bx, bz] = ccw[(i + 1) % ccw.length]!;
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 0.4) continue;
    const ux = (bx - ax) / length, uz = (bz - az) / length, nx = -uz, nz = ux;
    const at = (t: number, out: number): [number, number] => [ax + ux * t + nx * out, az + uz * t + nz * out];
    const entrance = ax < -28.8 && bx < -28.8 && Math.min(az, bz) > -12.5 && Math.max(az, bz) < 6;
    // Stone base, belt course and cornice wrap every wall.
    for (const [lo, hi, out] of [[footing, floor + 0.8, 0.08], [floor + 4.7, floor + 5.1, 0.06], [eave - 0.5, eave, 0.12]] as const) {
      const [p0, p1] = [at(0, out), at(length, out)];
      kit.wall(p0[0], p0[1], p1[0], p1[1], lo, hi, STONE);
    }
    if (entrance) {
      const [p0, p1] = [at(0.25, 0.05), at(length - 0.25, 0.05)];
      kit.wall(p0[0], p0[1], p1[0], p1[1], floor + 0.8, floor + 9.2, { surface: 'curtain', color: 0x5c6870, fit: [1, 3] });
      const [s0, s1] = [at(-0.35, 0.35), at(0.35, 0.35)], [b0, b1] = [at(-0.35, 0), at(0.35, 0)];
      kit.wall(s0[0], s0[1], s1[0], s1[1], floor, floor + 9.5, STONE);
      kit.wall(b0[0], b0[1], s0[0], s0[1], floor, floor + 9.5, STONE);
      kit.wall(s1[0], s1[1], b1[0], b1[1], floor, floor + 9.5, STONE);
      const [t0, t1] = [at(0, 0.1), at(length, 0.1)];
      kit.wall(t0[0], t0[1], t1[0], t1[1], eave - 0.5, eave + 2.3, BRICK);
      kit.wall(t0[0] + nx * 0.05, t0[1] + nz * 0.05, t1[0] + nx * 0.05, t1[1] + nz * 0.05, eave + 2.1, eave + 2.5, STONE);
      continue;
    }
    // Large punched windows on both floors.
    const bays = Math.floor((length - 2) / 6.5);
    for (let k = 0; k < bays; k++) {
      const t = (length - bays * 6.5) / 2 + k * 6.5 + 1.2;
      const [p0, p1] = [at(t, 0.04), at(t + 4.1, 0.04)];
      for (const [lo, hi] of [[floor + 1.2, floor + 4.2], [floor + 5.6, floor + 9.0]] as const) {
        kit.wall(p0[0], p0[1], p1[0], p1[1], lo - 0.15, hi + 0.15, STONE);
        const [q0, q1] = [at(t + 0.15, 0.07), at(t + 3.95, 0.07)];
        kit.wall(q0[0], q0[1], q1[0], q1[1], lo, hi, { ...WINDOW, fit: [3, 1] });
      }
    }
  }
  kit.decal('studentUnionSign', [-31.75, eave + 1.0, -3.4], [-1, 0, 0], 11, 1.1);

  // The addition toward the lawn has a three-level glazed end beneath a thin projecting roof.
  const lawnEdge = Math.max(...outline.map(p => p[0]));
  kit.box([lawnEdge - 8, footing, -14], [lawnEdge + 0.55, eave + 4.7, 7], {surface: 'curtain', color: 0x859daa});
  for (let z = -14; z <= 7; z += 1.5)
    kit.box([lawnEdge + 0.55, floor, z], [lawnEdge + 0.69, eave + 4.7, z + 0.08], {surface:'plain',color:0x434741});
  kit.box([lawnEdge - 9,eave + 4.7,-15.2],[lawnEdge + 2.1,eave + 5.03,8.2], PANEL);

  // Set-back metal-panel storey with louvres.
  kit.box([-17, eave, -24], [23, eave + 5.2, 22], PANEL, { top: { surface: 'concrete', color: 0xc9c7c2 } });
  kit.wall(-17.05, -12, -17.05, -2, eave + 1.2, eave + 4.2, { surface: 'ribs', color: 0x6a6e70 });
  kit.wall(-10, 22.05, 10, 22.05, eave + 1.2, eave + 4.2, { surface: 'ribs', color: 0x6a6e70 });
  kit.box([-4, eave + 5.2, -8], [6, eave + 6.6, 2], { surface: 'plain', color: 0x9da1a3 });
};

export default build;
