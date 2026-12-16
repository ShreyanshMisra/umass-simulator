import { groundRange, ringArea, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

/**
 * Manning College of Information & Computer Sciences (CICS) — dark charcoal /
 * deep slate-grey uniform architectural cladding with crisp vertical mullion
 * rhythm on smoked ribbon glazing, subtle jogged bays, warm timber atrium core,
 * and ground-floor entrance canopy + doors.
 */

const SLATE_PANEL: Paint = { surface: 'zincPanel', color: 0x484d54 };
const SLATE_TRIM: Paint = { surface: 'metalRoof', color: 0x3b4047 };
const PLINTH_MAT: Paint = { surface: 'granite', color: 0x40444a };
const CS_PRECAST: Paint = { surface: 'concrete', color: 0xd0ccc2 };
const CONCRETE: Paint = { surface: 'concrete', color: 0xc2beb4 };
const TIMBER: Paint = { surface: 'massTimber', color: 0xb87e4c };
const GLASS: Paint = { surface: 'curtain', color: 0x263542 };
const LOBBY_GLASS: Paint = { surface: 'warmGlass', color: 0x2c3c49, glow: -0.2 };
const MULLION: Paint = { surface: 'metalRoof', color: 0x6c737c };
const ROOF_MAT: Paint = { surface: 'concrete', color: 0x8d9298 };

function ringWall(
  kit: Parameters<LandmarkBuilder>[0],
  ax: number, az: number, bx: number, bz: number,
  y0: number, y1: number,
  paint: Paint,
  outwardSign: number,
  inset = 0.08,
) {
  const dx = bx - ax, dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 0.2) return;
  const nx = (-dz / len) * outwardSign * inset;
  const nz = (dx / len) * outwardSign * inset;
  if (outwardSign > 0) kit.wall(ax + nx, az + nz, bx + nx, bz + nz, y0, y1, paint);
  else kit.wall(bx + nx, bz + nz, ax + nx, az + nz, y0, y1, paint);
}

