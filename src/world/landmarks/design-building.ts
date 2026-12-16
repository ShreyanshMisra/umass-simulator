import type { LandmarkBuilder, LandmarkKit, Paint, Ring } from './kit';
import { groundRange, ringArea, samplePoints, scaleRing } from './kit';

/**
 * John W. Olver Design Building — cantilevered warm anodized copper/timber upper bars
 * floating above a recessed transparent glass ground lobby, with asymmetrical vertical
 * punched window slots and a dark timber-framed east studio bay.
 */

const COPPER: Paint = { surface: 'copperFins', color: 0xc89f87 };
const COPPER_TRIM: Paint = { surface: 'copperFins', color: 0xad836c };
const SOFFIT: Paint = { surface: 'massTimber', color: 0x7b563c };
const LOBBY_GLASS: Paint = { surface: 'warmGlass', color: 0x2f4352 };
const PUNCH_GLASS: Paint = { surface: 'curtain', color: 0x263847 };
const FRAME_DARK: Paint = { surface: 'metalRoof', color: 0x30343a };
const STONE_BASE: Paint = { surface: 'granite', color: 0x6b6a65 };
const ROOF: Paint = { surface: 'metalRoof', color: 0x9aa0a6 };

function verticalWindows(
  kit: LandmarkKit,
  ax: number, az: number,
  bx: number, bz: number,
  y0: number, y1: number,
  floors: number,
  seed: number,
  cw: boolean,
) {
  const dx = bx - ax, dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 4.5) return;
  // Walk CCW around polygon so kit.wall(right-hand rule) always faces (-wtz, wtx) = outward.
  const [sx, sz, ex, ez] = cw ? [bx, bz, ax, az] : [ax, az, bx, bz];
  const wdx = ex - sx, wdz = ez - sz;
  const wtx = wdx / len, wtz = wdz / len;
  const nx = -wtz, nz = wtx;
  const off = 0.06;
  const fh = (y1 - y0) / floors;
  for (let f = 0; f < floors; f++) {
    const wy0 = y0 + f * fh + 0.55;
    const wy1 = y0 + (f + 1) * fh - 0.55;
    if (wy1 <= wy0 + 0.4) continue;
    const step = 3.1;
    const cols = Math.max(1, Math.floor((len - 2.4) / step));
    for (let c = 0; c < cols; c++) {
      if (((c + f * 2 + seed) % 5) === 3) continue;
      const center = 1.4 + (c + ((f % 2 === 0) ? 0.35 : 0.65)) * ((len - 2.8) / cols);
      const halfW = ((c + f + seed) % 3 === 0) ? 0.68 : 0.44;
      const s0 = Math.max(0.8, center - halfW), s1 = Math.min(len - 0.8, center + halfW);
      if (s1 - s0 < 0.55) continue;
      const x0 = sx + wtx * s0 + nx * off, z0 = sz + wtz * s0 + nz * off;
      const x1 = sx + wtx * s1 + nx * off, z1 = sz + wtz * s1 + nz * off;
      kit.wall(x0, z0, x1, z1, wy0, wy1, PUNCH_GLASS);
      kit.wall(x0, z0, x1, z1, wy1 - 0.04, wy1 + 0.08, FRAME_DARK);
    }
  }
}

const build: LandmarkBuilder = (kit, site) => {
  const ring = site.footprints['way/483220334']!.polygon[0]!;
  const { min } = groundRange(site.ground, samplePoints(ring, 5));
  const floor = Math.min(0, site.ground(0, 0));
  const footing = min - 1.5;

  // Dark granite terrace plinth beneath the building, kept flush near [-24.5, -20.2] entrance.
  const plinth = scaleRing(ring, 1.01);
  kit.prism([plinth], footing, floor + 0.35, STONE_BASE, { top: STONE_BASE });

  // Recessed transparent glass ground-floor lobby (inset ~11% inside overhanging upper bars).
  const lobbyRing = scaleRing(ring, 0.88);
  kit.prism([lobbyRing], floor + 0.3, floor + 4.35, LOBBY_GLASS, { top: SOFFIT });
  kit.solidRing(lobbyRing);

  // Exterior lobby columns framing the recessed glass ground level.
  const lobbyCols: [number, number][] = [
    [-25.0, -2.5], [-21.5, -14.0], [-14.0, -22.5], [-2.0, -20.5],
    [12.0, -16.5], [24.0, -12.5], [-21.0, 14.0], [-10.0, 21.0], [10.0, 21.0],
  ];
  for (const [cx, cz] of lobbyCols) {
    kit.box([cx - 0.16, floor + 0.3, cz - 0.16], [cx + 0.16, floor + 4.35, cz + 0.16], FRAME_DARK);
  }

  // Cantilevered south-west main bar (y = 4.35..19.8) with warm copper panels & overhanging soffit.
  const mainBar: Ring = [[-32.2, 0.8], [-22.4, -30.2], [35.4, -13.0], [29.4, 3.2]];
  kit.prism([mainBar], floor + 4.15, floor + 4.45, SOFFIT, { top: SOFFIT, bottom: SOFFIT });
  kit.prism([mainBar], floor + 4.45, floor + 19.6, COPPER, { top: ROOF });
  kit.prism([scaleRing(mainBar, 0.98)], floor + 19.6, floor + 20.1, COPPER_TRIM, { top: ROOF });
  const mainCw = ringArea(mainBar) > 0;
  for (let i = 0; i < mainBar.length; i++) {
    const [ax, az] = mainBar[i]!;
    const [bx, bz] = mainBar[(i + 1) % mainBar.length]!;
    verticalWindows(kit, ax, az, bx, bz, floor + 4.8, floor + 19.2, 3, i + 1, mainCw);
  }

  // North wing bar (cantilevered above lobby glass, slightly lower 3-story timber/copper volume).
  const northBar: Ring = [[-26.5, 24.4], [-28.2, 9.6], [27.4, 8.0], [24.2, 24.4]];
  kit.prism([northBar], floor + 4.15, floor + 4.45, SOFFIT, { top: SOFFIT, bottom: SOFFIT });
  kit.prism([northBar], floor + 4.45, floor + 16.5, COPPER, { top: ROOF });
  const northCw = ringArea(northBar) > 0;
  for (let i = 0; i < northBar.length; i++) {
    const [ax, az] = northBar[i]!;
    const [bx, bz] = northBar[(i + 1) % northBar.length]!;
    verticalWindows(kit, ax, az, bx, bz, floor + 4.7, floor + 16.1, 2, i + 7, northCw);
  }

  // East cantilevered studio portal frame + recessed tall vertical glazing (Street View right wing).
  const studioWing: Ring = [[19.5, -17.5], [24.5, -24.5], [37.5, -20.5], [33.5, -11.5]];
  kit.prism([studioWing], floor + 0.35, floor + 14.8, COPPER_TRIM, { top: ROOF });
  kit.wall(37.2, -20.75, 24.6, -24.65, floor + 2.2, floor + 13.6, PUNCH_GLASS);
  kit.box([-25.2, floor + 3.55, -22.2], [-22.6, floor + 3.9, -18.2], FRAME_DARK);
  kit.decal('door', [-24.5, floor + 1.4, -20.2], [-0.95, 0, -0.31], 2.8, 2.7);
};

export default build;
