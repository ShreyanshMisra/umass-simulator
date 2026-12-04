import { groundRange, ringArea, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

/**
 * Manning College of Information & Computer Sciences (CICS) Building & Laboratories.
 * Features the curved/prow silver corrugated 3-storey wing on a charcoal plinth,
 * dark charcoal finned connecting wing on timber colonnade, warm mass-timber
 * 3-storey glazed entrance atrium with flat canopy, and adjoining precast/concrete
 * existing Computer Science Building (`way/51650200`).
 */

const silverRibs: Paint = { surface: 'metalRoof', color: 0xe6eaee };
const darkCharcoal: Paint = { surface: 'zincPanel', color: 0x565b61 };
const plinthMat: Paint = { surface: 'granite', color: 0x5c6066 };
const csPrecast: Paint = { surface: 'concrete', color: 0xe3dfd6 };
const concrete: Paint = { surface: 'concrete', color: 0xd6d2c8 };
const timber: Paint = { surface: 'massTimber', color: 0xd4965c };
const glass: Paint = { surface: 'warmGlass', color: 0x8aa7b8, glow: -0.25 };
const darkGlass: Paint = { surface: 'curtain', color: 0x4b6372 };
const roofMat: Paint = { surface: 'concrete', color: 0xc8ccd0 };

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
  // Right-hand normal of (ax->bx) is (-dz, dx). Flip if outwardSign < 0.
  const nx = (-dz / len) * outwardSign * inset;
  const nz = (dx / len) * outwardSign * inset;
  if (outwardSign > 0) {
    kit.wall(ax + nx, az + nz, bx + nx, bz + nz, y0, y1, paint);
  } else {
    kit.wall(bx + nx, bz + nz, ax + nx, az + nz, y0, y1, paint);
  }
}

