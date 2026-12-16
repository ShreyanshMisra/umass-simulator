import { groundRange, samplePoints, scaleRing, type LandmarkBuilder, type Paint, type Ring } from './kit';

/**
 * SPHHS Hub — pale tan/light-grey precast concrete upper volume floating on open
 * structural columns over a recessed smoked-glass ground lobby, articulated with
 * regular vertical window bays and a subtle slate-blue upper coping accent.
 */

const PRECAST: Paint = { surface: 'concrete', color: 0xdedad0 };
const PRECAST_PILOTIS: Paint = { surface: 'concrete', color: 0xcbc6ba };
const SLATE_ACCENT: Paint = { surface: 'metalRoof', color: 0x3b5166 };
const COPPER_BASE: Paint = { surface: 'massTimber', color: 0x9c603e };
const VERTICAL_GLASS: Paint = { surface: 'curtain', color: 0x2b3d4c };
const LOBBY_GLASS: Paint = { surface: 'warmGlass', color: 0x283846, glow: -0.25 };
const DARK_SOFFIT: Paint = { surface: 'concrete', color: 0x5c6066 };
const ROOF_MAT: Paint = { surface: 'concrete', color: 0xc8c5be };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/1482052846']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 3));
  const floor = terrain.max;
  const doorG = site.ground(5.815, 13.837);
  const footing = terrain.min - 1.2;

  const lobbyTop = floor + 4.4;
  const wingTop = floor + 14.2;

  // 1. Deeply Recessed Ground-Floor Glazed Lobby + Exposed Structural Concrete Pilotis
  const lobbyRing: Ring = [
    [16.4, -11.4], [-26.2, -11.4], [-26.2, -4.4], [3.6, 8.8], [3.6, 13.6], [16.4, 13.6],
  ];
  kit.prism([lobbyRing], footing, lobbyTop, LOBBY_GLASS, { top: ROOF_MAT });
  kit.box([6.6, footing, 13.6], [17.4, lobbyTop, 21.4], COPPER_BASE);

  // Clean structural pilotis columns supporting the cantilevered upper volumes along street (-X) and plaza (+Z)
  for (const [cx, cz] of [
    [-27.2, -12.4], [-27.2, -3.2], [-21.0, -0.5], [-13.5, 2.8], [-5.5, 6.4], [2.5, 10.0],
    [17.2, -12.4], [17.2, 0.0], [17.2, 12.0], [-19.0, -12.4], [-9.0, -12.4], [3.0, -12.4],
  ] as const) {
    kit.box([cx - 0.35, footing, cz - 0.35], [cx + 0.35, lobbyTop, cz + 0.35], PRECAST_PILOTIS);
  }
  kit.decal('door', [5.8, doorG + 1.45, 13.65], [0.35, 0, 1], 2.6, 2.8);

  // 2. Cantilevered Pale Precast Concrete Upper Block Floating Above Pilotis
  const upperBar: Ring = [
    [17.6, -12.8], [-27.8, -12.8], [-27.8, -2.8], [4.5, 11.4], [4.5, 24.8], [17.6, 24.8],
  ];
  kit.prism([upperBar], lobbyTop - 0.25, lobbyTop + 0.25, DARK_SOFFIT, { top: ROOF_MAT, bottom: DARK_SOFFIT });
  kit.prism([upperBar], lobbyTop + 0.25, wingTop - 0.7, PRECAST, { top: ROOF_MAT });
  kit.prism([scaleRing(upperBar, 1.006)], wingTop - 0.7, wingTop, SLATE_ACCENT, { top: ROOF_MAT });

  // 3. Regular Vertical Window Bays + Precast Mullions Wrapping Diagonal Street & Side Elevations
  const gx0 = -26.8, gz0 = -2.4, gx1 = 4.2, gz1 = 11.1;
  const dx = gx1 - gx0, dz = gz1 - gz0;
  const len = Math.hypot(dx, dz), tx = dx / len, tz = dz / len, nx = -tz, nz = tx;
  // Continuous window glazing set flush just outside diagonal face, divided into crisp vertical bays
  kit.wall(gx0 + nx * 0.1, gz0 + nz * 0.1, gx1 + nx * 0.1, gz1 + nz * 0.1, lobbyTop + 1.3, wingTop - 1.5, { ...VERTICAL_GLASS, fit: [10, 2] });
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const mx = gx0 + dx * t + nx * 0.18, mz = gz0 + dz * t + nz * 0.18;
    kit.box([mx - 0.2, lobbyTop + 0.3, mz - 0.2], [mx + 0.2, wingTop - 0.7, mz + 0.2], PRECAST);
  }
  kit.wall(gx0 + nx * 0.12, gz0 + nz * 0.12, gx1 + nx * 0.12, gz1 + nz * 0.12, lobbyTop + 5.2, lobbyTop + 6.0, PRECAST);

  // Vertical window slots along West (-X = -27.8) & North (-Z = -12.8) street faces
  for (const z of [-10.5, -7.2, -4.4]) {
    kit.wall(-27.88, z - 0.85, -27.88, z + 0.85, lobbyTop + 1.3, wingTop - 1.5, VERTICAL_GLASS);
  }
  for (let x = -23; x <= 14; x += 4.6) {
    kit.wall(x + 0.9, -12.88, x - 0.9, -12.88, lobbyTop + 1.3, wingTop - 1.5, VERTICAL_GLASS);
  }
  for (const z of [14.0, 18.0, 22.0]) {
    kit.wall(4.42, z - 0.85, 4.42, z + 0.85, lobbyTop + 1.3, wingTop - 1.5, VERTICAL_GLASS);
  }

  // Entrance canopy & low concrete courtyard seat walls.
  kit.box([3.8, doorG + 3.6, 13.4], [8.8, doorG + 4.05, 16.0], SLATE_ACCENT, { skip: [] });
  for (const x of [-12, -9]) kit.seat(x, floor + 0.65, 10.35, 0);
  kit.seat(-19, floor + 0.65, 5.65, 0);
  kit.box([-14.0, footing, 9.2], [-6.5, floor + 0.65, 10.6], ROOF_MAT);
  kit.box([-22.0, footing, 4.5], [-16.0, floor + 0.65, 5.9], ROOF_MAT);
};

export default build;
