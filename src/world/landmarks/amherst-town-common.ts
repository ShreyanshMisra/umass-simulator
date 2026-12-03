import { groundRange, ringArea, ringCentre, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

/**
 * Amherst Town Common Civic Ensemble: Romanesque terracotta-brick Amherst Town Hall
 * (corner clock tower, pyramid spire, three tall gabled brick dormers, round stone
 * corner apse), rock-faced grey-granite Grace Episcopal Church (lancet gables & tall
 * square belfry spire), modernist brick Bangs Community Center, and the black PVTA
 * hexagonal bus shelter along the Common.
 */

const TOWN_BRICK: Paint = { surface: 'terracottaBrick', color: 0xc26c5e };
const BROWNSTONE: Paint = { surface: 'granite', color: 0x8d7061 };
const TOWN_SLATE: Paint = { surface: 'slate', color: 0x9b574f };
const GRANITE: Paint = { surface: 'granite', color: 0xbcb8b0 };
const SLATE: Paint = { surface: 'slate', color: 0x62666e };
const BANGS_BRICK: Paint = { surface: 'terracottaBrick', color: 0xbd8472 };
const CONCRETE: Paint = { surface: 'concrete', color: 0xd6d0c4 };
const STORE: Paint = { surface: 'storefront', color: 0x566873 };
const IRON: Paint = { surface: 'plain', color: 0x262a2e };
const GOLD: Paint = { surface: 'plain', color: 0xd8b45c };

const build: LandmarkBuilder = (kit, site) => {
  // 1. Amherst Town Hall (way/217242609)
  const thRing = site.footprints['way/217242609']?.polygon[0];
  if (thRing?.length) {
    const t = groundRange(site.ground, samplePoints(thRing, 4));
    const fl = t.max, ft = t.min - 1.2, eave = fl + 12.2;
    const [tcx, tcz] = ringCentre(thRing);
    const thXs = thRing.map(p => p[0]), thZs = thRing.map(p => p[1]);
    const tx0 = Math.min(...thXs), tz0 = Math.min(...thZs), tz1 = Math.max(...thZs);
    kit.prism([thRing], ft, fl + 2.4, BROWNSTONE);
    kit.prism([thRing], fl + 2.4, eave + 0.4, TOWN_BRICK, { top: TOWN_SLATE });
    // Tall Romanesque window courses on Town Hall masonry walls (photo 01)
    const thCcw = ringArea(thRing) < 0;
    for (let i = 0; i < thRing.length; i++) {
      const [ax, az] = thRing[i]!, [bx, bz] = thRing[(i + 1) % thRing.length]!;
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 4) continue;
      const dx = bx - ax, dz = bz - az;
      const nx = (-dz / len) * (thCcw ? 1 : -1) * 0.08, nz = (dx / len) * (thCcw ? 1 : -1) * 0.08;
      const bays = Math.max(2, Math.round(len / 3.8));
      for (const [y0, y1] of [[fl + 0.8, fl + 2.3], [fl + 5.0, fl + 9.8]] as const) {
        if (thCcw) kit.wall(ax + nx, az + nz, bx + nx, bz + nz, y0, y1, { ...STORE, fit: [bays, 1] });
        else kit.wall(bx + nx, bz + nz, ax + nx, az + nz, y0, y1, { ...STORE, fit: [bays, 1] });
      }
    }
    // Steep gabled red-slate roof crown & three gabled brick dormers sitting flush on main block
    kit.roof({ x0: tcx - 9.2, x1: tcx + 9.2, z0: tz0, z1: tz1, eave: eave - 0.1, ridge: fl + 20.5, along: 'z', ends: ['gable', 'gable'], surface: 'slate', color: 0x9b574f, gableWall: TOWN_BRICK, overhang: 0.4 });
    for (const dz of [-7, 0, 7]) {
      kit.box([tcx - 10.6, eave - 2.0, tcz + dz - 2.2], [tcx - 6.8, eave + 3.4, tcz + dz + 2.2], TOWN_BRICK, { skip: ['bottom'] });
      kit.pyramid(tcx - 8.7, tcz + dz, 4.4, 4.4, eave + 3.4, eave + 5.8, TOWN_SLATE);
    }
    // Iconic northwest square corner Clock Tower + Red Pyramid Spire + Weathervane (photo 01 left)
    const tx = tx0 + 3.4, tz = tz1 - 3.4;
    const tShaft = fl + 22.8;
    kit.box([tx - 3.0, ft, tz - 3.0], [tx + 3.0, tShaft, tz + 3.0], TOWN_BRICK);
    kit.box([tx - 3.1, fl + 15.8, tz - 3.1], [tx + 3.1, fl + 16.4, tz + 3.1], BROWNSTONE);
    kit.pyramid(tx, tz, 6.4, 6.4, tShaft, tShaft + 7.2, TOWN_SLATE);
    kit.beam([tx, tShaft + 7.0, tz], [tx, tShaft + 9.2, tz], 0.08, GOLD);
    for (const n of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]] as const) {
      kit.decal('clock', [tx + n[0] * 3.05, tShaft - 2.2, tz + n[2] * 3.05], [...n], 2.5, 2.5);
    }
  }

  // 2. Grace Episcopal Church (way/217242512)
  const gcRing = site.footprints['way/217242512']?.polygon[0];
  if (gcRing?.length) {
    const t = groundRange(site.ground, samplePoints(gcRing, 4));
    const fl = t.max, ft = t.min - 1.2, eave = fl + 8.6;
    const [, gz] = ringCentre(gcRing);
    const gcXs = gcRing.map(p => p[0]), gcZs = gcRing.map(p => p[1]);
    const gx0 = Math.min(...gcXs) + 1.2, gx1 = Math.max(...gcXs) - 1.2;
    const gz0 = Math.min(...gcZs) + 1.2, gz1 = Math.max(...gcZs) - 1.2;
    kit.prism([gcRing], ft, eave, GRANITE);
    kit.roof({ x0: gx0, x1: gx1, z0: gz0, z1: gz1, eave, ridge: fl + 16.8, along: 'x', ends: ['gable', 'gable'], surface: 'slate', color: 0x62666e, gableWall: GRANITE, overhang: 0.35 });
    // Gothic west rose & lancet arch windows facing Spring / Town Common (photo 06 right)
    kit.decal('rose', [gx0 - 0.1, fl + 10.6, gz], [-1, 0, 0], 3.2, 3.2);
    kit.decal('portal', [gx0 - 0.1, fl + 2.2, gz], [-1, 0, 0], 2.6, 4.2);
    // Tall square stone Bell Tower & slender octagonal/pyramid spire (photo 06 right)
    const sx = gx0 + 2.8, sz = gz1 - 2.8, sTop = fl + 19.5;
    kit.box([sx - 2.6, ft, sz - 2.6], [sx + 2.6, sTop, sz + 2.6], GRANITE);
    kit.decal('arch', [sx - 2.65, fl + 15.8, sz], [-1, 0, 0], 1.4, 3.2);
    kit.decal('clock', [sx - 2.65, fl + 11.8, sz], [-1, 0, 0], 2.0, 2.0);
    kit.pyramid(sx, sz, 4.8, 4.8, sTop, sTop + 10.5, SLATE);
  }

  // 3. Bangs Community Center (way/217242605) & Common PVTA Black Glass Shelter (photo 03 right)
  const bcRing = site.footprints['way/217242605']?.polygon[0];
  if (bcRing?.length) {
    const t = groundRange(site.ground, samplePoints(bcRing, 4));
    const fl = t.max, ft = t.min - 1.2;
    kit.prism([bcRing], ft, fl + 3.6, STORE);
    kit.prism([bcRing], fl + 3.6, fl + 9.2, BANGS_BRICK);
    kit.prism([bcRing], fl + 9.2, fl + 10.9, CONCRETE, { top: SLATE });
  }

  // PVTA Black Bus Shelter on South Pleasant St curb edge west of Town Hall (photo 01 & 03)
  if (thRing?.length) {
    const [tcx, tcz] = ringCentre(thRing);
    const sx = tcx - 21, sz = tcz + 16;
    const sg = site.ground(sx, sz);
    kit.box([sx - 1.8, sg - 0.3, sz - 1.2], [sx + 1.8, sg + 0.08, sz + 1.2], CONCRETE, { skip: ['bottom'] });
    for (const dx of [-1.5, 1.5]) for (const dz of [-0.9, 0.9]) {
      kit.beam([sx + dx, sg, sz + dz], [sx + dx, sg + 2.3, sz + dz], 0.08, IRON);
    }
    kit.box([sx - 1.6, sg + 0.1, sz + 0.85], [sx + 1.6, sg + 2.25, sz + 0.95], { ...STORE, fit: [2, 1] });
    kit.pyramid(sx, sz, 3.6, 2.4, sg + 2.3, sg + 3.1, IRON);
  }

  void ringArea;
  void ((): Ring | undefined => undefined);
};

export default build;