const build: LandmarkBuilder = (kit, site) => {
  const labsRing = site.footprints['way/1456797029']!.polygon[0]!;
  const csRing = site.footprints['way/51650200']!.polygon[0]!;
  const terrain = groundRange(site.ground, [...samplePoints(labsRing, 4), ...samplePoints(csRing, 5)]);
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  const plinthTop = floor + 3.6;
  const labsTop = floor + 13.4;
  const csTop = floor + 13.8;

  // 1. Existing Computer Science Building (way/51650200): pale concrete + horizontal dark glass bands (photo 01 right).
  kit.prism([csRing], footing, csTop, csPrecast, { top: roofMat });
  const csOutSign = ringArea(csRing) < 0 ? 1 : -1;
  for (let i = 0; i < csRing.length; i++) {
    const [ax, az] = csRing[i]!;
    const [bx, bz] = csRing[(i + 1) % csRing.length]!;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 10) continue;
    for (const wy of [floor + 3.8, floor + 8.8]) {
      ringWall(kit, ax, az, bx, bz, wy, wy + 2.4, { ...darkGlass, fit: [Math.max(2, Math.round(len / 3.2)), 1] }, csOutSign);
    }
  }

  // 2. New CICS Laboratories Expansion (way/1456797029): charcoal plinth + silver corrugated upper mass (photos 01 & 02).
  kit.prism([labsRing], footing, plinthTop, plinthMat);
  kit.prism([labsRing], plinthTop, labsTop, silverRibs, { top: roofMat });
  const labsOutSign = ringArea(labsRing) < 0 ? 1 : -1;

  for (let i = 0; i < labsRing.length; i++) {
    const [ax, az] = labsRing[i]!;
    const [bx, bz] = labsRing[(i + 1) % labsRing.length]!;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 7) continue;
    // Skip edges occluded inside CS building or occupied by finned wing & atrium ([1..5]).
    const midX = (ax + bx) * 0.5, midZ = (az + bz) * 0.5;
    if (midZ < -8 && midX < 18) continue;

    // Upper 2 stories horizontal ribbon glazing.
    for (const wy of [floor + 4.9, floor + 9.1]) {
      ringWall(kit, ax, az, bx, bz, wy, wy + 2.6, { ...glass, fit: [Math.max(2, Math.round(len / 3.2)), 1] }, labsOutSign);
    }
    // Ground-floor dark storefront windows around prow & plaza edges.
    if (midZ > -5) {
      ringWall(kit, ax, az, bx, bz, floor + 0.4, plinthTop - 0.5, { ...darkGlass, fit: [Math.max(2, Math.round(len / 3.5)), 1] }, labsOutSign);
    }
  }

  // Timber portal frame trim around plaza ground-floor lounge bay (photo 02 lower right).
  ringWall(kit, -30.8, 2.5, -39.6, 18.4, plinthTop - 0.35, plinthTop - 0.05, timber, labsOutSign, 0.16);

  // 3. Dark Charcoal Finned Connecting Wing on Timber Colonnade (photos 01 & 02 left)
  const finOut = 0.18;
  const fx0 = -12.9, fz0 = -28.9, fx1 = -24.3, fz1 = -8.5;
  const fdx = fx1 - fx0, fdz = fz1 - fz0, flen = Math.hypot(fdx, fdz);
  // Outward normal facing plaza (-X, -Z): right of (fx0->fx1) = (-fdz, fdx)
  const fnx = -fdz / flen, fnz = fdx / flen;
  const finWing: Ring = [
    [-24.3 + fnx * finOut, -8.5 + fnz * finOut],
    [-12.9 + fnx * finOut, -28.9 + fnz * finOut],
    [1.1, -20.6],
    [-10.0, -0.5],
  ];
  kit.prism([finWing], plinthTop, labsTop + 0.6, darkCharcoal, { top: roofMat });
  // Ground-floor recessed glass lobby + 5 warm mass-timber colonnade piers under finned overhang.
  kit.wall(-13.8, -27.2, -23.4, -10.2, floor + 0.1, plinthTop, { ...darkGlass, fit: [5, 1] });
  // Glazed upper curtain wall facing plaza (behind fins).
  kit.wall(fx0 + fnx * (finOut + 0.08), fz0 + fnz * (finOut + 0.08), fx1 + fnx * (finOut + 0.08), fz1 + fnz * (finOut + 0.08),
    plinthTop + 0.5, labsTop - 0.5, { ...glass, fit: [8, 2] });
  // 11 crisp projecting vertical charcoal fins + lower timber posts.
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const bx = fx0 + fdx * t, bz = fz0 + fdz * t;
    const px = bx + fnx * (finOut + 0.35), pz = bz + fnz * (finOut + 0.35);
    kit.box([px - 0.12, plinthTop, pz - 0.12], [px + 0.12, labsTop + 0.65, pz + 0.12], darkCharcoal);
    if (i % 2 === 1) {
      kit.box([bx + fnx * 0.15 - 0.16, footing, bz + fnz * 0.15 - 0.16],
              [bx + fnx * 0.15 + 0.16, plinthTop, bz + fnz * 0.15 + 0.16], timber);
    }
  }

  // 4. Warm Mass-Timber 3-Storey Glazed Entrance Atrium + Flat Canopy (photos 01 & 02 center)
  const atrium: Ring = [
    [-24.2, -3.5], [-10.0, -0.5], [-4.5, -10.2], [-18.5, -13.2],
  ];
  kit.prism([atrium], footing, labsTop - 0.2, timber, { top: roofMat });
  // Full-height 3-storey glazed plaza facade facing -X into the courtyard.
  kit.wall(-24.3, -8.5, -24.0, 2.0, floor + 0.2, labsTop - 0.6, { ...glass, fit: [4, 3] });
  // Timber transom mullions across atrium height.
  for (const my of [floor + 4.4, floor + 8.6, floor + 12.6]) {
    kit.box([-24.45, my, -8.6], [-23.95, my + 0.22, 2.1], timber);
  }
  // Projecting dark-charcoal flat entrance canopy with visible underside.
  kit.box([-26.6, floor + 3.4, -5.0], [-23.7, floor + 3.85, 1.5], darkCharcoal, { skip: [] });
  kit.decal('door', [-24.35, floor + 1.5, -1.8], [-1, 0, 0], 2.8, 3.0);

  // 5. East Courtyard Concrete Bench / Seat Wall (photo 02 foreground)
  for (const z of [-8,-5,-2,1]) kit.seat(-36.85,floor+0.65,z,Math.PI/2);
  kit.box([-38.0, footing, -10.0], [-36.6, floor + 0.65, 4.0], concrete);
};

export default build;
