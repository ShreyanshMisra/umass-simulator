import { groundRange, ringArea, ringCentre, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

/**
 * Downtown Amherst Corridor Signature Buildings (N. & E. Pleasant St / Amity St):
 * Georgian brick Jones Library, 5-storey brick-and-charcoal One East Pleasant &
 * Kendrick Place mixed-use blocks, and the Amherst Post Office / M&T Bank / CVS
 * brick storefront row with the Post Office street-corner clock pier.
 */

const BRICK: Paint = { surface: 'terracottaBrick', color: 0xe2c4b8 };
const OLD_BRICK: Paint = { surface: 'oldBrick', color: 0xe6c8bd };
const CONCRETE: Paint = { surface: 'concrete', color: 0xdad4c8 };
const CHARCOAL: Paint = { surface: 'zincPanel', color: 0x4b5158 };
const GLASS: Paint = { surface: 'curtain', color: 0x5c7280 };
const STORE: Paint = { surface: 'storefront', color: 0x627480 };
const SLATE: Paint = { surface: 'slate', color: 0x62666e };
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

const build: LandmarkBuilder = (kit, site) => {
  // 1. One East Pleasant (way/705564962) & Kendrick Place (way/448497277) - 5-storey modern mixed-use (photos 09, 10, 13)
  for (const id of ['way/705564962', 'way/448497277']) {
    const ring = site.footprints[id]?.polygon[0];
    if (!ring?.length) continue;
    const t = groundRange(site.ground, samplePoints(ring, 4));
    const fl = t.max, ft = t.min - 1.2;
    const storeTop = fl + 4.2, midTop = fl + 14.8, top = fl + Math.max(17.5, site.footprints[id]!.height);
    kit.prism([ring], ft, storeTop, CONCRETE);
    wrapBand(kit, ring, fl + 0.4, storeTop - 0.3, STORE, 3.0);
    kit.prism([ring], storeTop, midTop, BRICK);
    for (const wy of [fl + 5.2, fl + 8.5, fl + 11.8]) wrapBand(kit, ring, wy, wy + 2.0, GLASS, 2.8);
    kit.prism([ring], midTop, top, CHARCOAL, { top: SLATE });
    wrapBand(kit, ring, midTop + 0.5, top - 0.5, GLASS, 2.8);
  }

  // 2. Jones Library (way/217243047) - Classic Georgian red brick & pitched slate roof (photos 04 & 05)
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

  // 3. M&T Bank / Amherst Post Office / CVS Storefront Row (photos 11 & 12) + Post Office Clock Pier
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