const build: LandmarkBuilder = (kit, site) => {
  const labsRing = site.footprints['way/1456797029']!.polygon[0]!;
  const csRing = site.footprints['way/51650200']!.polygon[0]!;
  const terrain = groundRange(site.ground, [...samplePoints(labsRing, 4), ...samplePoints(csRing, 5)]);
  const floor = terrain.max;
  const doorG = site.ground(-24.39, -1.8);
  const footing = terrain.min - 1.2;

  const plinthTop = floor + 3.6;
  const labsTop = floor + 13.4;
  const csTop = floor + 13.8;

  // 1. Adjoining Computer Science Building (way/51650200)
  kit.prism([csRing], footing, csTop, CS_PRECAST, { top: ROOF_MAT });
  const csOutSign = ringArea(csRing) < 0 ? 1 : -1;
  for (let i = 0; i < csRing.length; i++) {
    const [ax, az] = csRing[i]!;
    const [bx, bz] = csRing[(i + 1) % csRing.length]!;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 10) continue;
    for (const wy of [floor + 3.8, floor + 8.8]) {
      ringWall(kit, ax, az, bx, bz, wy, wy + 2.4, { ...GLASS, fit: [Math.max(2, Math.round(len / 3.2)), 1] }, csOutSign);
    }
  }

  // 2. CICS Building (way/1456797029) — Deep Slate-Grey Cladding + Crisp Vertical Mullions
  kit.prism([labsRing], footing, plinthTop, PLINTH_MAT);
  kit.prism([labsRing], plinthTop, labsTop, SLATE_PANEL, { top: ROOF_MAT });
  const labsOutSign = ringArea(labsRing) < 0 ? 1 : -1;

  for (let i = 0; i < labsRing.length; i++) {
    const [ax, az] = labsRing[i]!;
    const [bx, bz] = labsRing[(i + 1) % labsRing.length]!;
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 7) continue;
    const midX = (ax + bx) * 0.5, midZ = (az + bz) * 0.5;
    if (midZ < -8 && midX < 18) continue;

    // Smoked upper window ribbons + crisp vertical mullions breaking the prow facade
    for (const wy of [floor + 4.9, floor + 9.1]) {
      ringWall(kit, ax, az, bx, bz, wy, wy + 2.6, { ...GLASS, fit: [Math.max(2, Math.round(len / 2.8)), 1] }, labsOutSign);
    }
    const nx = (-dz / len) * labsOutSign * 0.14;
    const nz = (dx / len) * labsOutSign * 0.14;
    const mCount = Math.max(2, Math.floor(len / 3.2));
    for (let k = 1; k < mCount; k++) {
      const mx = ax + dx * (k / mCount) + nx, mz = az + dz * (k / mCount) + nz;
      kit.box([mx - 0.08, plinthTop, mz - 0.08], [mx + 0.08, labsTop, mz + 0.08], MULLION);
    }
    if (midZ > -5) {
      ringWall(kit, ax, az, bx, bz, floor + 0.4, plinthTop - 0.5, { ...LOBBY_GLASS, fit: [Math.max(2, Math.round(len / 3.5)), 1] }, labsOutSign);
    }
  }

  ringWall(kit, -30.8, 2.5, -39.6, 18.4, plinthTop - 0.35, plinthTop - 0.05, TIMBER, labsOutSign, 0.16);

  // 3. Dark Charcoal Finned Connecting Wing + Timber Colonnade
  const finOut = 0.18;
  const fx0 = -12.9, fz0 = -28.9, fx1 = -24.3, fz1 = -8.5;
  const fdx = fx1 - fx0, fdz = fz1 - fz0, flen = Math.hypot(fdx, fdz);
  const fnx = -fdz / flen, fnz = fdx / flen;
  const finWing: Ring = [
    [-24.3 + fnx * finOut, -8.5 + fnz * finOut],
    [-12.9 + fnx * finOut, -28.9 + fnz * finOut],
    [1.1, -20.6], [-10.0, -0.5],
  ];
  kit.prism([finWing], plinthTop, labsTop + 0.6, SLATE_PANEL, { top: ROOF_MAT });
  kit.wall(-13.8, -27.2, -23.4, -10.2, floor + 0.1, plinthTop, { ...LOBBY_GLASS, fit: [5, 1] });
  kit.wall(fx0 + fnx * (finOut + 0.08), fz0 + fnz * (finOut + 0.08), fx1 + fnx * (finOut + 0.08), fz1 + fnz * (finOut + 0.08),
    plinthTop + 0.5, labsTop - 0.5, { ...GLASS, fit: [8, 2] });
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const bx = fx0 + fdx * t, bz = fz0 + fdz * t;
    const px = bx + fnx * (finOut + 0.35), pz = bz + fnz * (finOut + 0.35);
    kit.box([px - 0.12, plinthTop, pz - 0.12], [px + 0.12, labsTop + 0.65, pz + 0.12], SLATE_TRIM);
    if (i % 2 === 1) {
      kit.box([bx + fnx * 0.15 - 0.16, footing, bz + fnx * 0 + fnz * 0.15 - 0.16],
        [bx + fnx * 0.15 + 0.16, plinthTop, bz + fnz * 0.15 + 0.16], TIMBER);
    }
  }

  // 4. Timber-Framed Entrance Atrium + Flat Canopy + Glass Doors (ENTRANCES [-24.39, -1.8] clear)
  const atrium: Ring = [[-24.2, -3.5], [-10.0, -0.5], [-4.5, -10.2], [-18.5, -13.2]];
  kit.prism([atrium], footing, labsTop - 0.2, TIMBER, { top: ROOF_MAT });
  kit.wall(-24.3, -8.5, -24.0, 2.0, doorG + 0.2, labsTop - 0.6, { ...LOBBY_GLASS, fit: [4, 3] });
  for (const my of [floor + 4.4, floor + 8.6, floor + 12.6]) {
    kit.box([-24.45, my, -8.6], [-23.95, my + 0.22, 2.1], TIMBER);
  }
  kit.box([-26.8, doorG + 3.55, -5.0], [-23.7, doorG + 4.0, 1.5], SLATE_TRIM, { skip: [] });
  kit.decal('door', [-24.35, doorG + 1.5, -1.8], [-1, 0, 0], 2.8, 3.0);

  // 5. East Courtyard Concrete Bench / Seat Wall
  for (const z of [-8, -5, -2, 1]) kit.seat(-36.85, floor + 0.65, z, Math.PI / 2);
  kit.box([-38.0, footing, -10.0], [-36.6, floor + 0.65, 4.0], CONCRETE);
};

export default build;
