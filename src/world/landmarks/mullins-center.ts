import {
  groundRange, resample, ringArea, ringCentre, samplePoints, scaleRing, type LandmarkBuilder, type Paint, type Ring, type V3,
} from './kit';

/**
 * William D. Mullins Memorial Center (1993): a brick arena drum with tall dark
 * window bays between pilasters over a cream cast-stone base, under a green
 * standing-seam roof that overhangs the walls and sweeps around the rounded
 * south end. The straight north end carries the entrance: brick stair towers
 * framed in maroon steel either side of a curved white panel bay and canopy.
 *
 * Local frame: +Z points south toward the rounded end; the entrance faces -Z.
 */

const BRICK: Paint = { surface: 'brick', color: 0xf0d2c4 };
const STONE: Paint = { surface: 'concrete', color: 0xf3e4c4 };
const GLASS: Paint = { surface: 'curtain', color: 0x56616a };
const ROOF: Paint = { surface: 'metalRoof', color: 0x5f8f68 };
const FLAT: Paint = { surface: 'plain', color: 0x4a4b4d };
const WHITE: Paint = { surface: 'panelGrid', color: 0xffffff };
const UP: V3 = [0, 1, 0], DOWN: V3 = [0, -1, 0];

const build: LandmarkBuilder = (kit, site) => {
  const outline: Ring = site.footprints['way/30698363']?.polygon[0] ?? [[46, -58], [-47, -58], [-46, 30], [0, 63], [46, 33]];
  const range = groundRange(site.ground, samplePoints(outline, 6));
  const footing = range.min - 1;
  const floor = range.max;
  const eave = floor + 14.5;
  const centre = ringCentre(outline);
  const c3: V3 = [centre[0], 0, centre[1]];
  // Counterclockwise on the map so each wall faces outward.
  const ring = resample(ringArea(outline) > 0 ? outline.slice().reverse() : outline, 7.5);

  // Walls: cream base, brick drum, dark window bays between pilasters.
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i]!, [bx, bz] = ring[(i + 1) % ring.length]!;
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 0.5) continue;
    const ux = (bx - ax) / length, uz = (bz - az) / length, nx = -uz, nz = ux;
    const entrance = Math.min(az, bz) < -50 && Math.max(az, bz) < -50;
    kit.wall(ax, az, bx, bz, footing, floor + 2.6, STONE);
    kit.wall(ax, az, bx, bz, floor + 2.6, eave, BRICK);
    kit.wall(ax + nx * 0.12, az + nz * 0.12, bx + nx * 0.12, bz + nz * 0.12, floor + 9.6, floor + 10.2, STONE);
    if (!entrance && length > 3) {
      const inset = 0.9;
      const p = (t: number, out: number): [number, number] => [ax + ux * t + nx * out, az + uz * t + nz * out];
      const [qx, qz] = p(inset, 0.04), [rx, rz] = p(length - inset, 0.04);
      kit.wall(qx, qz, rx, rz, floor + 2.9, floor + 9.2, GLASS);
      // Pilaster at the bay's start, with a cast-stone cap.
      const [sx, sz] = p(-0.45, 0), [ex, ez] = p(0.45, 0), d = 0.55;
      kit.wall(sx + nx * d, sz + nz * d, ex + nx * d, ez + nz * d, footing, floor + 11.6, BRICK);
      kit.wall(sx, sz, sx + nx * d, sz + nz * d, footing, floor + 11.6, BRICK);
      kit.wall(ex + nx * d, ez + nz * d, ex, ez, footing, floor + 11.6, BRICK);
      kit.poly([[sx, floor + 11.6, sz], [sx + nx * d, floor + 11.6, sz + nz * d], [ex + nx * d, floor + 11.6, ez + nz * d], [ex, floor + 11.6, ez]], STONE, UP);
    }
  }

  // Roof: overhanging eave, sweeping metal slope, flat dark crown.
  const lift = (r: Ring, y: number): V3[] => r.map(([x, z]) => [x, y, z]);
  const k = (m: number) => 1 + m / 50;
  const eaveRing = lift(scaleRing(ring, k(2.6), centre), eave + 0.2);
  const wallTop = lift(ring, eave);
  kit.loft(wallTop, lift(ring, eave + 0.2), BRICK, c3);
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    kit.poly([wallTop[i]!, eaveRing[i]!, eaveRing[j]!, wallTop[j]!], { surface: 'plain', color: 0xd8d4c8 }, DOWN);
  }
  const fascia = lift(scaleRing(ring, k(2.4), centre), eave + 0.7);
  kit.loft(eaveRing, fascia, { surface: 'plain', color: 0x456d54 }, c3);
  const dome1 = lift(scaleRing(ring, 0.85, centre), eave + 2.5);
  const dome2 = lift(scaleRing(ring, 0.62, centre), eave + 3.8);
  const crown = lift(scaleRing(ring, 0.38, centre), eave + 4.4);
  kit.loft(fascia, dome1, ROOF, c3);
  kit.loft(dome1, dome2, ROOF, c3);
  kit.loft(dome2, crown, ROOF, c3);
  kit.prism([scaleRing(ring, 0.38, centre)], eave + 4.4, eave + 4.4, null, { top: FLAT });
  for (const [dx, dz, w] of [[-8, -6, 6], [9, 4, 5], [0, 14, 4]] as const) {
    kit.box([centre[0] + dx - w / 2, eave + 4.4, centre[1] + dz - w / 2], [centre[0] + dx + w / 2, eave + 5.8, centre[1] + dz + w / 2], { surface: 'concrete', color: 0xc8c8c4 });
  }

  // North entrance: stair towers with integrated dark maroon mullions, glassier recessed
  // entrance arc, clean canopy fascia, and slimmed side porticos.
  const zf = Math.min(...outline.map(p => p[1]));
  const LOUVER: Paint = { surface: 'zincPanel', color: 0x565a60 };
  const MUTED_MAROON: Paint = { surface: 'plain', color: 0x5c292d };
  const CONCOURSE_GLASS: Paint = { surface: 'curtain', color: 0x263947 };
  for (const x of [-21, 21]) {
    kit.box([x - 4.8, footing, zf - 5.6], [x + 4.8, floor + 20.0, zf + 1], BRICK, { top: { surface: 'concrete', color: 0xb0aca4 } });
    kit.solidBox(x - 4.8, zf - 5.6, x + 4.8, zf + 1);
    kit.box([x - 4.95, floor + 15.2, zf - 5.75], [x + 4.95, floor + 19.6, zf + 0.6], LOUVER);
    kit.wall(x - 2.1, zf - 5.8, x + 2.1, zf - 5.8, floor + 1, floor + 15.0, GLASS);
    kit.wall(x - 2.1, zf - 5.8, x + 2.1, zf - 5.8, floor + 15.0, floor + 19.5, WHITE);
    for (const t of [-2.4, 2.4]) kit.box([x + t - 0.2, floor, zf - 5.95], [x + t + 0.2, floor + 20.2, zf - 5.6], MUTED_MAROON);
    kit.box([x - 2.6, floor + 19.9, zf - 5.95], [x + 2.6, floor + 20.3, zf - 5.6], MUTED_MAROON);
    kit.box([x - 2.6, floor + 15.4, zf - 5.95], [x + 2.6, floor + 15.75, zf - 5.6], MUTED_MAROON);
  }
  // Louvered grey mechanical band above recessed central entry.
  kit.box([-15.8, floor + 13.5, zf - 0.8], [15.8, eave, zf + 0.4], LOUVER);
  // Slimmed flanking steel-post green-roofed porticos (removed protruding heavy red/grey crosses).
  const STEEL: Paint = { surface: 'concrete', color: 0x9ea5ac };
  for (const s of [-1, 1]) {
    const px = s * 34.5;
    kit.box([px - 1.0, footing, zf - 6.8], [px + 1.0, floor + 3.0, zf - 5.0], BRICK, { top: STONE });
    kit.box([px - 0.26, floor + 3.0, zf - 6.2], [px + 0.26, eave - 0.2, zf - 5.6], STEEL);
    const innerX = s * 27.2;
    kit.box([innerX - 0.26, floor, zf - 6.2], [innerX + 0.26, eave - 0.2, zf - 5.6], STEEL);
    const xMin = Math.min(s * 25.5, s * 37.0), xMax = Math.max(s * 25.5, s * 37.0);
    kit.box([xMin, eave - 0.4, zf - 7.4], [xMax, eave + 0.5, zf], ROOF, { skip: [] });
  }
  // Glazed upper mezzanine curve + spandrel bands instead of opaque solid concrete wall.
  const arc: V3[] = [], arcTop: V3[] = [];
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * (i / 8), x = -15 * Math.cos(a), z = zf - 0.4 - 3.6 * Math.sin(a);
    arc.push([x, floor + 7.5, z]); arcTop.push([x, floor + 13.5, z]);
  }
  for (let i = 0; i < 8; i++) {
    kit.poly([arc[i]!, arc[i + 1]!, arcTop[i + 1]!, arcTop[i]!], CONCOURSE_GLASS, [arc[i]![0], 0, arc[i]![2] - zf]);
  }
  kit.poly([arcTop[0]!, ...arcTop.slice(1)].reverse(), { surface: 'concrete', color: 0xd2d0ca }, UP);
  // Horizontal limestone spandrel bands & vertical mullions across the glass arc.
  for (const bandY of [floor + 7.5, floor + 10.4, floor + 13.2]) {
    kit.box([-15.2, bandY - 0.2, zf - 4.15], [15.2, bandY + 0.25, zf - 0.4], WHITE);
  }
  kit.wall(16, zf + 0.4, -16, zf + 0.4, floor, floor + 7.5, { surface: 'storefront', fit: [8, 2], glow: 0.25 });
  kit.box([-13.5, floor + 3.6, zf - 6.8], [13.5, floor + 4.5, zf + 0.2], MUTED_MAROON, { skip: ['south'] });
  kit.decal('mullinsSign', [0, floor + 4.05, zf - 6.82], [0, 0, -1], 14, 1.0);
  // Expanded front entry plaza terrace (within ±12m landmark extent budget).
  kit.box([-34, footing, zf - 11.5], [34, floor, zf - 5.4], { surface: 'pavers' }, { skip: ['bottom'] });
};

export default build;
