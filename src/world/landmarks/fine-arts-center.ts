import { clipRing, groundRange, ringArea, samplePoints, type LandmarkBuilder, type Paint, type Ring, type V3 } from './kit';

/**
 * Fine Arts Center / Bromery Center for the Arts (Kevin Roche, 1974). A
 * 200 m concrete "bridge" bar raised on paired piers along the south side,
 * crowned by a sawtooth of tilted (now solar) panels, with the beige concrete
 * masses of the concert hall, theatre fly towers and galleries stepping down
 * toward Campus Pond on the north.
 *
 * Local frame: +X east along the bar, +Z south. The pond lies toward -Z.
 */

const CONCRETE: Paint = { surface: 'concrete', color: 0xf4efe4 };
const ROOF: Paint = { surface: 'concrete', color: 0xb5ad9f };
const SHADOW: Paint = { surface: 'plain', color: 0x6f6a62 };
const PANEL: Paint = { surface: 'curtain', color: 0x4a5a86 };
const GLASS: Paint = { surface: 'curtain', color: 0x7d8a92 };
const UP: V3 = [0, 1, 0];

const BAR = { x0: -98, x1: 98.5, z0: 19.6, z1: 32.6, under: 8.6, top: 15.6, peak: 18.4 };

const build: LandmarkBuilder = (kit, site) => {
  const outline: Ring = site.footprints['way/30698359']?.polygon[0] ?? [[-100, -40], [100, -40], [100, 32], [-100, 32]];
  const range = groundRange(site.ground, samplePoints(outline, 6));
  const footing = range.min - 1;

  // --- Masses north of the bar: a two-storey concrete base following the mapped outline.
  const masses = clipRing(outline, 0, -1, -BAR.z0);
  const base = 9.5;
  kit.prism([masses], footing, base, CONCRETE, { top: ROOF });
  kit.solidRing(masses);

  // Taller blocks over the base: concert hall, fly towers, east theatre, west galleries.
  const block = (x0: number, x1: number, z0: number, z1: number, h: number, slope = 0, paint: Paint = CONCRETE) => {
    kit.box([x0, base - 0.5, z0], [x1, h - slope, z1], paint, { skip: ['top', 'bottom'] });
    if (slope) {
      // Roof rising toward the bar, as the hall's raked seating does.
      kit.poly([[x0, h - slope, z0], [x0, h, z1], [x1, h, z1], [x1, h - slope, z0]], ROOF, UP);
      kit.poly([[x0, h - slope, z0], [x0, h - slope, z1], [x0, h, z1]], paint, [-1, 0, 0]);
      kit.poly([[x1, h - slope, z0], [x1, h, z1], [x1, h - slope, z1]], paint, [1, 0, 0]);
      kit.wall(x0, z1, x1, z1, h - slope, h, paint);
    } else {
      kit.poly([[x0, h, z0], [x0, h, z1], [x1, h, z1], [x1, h, z0]], ROOF, UP);
    }
  };
  block(-20, 30, -26, 14, 23, 6);          // concert hall
  block(33, 54, -18, 6, 29.5);              // concert hall fly tower
  block(-8, 16, 14, BAR.z0, 15.5);          // lobby link under the bar
  block(70, 101, -57, -18, 17.5);           // east theatre wing
  block(73, 88, -46, -26, 25.5);            // theatre fly tower
  block(-100, -76, -41, -8, 15, 3.5);       // west gallery wing
  block(-58, -30, -26, -6, 13.5, 2.5);      // studio block
  // Gallery glazing and deep recessed bays on every pond-facing wall of the base.
  const ccw = ringArea(masses) > 0 ? masses.slice().reverse() : masses;
  for (let i = 0; i < ccw.length; i++) {
    const [ax, az] = ccw[i]!, [bx, bz] = ccw[(i + 1) % ccw.length]!;
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 9) continue;
    const ux = (bx - ax) / length, uz = (bz - az) / length, nx = -uz, nz = ux;
    if (nz > -0.7) continue;
    const at = (t: number, out: number): [number, number] => [ax + ux * t + nx * out, az + uz * t + nz * out];
    // Seat the gallery glazing on the ground in front of each wall, which falls toward the pond.
    const g = Math.max(site.ground(ax, az), site.ground(bx, bz));
    const [p0, p1] = [at(1.5, 0.05), at(length - 1.5, 0.05)];
    kit.wall(p0[0], p0[1], p1[0], p1[1], g + 0.5, g + 3.6, { ...GLASS, fit: [Math.round(length / 1.6), 1] });
    kit.wall(p0[0], p0[1], p1[0], p1[1], g + 3.6, g + 4.3, SHADOW);
  }
  kit.wall(-19, -26.1, 29, -26.1, 10, 12.5, GLASS);
  kit.wall(70.5, -57.1, 100.5, -57.1, 2, 6, { surface: 'storefront', fit: [10, 1], glow: 0.15 });

  // Vertical concrete pilasters framing the concert hall & fly tower so afternoon light carves relief.
  for (const px of [-16, -4, 8, 20]) {
    kit.box([px, base, -26.9], [px + 1.3, 18.2, -25.8], CONCRETE);
  }
  kit.box([-20.8, 15.8, -27.2], [30.8, 17.0, -25.6], CONCRETE);
  kit.box([-20.8, 15.2, -27.1], [30.8, 15.8, -25.7], SHADOW);

  // Cantilevered upper studio brow & north gallery overhang + terraced amphitheater steps toward Campus Pond.
  kit.box([-59, 10.6, -28.0], [-29, 11.4, -25.8], CONCRETE);
  kit.box([-59, 9.6, -27.6], [-29, 10.6, -25.8], SHADOW);
  const pg = site.ground(4, -36);
  for (let step = 0; step < 6; step++) {
    const zNear = -26.2 - step * 2.5;
    const zFar = zNear - 2.5;
    const topY = pg + 2.8 - step * 0.48;
    kit.box([-24, footing, zFar], [32, topY, zNear], CONCRETE, { top: ROOF });
  }
  kit.box([-26.5, footing, -41.2], [-24.0, pg + 3.2, -26.0], CONCRETE, { top: ROOF });
  kit.box([32.0, footing, -41.2], [34.5, pg + 3.2, -26.0], CONCRETE, { top: ROOF });

  // --- The bar, raised on paired piers with deeper cantilevered soffit shadow.
  const { x0, x1, z0, z1, under, top, peak } = BAR;
  kit.box([x0, under, z0], [x1, top, z1], CONCRETE, { skip: ['top', 'bottom'] });
  kit.poly([[x0, under, z0], [x1, under, z0], [x1, under, z1], [x0, under, z1]], SHADOW, [0, -1, 0]);
  // Shaded soffit band under both bridge lips.
  kit.wall(x0, z1 + 0.04, x1, z1 + 0.04, under, under + 0.85, SHADOW);
  kit.wall(x1, z0 - 0.04, x0, z0 - 0.04, under, under + 0.85, SHADOW);
  const bays = 16, bay = (x1 - x0) / bays;
  for (let i = 0; i <= bays; i++) {
    const x = x0 + i * bay;
    for (const z of [z0 + 1.2, z1 - 2.6]) {
      if (i > 0 && i < bays && i % 2) continue;
      kit.box([x - (i === 0 ? 0 : 0.8), footing, z], [x + (i === bays ? 0 : 0.8), under, z + 1.4], CONCRETE);
    }
  }
  // Sawtooth: one south-facing panel per bay between concrete fins.
  for (let i = 0; i < bays; i++) {
    const a = x0 + i * bay + 0.6, b = x0 + (i + 1) * bay - 0.6;
    kit.poly([[a, top, z1 - 0.4], [b, top, z1 - 0.4], [b, peak, z0 + 0.6], [a, peak, z0 + 0.6]], PANEL, UP);
  }
  for (let i = 0; i <= bays; i++) {
    const x = x0 + i * bay;
    const xa = i === 0 ? x : x - 0.6, xb = i === bays ? x : x + 0.6;
    for (const [fx, n] of [[xa, -1], [xb, 1]] as const) {
      kit.poly([[fx, top, z1 - 0.4], [fx, top, z0], [fx, peak + 0.3, z0]], CONCRETE, [n, 0, 0]);
    }
    kit.poly([[xa, peak + 0.3, z0], [xb, peak + 0.3, z0], [xb, top, z1 - 0.4], [xa, top, z1 - 0.4]], CONCRETE, UP);
  }
  kit.wall(x1, z0, x0, z0, top, peak + 0.3, CONCRETE);
  // Glazed lobbies tucked under the bar, with the sign on the south face.
  kit.box([-30, footing, z0 + 3], [14, under, z1 - 3.5], { surface: 'curtain', color: 0xbfc7cb }, { skip: ['bottom', 'top'] });
  kit.box([42, footing, z0 + 3], [60, under, z1 - 3.5], { surface: 'curtain', color: 0xbfc7cb }, { skip: ['bottom', 'top'] });
  kit.solidBox(-30, z0 + 3, 14, z1 - 3.5);
  kit.solidBox(42, z0 + 3, 60, z1 - 3.5);
  kit.decal('facSign', [-8, under + 2.6, z1], [0, 0, 1], 15, 1.6);

  // Rooftop photovoltaic solar array along the South-facing BAR slope (visible from Haigis Mall).
  const solarPanel: Paint = { surface: 'curtain', color: 0x1d2b3c };
  for (let bx = -88; bx <= 66; bx += 26) {
    const sx0 = bx, sx1 = bx + 22;
    kit.quad(
      [sx0, top + 0.42, z1 - 0.9], [sx1, top + 0.42, z1 - 0.9],
      [sx1, peak - 0.05, z1 - 5.5], [sx0, peak - 0.05, z1 - 5.5],
      solarPanel,
    );
  }
  // Colonnade pier base plinths & gallery banner frames on the Haigis Mall entrance terrace.
  const basePlinth: Paint = { surface: 'concrete', color: 0xc2bdb2 };
  const bannerRed: Paint = { surface: 'plain', color: 0xa6342a };
  const bannerBlue: Paint = { surface: 'plain', color: 0x2d5878 };
  const lobbyFloor = site.ground(-8, 24);
  for (let px = -92; px <= 92; px += 23) {
    const pg = site.ground(px, z1 - 0.7);
    kit.box([px - 1.0, footing, z1 - 1.55], [px + 1.0, pg + 0.55, z1 + 0.15], basePlinth);
  }
  kit.box([-22.0, lobbyFloor + 1.1, z0 + 2.75], [-17.5, lobbyFloor + 4.8, z0 + 3.05], bannerRed);
  kit.box([9.5, lobbyFloor + 1.1, z0 + 2.75], [13.5, lobbyFloor + 4.8, z0 + 3.05], bannerBlue);

  // Sloped concrete entry ramp & cantilevered upper gallery brow on the west end (photo 03).
  const rw = site.ground(-70, -8);
  const rampLoY = Math.min(site.ground(-92, 12), rw) + 0.1;
  const rampHiY = base - 2.2;
  kit.poly([[-92, rampLoY, 13.5], [-66, rampHiY, 13.5], [-66, rampHiY, 16.5], [-92, rampLoY, 16.5]], ROOF, UP);
  kit.poly([[-92, rampLoY, 16.5], [-66, rampHiY, 16.5], [-66, rampHiY + 1.1, 16.5], [-92, rampLoY + 1.1, 16.5]], CONCRETE, [0, 0, 1]);
  kit.poly([[-92, rampLoY, 13.5], [-92, rampLoY + 1.1, 13.5], [-66, rampHiY + 1.1, 13.5], [-66, rampHiY, 13.5]], CONCRETE, [0, 0, -1]);
  kit.box([-78, footing, 13.6], [-76.8, (rampLoY + rampHiY) * 0.5, 16.4], CONCRETE);

  // Reflecting pools, paved plaza apron, and Corten steel plaza sculpture (photo 11).
  const g = site.ground(-14, 38);
  const poolWater: Paint = { surface: 'plain', color: 0x37474d };
  const corten: Paint = { surface: 'terracottaBrick', color: 0x7d3a26 };
  // West triangular reflecting pool + concrete curb.
  kit.poly([[-66, g + 0.08, 33.5], [-20, g + 0.08, 33.5], [-26, g + 0.08, 43.0]], poolWater, UP);
  kit.box([-66, g - 0.15, 33.2], [-20, g + 0.28, 33.6], CONCRETE);

  // Grand Haigis Mall entry stair landing + wide concrete plaza bollards (z 34..43).
  kit.box([-44, footing, 33.6], [10, g + 0.24, 38.6], { surface: 'pavers', color: 0xcac3b6 }, { top: { surface: 'pavers', color: 0xd4cdc0 } });
  kit.box([-40, footing, 38.6], [6, g + 0.12, 40.6], { surface: 'concrete', color: 0xc8c2b6 });
  for (let bx = -54; bx <= 10; bx += 6.4) {
    kit.box([bx - 0.35, footing, 42.2], [bx + 0.35, g + 0.78, 42.9], basePlinth);
  }
  // East rectangular reflecting pool.
  kit.box([14, g - 0.4, 33.5], [56, g + 0.25, 42.5], CONCRETE, { top: poolWater });
  kit.poly([[14, g + 0.26, 33.5], [56, g + 0.26, 33.5], [56, g + 0.26, 33.9], [14, g + 0.26, 33.9]], CONCRETE, UP);
  // Iconic Three-Legged Corten Steel Sculpture on the south plaza.
  const sg = site.ground(-10, 40);
  kit.beam([-11.6, sg, 41.2], [-10.0, sg + 4.8, 40.0], 0.85, corten);
  kit.beam([-8.4, sg, 41.0], [-10.0, sg + 4.8, 40.0], 0.85, corten);
  kit.beam([-10.1, sg, 38.4], [-10.0, sg + 5.5, 40.2], 1.0, corten);
};

export default build;
