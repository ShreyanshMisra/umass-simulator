import { groundRange, ringArea, ringCentre, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

/**
 * Downtown Amherst Corridor Signature Buildings (N. & E. Pleasant St / Amity St):
 * Georgian brick Jones Library, 5-storey articulated brick-and-cream One East Pleasant &
 * Kendrick Place mixed-use blocks with vertical window grids, and the Amherst Post Office /
 * M&T Bank / CVS brick storefront row with the Post Office street-corner clock pier.
 */

const BRICK: Paint = { surface: 'terracottaBrick', color: 0xdfb8aa };
const OLD_BRICK: Paint = { surface: 'oldBrick', color: 0xe0bfb3 };
const CREAM: Paint = { surface: 'plain', color: 0xebe5da };
const CONCRETE: Paint = { surface: 'concrete', color: 0xdad4c8 };
const CHARCOAL: Paint = { surface: 'zincPanel', color: 0x4b5158 };
const GLASS: Paint = { surface: 'curtain', color: 0x546977 };
const STORE: Paint = { surface: 'storefront', color: 0x4e606b };
const SLATE: Paint = { surface: 'slate', color: 0x5d626a };
const WHITE: Paint = { surface: 'plain', color: 0xf4f1ea };

function wrapBand(kit: Parameters<LandmarkBuilder>[0], ring: Ring, y0: number, y1: number, paint: Paint, bay = 3.2) {
  const ccw = ringArea(ring) < 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i]!, [bx, bz] = ring[(i + 1) % ring.length]!;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 4) continue;
    const dx = bx - ax, dz = bz - az;
    const nx = (-dz / len) * (ccw ? 1 : -1) * 0.08;
    const nz = (dx / len) * (ccw ? 1 : -1) * 0.08;
    const p: Paint = { ...paint, fit: [Math.max(2, Math.round(len / bay)), 1] };
    if (ccw) kit.wall(ax + nx, az + nz, bx + nx, bz + nz, y0, y1, p);
    else kit.wall(bx + nx, bz + nz, ax + nx, az + nz, y0, y1, p);
  }
}

/**
 * Draw articulated vertical facade bays (alternating brick and cream panel columns)
 * with individual vertical window openings instead of continuous horizontal strip glass.
 */
function wrapMixedUseBays(
  kit: Parameters<LandmarkBuilder>[0],
  ring: Ring,
  fl: number,
  storeTop: number,
  top: number,
) {
  const ccw = ringArea(ring) < 0;
  const floors = [fl + 4.9, fl + 8.1, fl + 11.3, fl + 14.5].filter(y => y + 2.1 < top - 0.3);
  for (let i = 0; i < ring.length; i++) {
    const [p0x, p0z] = ring[i]!, [p1x, p1z] = ring[(i + 1) % ring.length]!;
    const [ax, az, bx, bz] = ccw ? [p0x, p0z, p1x, p1z] : [p1x, p1z, p0x, p0z];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 4.5) continue;
    const dx = (bx - ax) / len, dz = (bz - az) / len;
    const nx = -dz, nz = dx; // outward normal in kit.wall orientation

    const bayCount = Math.max(2, Math.round(len / 3.2));
    const bayW = len / bayCount;
    for (let b = 0; b < bayCount; b++) {
      const s0 = b * bayW, s1 = (b + 1) * bayW;
      const cx0 = ax + dx * s0, cz0 = az + dz * s0;
      const cx1 = ax + dx * s1, cz1 = az + dz * s1;

      // Ground-floor segmented storefront bay with concrete pier border
      const gw0 = s0 + 0.32, gw1 = s1 - 0.32;
      if (gw1 - gw0 > 1.0) {
        kit.wall(
          ax + dx * gw0 + nx * 0.08, az + dz * gw0 + nz * 0.08,
          ax + dx * gw1 + nx * 0.08, az + dz * gw1 + nz * 0.08,
          fl + 0.35, storeTop - 0.35, { ...STORE, fit: [1, 1] },
        );
      }

      // Alternate cream projecting vertical panel bays (every 4th bay or edge bay) vs warm brick
      const isCreamBay = b === 0 || (bayCount >= 5 && b % 4 === 2);
      const wallOut = isCreamBay ? 0.14 : 0.03;
      if (isCreamBay) {
        kit.wall(
          cx0 + nx * wallOut, cz0 + nz * wallOut,
          cx1 + nx * wallOut, cz1 + nz * wallOut,
          storeTop, top - 0.3, CREAM,
        );
        // Side returns of the projecting cream bay
        kit.wall(cx0, cz0, cx0 + nx * wallOut, cz0 + nz * wallOut, storeTop, top - 0.3, CREAM);
        kit.wall(cx1 + nx * wallOut, cz1 + nz * wallOut, cx1, cz1, storeTop, top - 0.3, CREAM);
      }

      // Individual vertical windows per floor (no horizontal strip ribbons)
      const pad = Math.max(0.45, bayW * 0.23);
      const wx0 = ax + dx * (s0 + pad) + nx * (wallOut + 0.04);
      const wz0 = az + dz * (s0 + pad) + nz * (wallOut + 0.04);
      const wx1 = ax + dx * (s1 - pad) + nx * (wallOut + 0.04);
      const wz1 = az + dz * (s1 - pad) + nz * (wallOut + 0.04);
      for (const wy of floors) {
        kit.wall(wx0, wz0, wx1, wz1, wy, wy + 2.05, { ...GLASS, fit: [1, 1] });
      }
    }
  }
}

const build: LandmarkBuilder = (kit, site) => {
  // 1. One East Pleasant (way/705564962) & Kendrick Place (way/448497277) — U-shaped articulated brick & cream mixed-use
  for (const id of ['way/705564962', 'way/448497277']) {
    const ring = site.footprints[id]?.polygon[0];
    if (!ring?.length) continue;
    const t = groundRange(site.ground, samplePoints(ring, 4));
    const fl = t.max, ft = t.min - 1.2;
    const storeTop = fl + 4.1;
    const top = fl + Math.max(17.5, site.footprints[id]!.height);
    kit.prism([ring], ft, storeTop, CONCRETE);
    kit.prism([ring], storeTop, top - 0.45, BRICK);
    kit.prism([ring], top - 0.45, top, CHARCOAL, { top: SLATE });
    wrapMixedUseBays(kit, ring, fl, storeTop, top);
  }

  // 2. Jones Library (way/217243047) — Classic Georgian red brick & pitched slate roof
  const jlRing = site.footprints['way/217243047']?.polygon[0];
  if (jlRing?.length) {
    const t = groundRange(site.ground, samplePoints(jlRing, 4));
    const fl = t.max, ft = t.min - 1.2, eave = fl + 9.2;
    const jXs = jlRing.map(p => p[0]), jZs = jlRing.map(p => p[1]);
    const jx0 = Math.min(...jXs) + 1.0, jx1 = Math.max(...jXs) - 1.0;
    const jz0 = Math.min(...jZs) + 1.0, jz1 = Math.max(...jZs) - 1.0;
    kit.prism([jlRing], ft, fl + 0.9, CONCRETE);
    kit.prism([jlRing], fl + 0.9, eave, OLD_BRICK, { top: SLATE });
    kit.box([jx0 - 0.3, eave, jz0 - 0.3], [jx1 + 0.3, eave + 0.4, jz1 + 0.3], WHITE, { skip: [] });
    kit.roof({ x0: jx0, x1: jx1, z0: jz0, z1: jz1, eave: eave + 0.4, ridge: eave + 4.8, along: 'z', ends: ['hip', 'hip'], surface: 'slate', color: 0x5c626a });
    wrapBand(kit, jlRing, fl + 1.8, fl + 3.8, GLASS, 3.6);
    wrapBand(kit, jlRing, fl + 5.2, fl + 7.2, GLASS, 3.6);
  }

  // 3. M&T Bank / Amherst Post Office / CVS Storefront Row + Post Office Clock Pier
  for (const id of ['way/217242712', 'way/217242767', 'way/217242940']) {
    const ring = site.footprints[id]?.polygon[0];
    if (!ring?.length) continue;
    const t = groundRange(site.ground, samplePoints(ring, 4));
    const fl = t.max, ft = t.min - 1.2, h = Math.max(4.6, site.footprints[id]!.height);
    kit.prism([ring], ft, fl + h * 0.68, OLD_BRICK);
    kit.prism([ring], fl + h * 0.68, fl + h, CONCRETE, { top: SLATE });
    wrapBand(kit, ring, fl + 0.4, fl + Math.min(3.3, h * 0.62), STORE, 3.2);
  }
  const poRing = site.footprints['way/217242767']?.polygon[0];
  if (poRing?.length) {
    const [px, pz] = ringCentre(poRing);
    const pg = site.ground(px - 12, pz);
    kit.box([px - 13.5, pg - 0.6, pz - 1.5], [px - 11.5, pg + 7.2, pz + 0.5], OLD_BRICK);
    kit.decal('clock', [px - 13.55, pg + 5.8, pz - 0.5], [-1, 0, 0], 1.6, 1.6);
  }
};

export default build;
